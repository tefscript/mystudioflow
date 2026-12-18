import { Router, Response } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { onlyOwner, seesValues, visibleAppointments } from "../lib/team";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { toDateStr } from "../lib/dates";

const router = Router();
router.use(requireAuth);

const clientSchema = z.object({
  name: z.string().min(1, "Nome é obrigatório"),
  phone: z.string().min(1, "Telefone é obrigatório"),
  email: z
    .string()
    .email("E-mail inválido")
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  notes: z.string().optional(),
});

router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : undefined;

  const clients = await prisma.client.findMany({
    where: {
      userId: req.userId!,
      archivedAt: null,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
  });

  res.json(clients);
});

router.get("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const client = await prisma.client.findFirst({
    where: { id, userId: req.userId!, archivedAt: null },
  });
  if (!client) {
    res.status(404).json({ error: "Cliente não encontrada" });
    return;
  }
  res.json(client);
});

// historico de atendimentos da cliente (RF06), do mais recente pro mais antigo
router.get("/:id/appointments", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const client = await prisma.client.findFirst({
    where: { id, userId: req.userId!, archivedAt: null },
  });
  if (!client) {
    res.status(404).json({ error: "Cliente não encontrada" });
    return;
  }

  const appointments = await prisma.appointment.findMany({
    where: { clientId: id, ...visibleAppointments(req) },
    include: { services: { include: { service: true } } },
    orderBy: [{ date: "desc" }, { time: "desc" }],
  });

  res.json(
    appointments.map((apt) => ({
      id: apt.id,
      date: apt.date,
      time: apt.time,
      status: apt.status,
      notes: apt.notes,
      service_name: apt.services.map((s) => s.service.name).join(" + "),
      total: seesValues(req)
        ? apt.services.reduce((sum, s) => sum + Number(s.price ?? s.service.price), 0)
        : null,
    })),
  );
});

router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = clientSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  const today = toDateStr(new Date());
  const client = await prisma.client.create({
    data: {
      ...parse.data,
      userId: req.userId!,
      visits: 0,
      lastVisit: today,
    },
  });

  res.status(201).json(client);
});

router.put("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const existing = await prisma.client.findFirst({
    where: { id, userId: req.userId!, archivedAt: null },
  });
  if (!existing) {
    res.status(404).json({ error: "Cliente não encontrada" });
    return;
  }

  const parse = clientSchema.partial().safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  // campo enviado vazio na edicao = apagar (o schema transforma "" em undefined, que o Prisma ignora)
  const client = await prisma.client.update({
    where: { id },
    data: {
      ...parse.data,
      ...(req.body.email === "" ? { email: null } : {}),
      ...(req.body.notes === "" ? { notes: null } : {}),
    },
  });

  res.json(client);
});

router.delete("/:id", onlyOwner, async (req: AuthRequest, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const existing = await prisma.client.findFirst({
    where: { id, userId: req.userId!, archivedAt: null },
  });
  if (!existing) {
    res.status(404).json({ error: "Cliente não encontrada" });
    return;
  }

  // com historico, arquiva: apagar levaria os agendamentos junto e mudaria o faturamento
  const agendamentos = await prisma.appointment.count({ where: { clientId: id } });
  if (agendamentos > 0) {
    await prisma.$transaction([
      prisma.appointment.updateMany({
        where: {
          clientId: id,
          date: { gte: toDateStr(new Date()) },
          status: { in: ["aguardando", "confirmado"] },
        },
        data: { status: "cancelado" },
      }),
      prisma.client.update({ where: { id }, data: { archivedAt: new Date() } }),
    ]);
  } else {
    await prisma.client.delete({ where: { id } });
  }
  res.json({ message: "Cliente removida" });
});

export default router;
