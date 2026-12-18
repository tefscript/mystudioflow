import { Router, Response } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { professionalWhere, seesValues, visibleAppointments } from "../lib/team";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { sendWhatsAppConfirmation, sendWhatsAppReschedule } from "../services/whatsapp";
import { trackWhatsApp } from "../lib/waStatus";
import { toDateStr } from "../lib/dates";

const router = Router();
router.use(requireAuth);

const appointmentSchema = z.object({
  client_id: z.string().min(1),
  service_ids: z.array(z.string().min(1)).min(1, "Selecione ao menos um serviço"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (YYYY-MM-DD)"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Hora inválida (HH:MM)"),
  notes: z.string().optional(),
  professional_id: z.string().min(1).optional(),
});

const statusSchema = z.object({
  status: z.enum(["confirmado", "aguardando", "concluido", "cancelado"]),
});

const includeRelations = {
  client: { select: { name: true, phone: true } },
  professional: { select: { name: true } },
  services: {
    include: {
      service: { select: { name: true, price: true, duration: true } },
    },
  },
} as const;

function buildInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// Duas faixas [start, start+duration) se sobrepõem quando cada uma começa
// antes do fim da outra. Um agendamento que termina exatamente quando o
// próximo começa (ex: 14:00-15:00 seguido de 15:00-16:00) não conflita.
function overlaps(startA: number, durationA: number, startB: number, durationB: number): boolean {
  return startA < startB + durationB && startB < startA + durationA;
}

// trava a agenda do estudio naquele dia ate a transacao acabar. Dois pedidos no mesmo
// instante passam um de cada vez, e o segundo ja enxerga o horario do primeiro
async function lockDay(tx: Prisma.TransactionClient, userId: string, date: string): Promise<void> {
  const chave = `${userId}|${date}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${chave}, 0))`;
}

async function hasConflict(
  tx: Prisma.TransactionClient,
  slot: { userId: string; professionalId: string; date: string; time: string; duration: number; ignoreId?: string },
): Promise<boolean> {
  const dayAppointments = await tx.appointment.findMany({
    where: {
      userId: slot.userId,
      // cada profissional tem a propria agenda: duas podem atender no mesmo horario
      ...professionalWhere(slot.userId, slot.professionalId),
      date: slot.date,
      status: { notIn: ["cancelado"] },
      ...(slot.ignoreId ? { id: { not: slot.ignoreId } } : {}),
    },
  });
  const start = timeToMinutes(slot.time);
  return dayAppointments.some((a) =>
    overlaps(start, slot.duration, timeToMinutes(a.time), a.duration),
  );
}

// quem vai atender. A profissional so marca pra ela mesma; sem escolha, fica com a dona.
// Devolve null se a pessoa nao e do estudio, saiu ou e da recepcao
async function resolveProfessional(req: AuthRequest, pedido?: string): Promise<string | null> {
  if (req.role === "profissional") {
    return !pedido || pedido === req.memberId ? req.memberId! : null;
  }
  const id = pedido ?? req.userId!;
  if (id === req.userId) return id;
  const member = await prisma.user.findFirst({
    where: { id, ownerId: req.userId!, active: true, role: "profissional" },
    select: { id: true },
  });
  return member?.id ?? null;
}

// domingo so e aceito se o estudio ligou "permitir agendamentos no domingo"
async function domingoBloqueado(userId: string, date: string): Promise<boolean> {
  if (new Date(`${date}T12:00:00Z`).getUTCDay() !== 0) return false;
  const settings = await prisma.settings.findUnique({
    where: { userId },
    select: { prefAllowSunday: true },
  });
  return settings?.prefAllowSunday === false;
}

function formatAppointment(req: AuthRequest, apt: any) {
  const valores = seesValues(req);
  const services = (apt.services ?? []).map((as: any) => ({
    id: as.serviceId,
    name: as.service.name,
    price: valores ? Number(as.price ?? as.service.price) : null,
    duration: as.service.duration,
  }));

  const service_name = services.map((s: any) => s.name).join(" + ") || "";
  const service_price = valores ? services.reduce((sum: number, s: any) => sum + s.price, 0) : null;

  return {
    id: apt.id,
    client_id: apt.clientId,
    professional_id: apt.professionalId ?? apt.userId,
    professional_name: apt.professional?.name ?? null,
    service_id: services[0]?.id ?? "",
    services,
    date: apt.date,
    time: apt.time,
    duration: apt.duration,
    status: apt.status,
    notes: apt.notes,
    wa_status: apt.waStatus ?? null,
    createdAt: apt.createdAt,
    updatedAt: apt.updatedAt,
    client_name: apt.client.name,
    client_phone: apt.client.phone,
    clientInitials: buildInitials(apt.client.name),
    service_name,
    service_price,
  };
}

