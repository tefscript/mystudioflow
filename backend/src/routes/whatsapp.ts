import { createHash, timingSafeEqual } from "node:crypto";
import { Router, Request, Response } from "express";
import { onlyOwner } from "../lib/team";
import { requireAuth, AuthRequest } from "../middleware/auth";
import prisma from "../lib/prisma";
import { sendWhatsAppMessage, logWhatsAppError } from "../services/whatsapp";
import { interpretClientReply } from "../lib/clientReply";
import { toDateStr } from "../lib/dates";

const router = Router();

// confere o segredo que a EvolutionAPI manda no cabecalho. Sem WHATSAPP_WEBHOOK_SECRET
// no ambiente a rota segue aberta, pra nao parar as respostas antes de configurar as instancias
function webhookAutorizado(req: Request): boolean {
  const secret = process.env.WHATSAPP_WEBHOOK_SECRET;
  if (!secret) return true;
  const recebido = createHash("sha256").update(req.get("x-webhook-secret") ?? "").digest();
  const esperado = createHash("sha256").update(secret).digest();
  return timingSafeEqual(recebido, esperado);
}

// POST /api/whatsapp/webhook — chamado pela EvolutionAPI, sem login de usuária
router.post("/webhook", async (req: Request, res: Response): Promise<void> => {
  if (!webhookAutorizado(req)) {
    res.sendStatus(401);
    return;
  }
  res.sendStatus(200);

  try {
    const body = req.body as Record<string, any>;
    const event = body?.event as string | undefined;
    if (event !== "messages.upsert") return;

    const msg = body?.data;
    const fromMe: boolean = msg?.key?.fromMe ?? false;
    if (fromMe) return;

    const remoteJid: string = msg?.key?.remoteJid ?? "";
    const senderPn: string = msg?.key?.senderPn ?? "";
    // senderPn tem o número real quando remoteJid vem como LID (formato novo do WhatsApp)
    const phoneSource = senderPn || remoteJid;
    const phoneRaw = phoneSource.split("@")[0] ?? "";
    if (!phoneRaw) return;

    const text: string =
      msg?.message?.conversation ??
      msg?.message?.extendedTextMessage?.text ??
      "";
    if (!text) return;

    const resposta = interpretClientReply(text);
    if (!resposta) return;
    const isCancel = resposta === "cancelar";

    const now = new Date();
    const limit = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const todayStr = toDateStr(now);
    const limitStr = toDateStr(limit);

    const digitsOnly = phoneRaw.replace(/\D/g, "");

    // a EvolutionAPI manda o nome da instancia que recebeu a mensagem. Cada studio tem a sua,
    // entao a resposta so vale pro studio dono dessa instancia. Sem isso, uma cliente
    // cadastrada em dois studios confirmava ou cancelava nos dois com uma resposta so
    const instanceName = typeof body?.instance === "string" ? body.instance : "";
    let ownerUserId: string | undefined;
    if (instanceName) {
      const owner = await prisma.settings.findFirst({
        where: { evolutionInstance: instanceName },
        select: { userId: true },
      });
      if (!owner) return;
      ownerUserId = owner.userId;
    }

    const clients = await prisma.client.findMany({
      where: {
        phone: { contains: digitsOnly.slice(-8) },
        archivedAt: null,
        ...(ownerUserId ? { userId: ownerUserId } : {}),
      },
      select: { id: true, userId: true, name: true, phone: true },
    });

    // so a quantidade: telefone de cliente nao vai pro log
    console.log(`[webhook] resposta=${resposta} clientes=${clients.length}`);

    if (clients.length === 0) return;

    for (const client of clients) {
      const appointment = await prisma.appointment.findFirst({
        where: {
          clientId: client.id,
          date: { gte: todayStr, lte: limitStr },
          // confirmar so mexe no que ainda esta aguardando, assim com dois horarios no dia o
          // segundo "sim" vai pro segundo agendamento. Cancelar vale tambem pro ja confirmado
          status: { in: isCancel ? ["aguardando", "confirmado"] : ["aguardando"] },
        },
        // mais proximo primeiro: data e, no mesmo dia, horario
        orderBy: [{ date: "asc" }, { time: "asc" }],
        include: { services: { include: { service: { select: { name: true } } } } },
      });

      if (!appointment) continue;

      // cancelamento tem prioridade: "não vou poder ir" tem "vou" e "nao", e tem que cancelar
      const newStatus = isCancel ? "cancelado" : "confirmado";
      await prisma.appointment.update({ where: { id: appointment.id }, data: { status: newStatus } });

      const hora = appointment.time;
      const nome = client.name.trim().split(/\s+/)[0];
      const replyText = newStatus === "confirmado"
        ? `Confirmado ${nome}! Te espero às ${hora} 🤎`
        : `Tudo bem ${nome}, cancelei aqui pra você. Se quiser remarcar é só chamar!`;

      await sendWhatsAppMessage(client.userId, client.phone, replyText).catch((err) => logWhatsAppError("resposta do webhook", err));
    }
  } catch (err) {
    logWhatsAppError("webhook", err);
  }
});

router.use(requireAuth, onlyOwner);

