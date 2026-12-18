import cron from "node-cron";
import prisma from "../lib/prisma";
import { sendWhatsAppReminder, logWhatsAppError } from "../services/whatsapp";
import { trackWhatsApp } from "../lib/waStatus";
import { toDateStr, toTimeStr } from "../lib/dates";

const DOZE_HORAS = 12 * 60 * 60 * 1000;
const QUINZE_MIN = 15 * 60 * 1000;
// intervalo entre uma mensagem e outra, pra nao parecer disparo em massa pro WhatsApp
const PAUSA_MS = 3000;

// janela de 15 min, 12h pra frente. Perto da meia-noite ela pega o fim de um dia e o comeco do outro
export function buildWindow(now: Date) {
  // o cron pode atrasar uns segundos: arredonda pro minuto pra nao deixar buraco entre as janelas
  const base = Math.floor(now.getTime() / 60000) * 60000;
  const from = new Date(base + DOZE_HORAS);
  const to = new Date(from.getTime() + QUINZE_MIN);
  const [d1, t1, d2, t2] = [toDateStr(from), toTimeStr(from), toDateStr(to), toTimeStr(to)];

  if (d1 === d2) return [{ date: d1, time: { gte: t1, lt: t2 } }];
  return [
    { date: d1, time: { gte: t1 } },
    { date: d2, time: { lt: t2 } },
  ];
}

let started = false;

export function startReminderJob() {
  if (started) return;
  started = true;

  cron.schedule("*/15 * * * *", async () => {
    try {
      const tolerancia = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      const appointments = await prisma.appointment.findMany({
        where: {
          OR: buildWindow(new Date()),
          reminderSentAt: null,
          status: { notIn: ["cancelado"] },
          // pula os estudios que desligaram o lembrete automatico na aba WhatsApp
          NOT: { user: { settings: { is: { waReminder2h: false } } } },
          // estudio com teste ou assinatura vencida nao dispara mensagem
          user: { OR: [{ subscription: null }, { subscription: { accessUntil: { gt: tolerancia } } }] },
        },
        include: {
          client: { select: { name: true, phone: true } },
          services: { include: { service: { select: { name: true } } } },
        },
      });

      for (const apt of appointments) {
        // marca antes de enviar: se outro processo ja pegou este, count vem 0 e nao duplica
        const { count } = await prisma.appointment.updateMany({
          where: { id: apt.id, reminderSentAt: null, status: { notIn: ["cancelado"] } },
          data: { reminderSentAt: new Date(), updatedAt: apt.updatedAt },
        });
        if (count === 0) continue;

        const serviceName = apt.services.map((as) => as.service.name).join(", ");
        const envio = sendWhatsAppReminder({
          userId: apt.userId,
          clientName: apt.client.name,
          clientPhone: apt.client.phone,
          serviceName,
          date: apt.date,
          time: apt.time,
        });
        await trackWhatsApp(apt.id, "lembrete", envio);
        await new Promise((r) => setTimeout(r, PAUSA_MS));
      }
    } catch (err) {
      // nao derruba o servidor, mas deixa rastro
      logWhatsAppError("lembretes", err);
    }
  });

  // roda todo dia às 03:00 — limpa instâncias Evolution presas em connecting há mais de 1 dia
  cron.schedule("0 3 * * *", async () => {
    try {
      const limite = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

      const pendentes = await prisma.settings.findMany({
        where: {
          evolutionInstance: { not: null },
          evolutionInstanceCreatedAt: { lt: limite },
        },
        select: { userId: true, evolutionUrl: true, evolutionKey: true, evolutionInstance: true },
      });

      for (const s of pendentes) {
        if (!s.evolutionUrl || !s.evolutionKey || !s.evolutionInstance) continue;

        try {
          const statusRes = await fetch(
            `${s.evolutionUrl}/instance/connectionState/${s.evolutionInstance}`,
            { headers: { apikey: s.evolutionKey } }
          );
          if (!statusRes.ok) continue;

          // a EvolutionAPI responde { instance: { state } }; antes lia so "state" e
          // apagava toda madrugada a instancia mesmo conectada
          const data = (await statusRes.json()) as { state?: string; instance?: { state?: string } };
          const state = data.instance?.state ?? data.state;
          // so limpa QR code que ninguem leu. "close" e celular que desconectou: apagar
          // obrigaria a profissional a configurar tudo de novo
          if (state !== "connecting") continue;

          // conectando há mais de 1 dia — deleta
          await fetch(`${s.evolutionUrl}/instance/delete/${s.evolutionInstance}`, {
            method: "DELETE",
            headers: { apikey: s.evolutionKey },
          });

          await prisma.settings.update({
            where: { userId: s.userId },
            data: { evolutionInstance: null, evolutionInstanceCreatedAt: null },
          });

          console.log(`[cleanupJob] instância ${s.evolutionInstance} removida por inatividade`);
        } catch {
          // falha individual não para o loop
        }
      }
    } catch {
      // silencioso
    }
  });

  console.log("Cron de lembretes iniciado");
}