router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const dateFilter = req.query.date as string | undefined;
  const statusFilter = req.query.status as string | undefined;
  const professional = typeof req.query.professional_id === "string" ? req.query.professional_id : undefined;

  const appointments = await prisma.appointment.findMany({
    where: {
      ...visibleAppointments(req),
      // o filtro nunca amplia o que a profissional pode ver
      ...(professional && req.role !== "profissional" ? professionalWhere(req.userId!, professional) : {}),
      ...(dateFilter ? { date: dateFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    include: includeRelations,
    orderBy: [{ date: "asc" }, { time: "asc" }],
  });

  res.json(appointments.map((a) => formatAppointment(req, a)));
});

router.get("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const apt = await prisma.appointment.findFirst({
    where: { id, ...visibleAppointments(req) },
    include: includeRelations,
  });
  if (!apt) {
    res.status(404).json({ error: "Agendamento não encontrado" });
    return;
  }
  res.json(formatAppointment(req, apt));
});

router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = appointmentSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  const { client_id, service_ids, date, time, notes } = parse.data;

  const professionalId = await resolveProfessional(req, parse.data.professional_id);
  if (!professionalId) {
    res.status(400).json({ error: "Profissional inválida" });
    return;
  }

  if (await domingoBloqueado(req.userId!, date)) {
    res.status(400).json({ error: "Agendamentos no domingo estão desativados nas preferências" });
    return;
  }

  const [client, services] = await Promise.all([
    prisma.client.findFirst({ where: { id: client_id, userId: req.userId!, archivedAt: null } }),
    prisma.service.findMany({ where: { id: { in: service_ids }, userId: req.userId!, active: true } }),
  ]);

  if (!client) {
    res.status(404).json({ error: "Cliente não encontrada" });
    return;
  }
  if (services.length !== service_ids.length) {
    res.status(404).json({ error: "Um ou mais serviços não encontrados" });
    return;
  }

  const totalDuration = services.reduce((sum, s) => sum + s.duration, 0);

  const apt = await prisma.$transaction(async (tx) => {
    await lockDay(tx, req.userId!, date);
    if (await hasConflict(tx, { userId: req.userId!, professionalId, date, time, duration: totalDuration })) return null;

    const novo = await tx.appointment.create({
      data: {
        userId: req.userId!,
        clientId: client_id,
        professionalId,
        date,
        time,
        duration: totalDuration,
        status: "aguardando",
        notes: notes || null,
        services: {
          // guarda o preco de hoje: reajuste no servico nao muda o faturamento antigo
          create: services.map((s) => ({ serviceId: s.id, price: s.price })),
        },
      },
      include: includeRelations,
    });

    await tx.client.update({
      where: { id: client_id },
      data: { visits: { increment: 1 }, lastVisit: date },
    });
    return novo;
  });

  if (!apt) {
    res.status(409).json({ error: "Já existe um agendamento neste horário" });
    return;
  }

  const serviceNames = services.map((s) => s.name).join(", ");
  if (date >= toDateStr(new Date())) {
    const envio = sendWhatsAppConfirmation({
      userId: req.userId!,
      clientName: client.name,
      clientPhone: client.phone,
      serviceName: serviceNames,
      date,
      time,
    });
    void trackWhatsApp(apt.id, "confirmacao", envio);
  }

  res.status(201).json(formatAppointment(req, apt));
});

