import { Router, Request, Response } from "express";
import { z } from "zod";
import crypto from "node:crypto";
import prisma from "../lib/prisma";
import { requireLogin, AuthRequest } from "../middleware/auth";
import { onlyOwner } from "../lib/team";
import { toDateStr } from "../lib/dates";
import { PLANS, paidUntil, peopleLimit, type PlanId } from "../lib/plans";
import * as asaas from "../services/asaas";

const router = Router();

const planSchema = z.object({ plan: z.enum(["solo", "estudio"]) });
const checkoutSchema = z.object({
  // so passa adiante pro Asaas, nao fica guardado aqui
  cpf_cnpj: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v.length === 11 || v.length === 14, "CPF ou CNPJ inválido"),
});

function tokenConfere(recebido: string | undefined, esperado: string): boolean {
  const h = (v: string) => crypto.createHash("sha256").update(v).digest();
  return crypto.timingSafeEqual(h(recebido ?? ""), h(esperado));
}

// aviso do Asaas. Vem antes do login porque quem chama e o servidor deles
router.post("/webhook", async (req: Request, res: Response): Promise<void> => {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!esperado) {
    res.status(503).json({ error: "Webhook não configurado" });
    return;
  }
  if (!tokenConfere(req.get("asaas-access-token"), esperado)) {
    res.status(401).json({ error: "Não autorizado" });
    return;
  }

  const { event, payment, subscription } = req.body ?? {};
  const asaasId = payment?.subscription ?? subscription?.id;
  // cobranca avulsa ou evento que nao interessa: responde ok pra fila deles nao travar
  if (typeof event !== "string" || typeof asaasId !== "string") {
    res.json({ ok: true });
    return;
  }

  // erro de banco vira 500 e o Asaas manda de novo
  try {
    if (event === "PAYMENT_CONFIRMED" || event === "PAYMENT_RECEIVED") {
      // originalDueDate: boleto pago com vencimento alterado nao ganha nem perde dias
      const due = payment.originalDueDate ?? payment.dueDate;
      if (typeof due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(due)) {
        const until = paidUntil(due);
        // so avanca: aviso atrasado de um mes antigo nao encurta o acesso
        await prisma.subscription.updateMany({
          where: { asaasSubscriptionId: asaasId, accessUntil: { lt: until } },
          data: { accessUntil: until },
        });
        await prisma.subscription.updateMany({
          where: { asaasSubscriptionId: asaasId },
          data: { status: "ativa" },
        });
      }
    } else if (event === "PAYMENT_OVERDUE") {
      await prisma.subscription.updateMany({
        where: { asaasSubscriptionId: asaasId },
        data: { status: "atrasada" },
      });
    } else if (event === "SUBSCRIPTION_DELETED" || event === "SUBSCRIPTION_INACTIVATED") {
      await prisma.subscription.updateMany({
        where: { asaasSubscriptionId: asaasId },
        data: { asaasSubscriptionId: null, status: "cancelada" },
      });
    } else if (event === "PAYMENT_REFUNDED" || event === "PAYMENT_CHARGEBACK_REQUESTED") {
      // dinheiro de volta nao corta sozinho: pode ser engano, quem decide e uma pessoa
      console.warn(`[assinatura] ${event} na assinatura ${asaasId}`);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("[assinatura] webhook:", err instanceof Error ? err.message : err);
    res.status(500).json({ error: "Erro ao processar" });
  }
});

// quem esta com o acesso vencido precisa conseguir chegar aqui pra pagar
router.use(requireLogin, onlyOwner);

// dois cliques seguidos criariam duas assinaturas. Vale enquanto a API roda num processo so
const emAndamento = new Set<string>();

async function exclusivo(req: AuthRequest, res: Response, acao: () => Promise<void>): Promise<void> {
  const id = req.userId!;
  if (emAndamento.has(id)) {
    res.status(409).json({ error: "Já estamos cuidando disso. Aguarde um instante." });
    return;
  }
  emAndamento.add(id);
  try {
    await acao();
  } catch (err) {
    console.error("[assinatura]", err instanceof Error ? err.message : err);
    // 400 do Asaas e dado errado (CPF, por exemplo): a explicacao deles ajuda
    const dadoErrado = err instanceof asaas.AsaasError && err.status === 400;
    res
      .status(dadoErrado ? 400 : 502)
      .json({ error: dadoErrado ? (err as Error).message : "Não consegui falar com o sistema de pagamento. Tente de novo." });
  } finally {
    emAndamento.delete(id);
  }
}