async function getEvolutionConfig(userId: string) {
  const settings = await prisma.settings.findUnique({ where: { userId } });
  return {
    url: settings?.evolutionUrl || process.env.EVOLUTION_API_URL || "",
    key: settings?.evolutionKey || process.env.EVOLUTION_API_KEY || "",
    instance: settings?.evolutionInstance || "",
  };
}

// aponta as respostas das clientes pro nosso webhook. Antes isso era feito na mao por instancia
async function registrarWebhook(url: string, key: string, instanceName: string): Promise<void> {
  const appUrl = (process.env.APP_URL || "").replace(/\/$/, "");
  if (!appUrl.startsWith("https://")) return; // em localhost a Evolution nao alcancaria
  const secret = process.env.WHATSAPP_WEBHOOK_SECRET;

  try {
    const res = await fetch(`${url}/webhook/set/${instanceName}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify({
        webhook: {
          url: `${appUrl}/api/whatsapp/webhook`,
          enabled: true,
          ...(secret ? { headers: { "x-webhook-secret": secret } } : {}),
          events: ["MESSAGES_UPSERT"],
        },
      }),
    });
    if (!res.ok) throw new Error(`EvolutionAPI error ${res.status}`);
  } catch (err) {
    logWhatsAppError("registro do webhook", err);
  }
}

// POST /api/whatsapp/instance — cria instância na EvolutionAPI (nome gerado automaticamente)
router.post("/instance", async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const url = process.env.EVOLUTION_API_URL || "";
    const key = process.env.EVOLUTION_MASTER_KEY || process.env.EVOLUTION_API_KEY || "";

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { studioName: true } });
    const slug = (user?.studioName || userId)
      .toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);

    // quem ja tem instancia continua nela. Nas novas, um pedaco do id evita que dois
    // estudios com o mesmo nome caiam no mesmo WhatsApp
    const atual = await prisma.settings.findUnique({
      where: { userId },
      select: { evolutionInstance: true },
    });
    const instanceName = atual?.evolutionInstance || `sf-${slug}-${userId.slice(0, 8)}`;

    if (!url || !key) {
      return res.status(500).json({ error: "Evolution API não configurada no servidor" });
    }

    const response = await fetch(`${url}/instance/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify({ instanceName, qrcode: true, integration: "WHATSAPP-BAILEYS" }),
    });

    if (!response.ok) {
      const errText = await response.text();
      const alreadyExists = response.status === 409 || errText.includes("already in use");
      if (!alreadyExists) {
        console.log(`[instance] Evolution API error ${response.status}:`, errText.replace(/[\r\n]/g, ' '));
        return res.status(response.status).json({ error: errText });
      }
    }

    await prisma.settings.upsert({
      where: { userId },
      create: { userId, evolutionUrl: url, evolutionKey: key, evolutionInstance: instanceName, evolutionInstanceCreatedAt: new Date() },
      update: { evolutionUrl: url, evolutionKey: key, evolutionInstance: instanceName, evolutionInstanceCreatedAt: new Date() },
    });

    await registrarWebhook(url, key, instanceName);

    return res.json({ instanceName });
  } catch {
    return res.status(500).json({ error: "Erro ao criar instância" });
  }
});

// GET /api/whatsapp/qrcode — busca QR code da instância
router.get("/qrcode", async (req: AuthRequest, res) => {
  try {
    const config = await getEvolutionConfig(req.userId!);
    if (!config.url || !config.key || !config.instance) {
      return res.status(400).json({ error: "WhatsApp não configurado" });
    }

    const response = await fetch(`${config.url}/instance/connect/${config.instance}`, {
      headers: { apikey: config.key },
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: "Erro ao buscar QR code" });
    }

    const data = await response.json();
    return res.json(data);
  } catch {
    return res.status(500).json({ error: "Erro ao buscar QR code" });
  }
});

// GET /api/whatsapp/status — verifica se está conectado
router.get("/status", async (req: AuthRequest, res) => {
  try {
    const config = await getEvolutionConfig(req.userId!);
    if (!config.url || !config.key || !config.instance) {
      return res.json({ connected: false, configured: false });
    }

    const response = await fetch(
      `${config.url}/instance/connectionState/${config.instance}`,
      { headers: { apikey: config.key } }
    );

    if (!response.ok) {
      return res.json({ connected: false, configured: true });
    }

    const data = (await response.json()) as { instance?: { state?: string } };
    const connected = data?.instance?.state === "open";
    return res.json({ connected, configured: true, state: data?.instance?.state });
  } catch {
    return res.json({ connected: false, configured: true });
  }
});

// DELETE /api/whatsapp/instance — desconecta e remove instância
router.delete("/instance", async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const config = await getEvolutionConfig(userId);

    if (config.url && config.key && config.instance) {
      await fetch(`${config.url}/instance/delete/${config.instance}`, {
        method: "DELETE",
        headers: { apikey: config.key },
      }).catch(() => {});
    }

    await prisma.settings.update({
      where: { userId },
      data: { evolutionUrl: null, evolutionKey: null, evolutionInstance: null },
    });

    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: "Erro ao desconectar" });
  }
});

export default router;