router.put("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const existing = await prisma.appointment.findFirst({
    where: { id, ...visibleAppointments(req) },
    include: includeRelations,
  });
  if (!existing) {
    res.status(404).json({ error: "Agendamento não encontrado" });
    return;
  }

  const parse = appointmentSchema.partial().safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  const data = parse.data;
  const newDate = data.date ?? existing.date;
  const newTime = data.time ?? existing.time;

  const atual = existing.professionalId ?? existing.userId;
  let professionalId = atual;
  if (data.professional_id && data.professional_id !== atual) {
    const nova = await resolveProfessional(req, data.professional_id);
    if (!nova) {
      res.status(400).json({ error: "Profissional inválida" });
      return;
    }
    professionalId = nova;
  }

  if (newDate !== existing.date && (await domingoBloqueado(req.userId!, newDate))) {
    res.status(400).json({ error: "Agendamentos no domingo estão desativados nas preferências" });
    return;
  }

  // igual na criacao: cliente e servicos novos tem que ser do proprio studio
  if (data.client_id && data.client_id !== existing.clientId) {
    const client = await prisma.client.findFirst({ where: { id: data.client_id, userId: req.userId! } });
    if (!client) {
      res.status(404).json({ error: "Cliente não encontrada" });
      return;
    }
  }

  let totalDuration = existing.duration;
  let newServices: { serviceId: string; price: Prisma.Decimal }[] | null = null;
  if (data.service_ids && data.service_ids.length > 0) {
    const services = await prisma.service.findMany({
      where: { id: { in: data.service_ids }, userId: req.userId! },
    });
    if (services.length !== data.service_ids.length) {
      res.status(404).json({ error: "Um ou mais serviços não encontrados" });
      return;
    }
    totalDuration = services.reduce((sum, s) => sum + s.duration, 0);
    // servico que ja estava no agendamento mantem o preco combinado, so o novo entra com o atual
    const combinados = new Map((existing.services ?? []).map((s) => [s.serviceId, s.price]));
    newServices = services.map((s) => ({
      serviceId: s.id,
      price: combinados.get(s.id) ?? s.price,
    }));
  }

  const mudouHorario = newDate !== existing.date || newTime !== existing.time;

  const apt = await prisma.$transaction(async (tx) => {
    if (existing.status !== "cancelado" && (mudouHorario || professionalId !== atual || totalDuration !== existing.duration)) {
      await lockDay(tx, req.userId!, newDate);
      const slot = { date: newDate, time: newTime, duration: totalDuration };
      if (await hasConflict(tx, { userId: req.userId!, professionalId, ignoreId: id, ...slot })) return null;
    }

    if (newServices) {
      await tx.appointmentService.deleteMany({ where: { appointmentId: id } });
      await tx.appointmentService.createMany({
        data: newServices.map((s) => ({ appointmentId: id, ...s })),
      });
    }

    return tx.appointment.update({
      where: { id },
      data: {
        ...(data.client_id ? { clientId: data.client_id } : {}),
        professionalId,
        ...(data.date ? { date: data.date } : {}),
        ...(data.time ? { time: data.time } : {}),
        duration: totalDuration,
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
        // horario novo, lembrete novo
        ...(mudouHorario ? { reminderSentAt: null } : {}),
      },
      include: includeRelations,
    });
  });

  if (!apt) {
    res.status(409).json({ error: "Já existe um agendamento neste horário" });
    return;
  }

  const formatted = formatAppointment(req, apt);
  res.json(formatted);

  // avisa cliente se data ou hora mudou
  if (mudouHorario && apt.status !== "cancelado") {
    const envio = sendWhatsAppReschedule({
      userId: req.userId!,
      clientName: apt.client.name,
      clientPhone: apt.client.phone,
      serviceName: apt.services.map((s) => s.service.name).join(", "),
      date: newDate,
      time: newTime,
      oldDate: existing.date,
      oldTime: existing.time,
    });
    void trackWhatsApp(apt.id, "reagendamento", envio);
  }
});

router.patch("/:id/status", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const parse = statusSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Status inválido" });
    return;
  }

  const existing = await prisma.appointment.findFirst({
    where: { id, ...visibleAppointments(req) },
  });
  if (!existing) {
    res.status(404).json({ error: "Agendamento não encontrado" });
    return;
  }

  const { status } = parse.data;
  const apt = await prisma.$transaction(async (tx) => {
    // cancelado liberou o horario: pra voltar atras, tem que ver se ninguem ocupou
    if (existing.status === "cancelado" && status !== "cancelado") {
      const { date, time, duration } = existing;
      const professionalId = existing.professionalId ?? existing.userId;
      await lockDay(tx, req.userId!, date);
      if (await hasConflict(tx, { userId: req.userId!, professionalId, date, time, duration, ignoreId: id })) return null;
    }
    return tx.appointment.update({ where: { id }, data: { status }, include: includeRelations });
  });

  if (!apt) {
    res.status(409).json({ error: "Este horário já foi ocupado por outro agendamento" });
    return;
  }

  res.json(formatAppointment(req, apt));
});

router.delete("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const existing = await prisma.appointment.findFirst({ where: { id, ...visibleAppointments(req) } });
  if (!existing) {
    res.status(404).json({ error: "Agendamento não encontrado" });
    return;
  }
  await prisma.appointment.delete({ where: { id } });
  res.json({ message: "Agendamento removido" });
});

export default router;