async function findSubscription(req: AuthRequest, res: Response) {
  const sub = await prisma.subscription.findUnique({
    where: { userId: req.userId! },
    include: { user: { select: { name: true, email: true, studioName: true } } },
  });
  if (!sub) res.status(404).json({ error: "Este estúdio não tem assinatura" });
  return sub;
}

const descricao = (plan: PlanId) => `MyStudioFlow, plano ${PLANS[plan].name}`;

router.post("/checkout", async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = checkoutSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }
  if (!asaas.asaasConfigured()) {
    res.status(503).json({ error: "O pagamento ainda não está disponível. Fale com a gente." });
    return;
  }

  await exclusivo(req, res, async () => {
    const sub = await findSubscription(req, res);
    if (!sub) return;
    const plan = sub.plan as PlanId;

    let customer = sub.asaasCustomerId;
    if (!customer) {
      customer = (
        await asaas.createCustomer({
          name: sub.user.name,
          email: sub.user.email,
          cpfCnpj: parse.data.cpf_cnpj,
          externalReference: sub.userId,
        })
      ).id;
      // grava a cada passo: se o proximo falhar, tentar de novo continua daqui
      await prisma.subscription.update({ where: { id: sub.id }, data: { asaasCustomerId: customer } });
    }

    let asaasId = sub.asaasSubscriptionId;
    if (!asaasId) {
      // quem assina antes do fim do teste (ou do mes pago) so paga quando ele acabar
      const hoje = toDateStr(new Date());
      const fim = toDateStr(sub.accessUntil);
      asaasId = (
        await asaas.createSubscription({
          customer,
          value: PLANS[plan].price,
          nextDueDate: fim > hoje ? fim : hoje,
          description: descricao(plan),
          externalReference: sub.userId,
        })
      ).id;
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { asaasSubscriptionId: asaasId, status: "aguardando" },
      });
    }

    res.json({ invoice_url: await asaas.openInvoice(asaasId) });
  });
});

// cobranca em aberto de quem ja assinou
router.get("/invoice", async (req: AuthRequest, res: Response): Promise<void> => {
  await exclusivo(req, res, async () => {
    const sub = await findSubscription(req, res);
    if (!sub) return;
    res.json({ invoice_url: sub.asaasSubscriptionId ? await asaas.openInvoice(sub.asaasSubscriptionId) : null });
  });
});

router.put("/plan", async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = planSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Plano inválido" });
    return;
  }
  const { plan } = parse.data;

  await exclusivo(req, res, async () => {
    const sub = await findSubscription(req, res);
    if (!sub) return;

    const pessoas = 1 + (await prisma.user.count({ where: { ownerId: req.userId!, active: true } }));
    if (pessoas > peopleLimit({ plan })) {
      res.status(409).json({
        error: `Sua equipe tem ${pessoas} pessoas e o plano ${PLANS[plan].name} é pra ${PLANS[plan].people}. Desative alguém antes de trocar.`,
      });
      return;
    }

    if (sub.asaasSubscriptionId && sub.plan !== plan) {
      await asaas.changeSubscription(sub.asaasSubscriptionId, {
        value: PLANS[plan].price,
        description: descricao(plan),
      });
    }
    await prisma.subscription.update({ where: { id: sub.id }, data: { plan } });
    res.json({ plan });
  });
});

// cancela a cobranca; o que ja foi pago (ou o resto do teste) continua valendo
router.delete("/", async (req: AuthRequest, res: Response): Promise<void> => {
  await exclusivo(req, res, async () => {
    const sub = await findSubscription(req, res);
    if (!sub) return;
    if (sub.asaasSubscriptionId) await asaas.deleteSubscription(sub.asaasSubscriptionId);
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { asaasSubscriptionId: null, status: "cancelada" },
    });
    res.json({ access_until: sub.accessUntil.toISOString() });
  });
});

export default router;
