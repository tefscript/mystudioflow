import { Router, Response } from "express";
import prisma from "../lib/prisma";
import { seesValues, visibleAppointments } from "../lib/team";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { addDaysStr, toDateStr } from "../lib/dates";

const router = Router();
router.use(requireAuth);

router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const today = toDateStr(new Date());
  // ultimos 7 dias contando hoje (antes era desde segunda, e na segunda zerava)
  const weekStart = addDaysStr(today, -6);
  const firstOfMonth = today.slice(0, 8) + "01";

  const daAgenda = visibleAppointments(req);
  // pra profissional, "minhas clientes" sao as que ja tem horario com ela
  const clientes = {
    userId: req.userId!,
    archivedAt: null,
    ...(req.role === "profissional" ? { appointments: { some: daAgenda } } : {}),
  };

  const [
    todayAppointments,
    upcoming,
    totalClients,
    newClients,
    returningClients,
    weekRevenueRaw,
    todayEstimated,
    popularServicesRaw,
  ] = await Promise.all([
    prisma.appointment.count({
      where: { ...daAgenda, date: today, status: { not: "cancelado" } },
    }),
    prisma.appointment.count({
      where: { ...daAgenda, date: { gte: today }, status: { in: ["confirmado", "aguardando"] } },
    }),
    prisma.client.count({ where: clientes }),
    prisma.client.count({
      where: { ...clientes, createdAt: { gte: new Date(`${firstOfMonth}T00:00:00-03:00`) } },
    }),
    prisma.client.count({ where: { ...clientes, visits: { gt: 1 } } }),
    prisma.appointment.findMany({
      // conta tudo que nao foi cancelado (antes so "concluido", que quase ninguem marca)
      where: { ...daAgenda, date: { gte: weekStart, lte: today }, status: { not: "cancelado" } },
      include: {
        services: { include: { service: { select: { price: true } } } },
      },
    }),
    prisma.appointment.findMany({
      where: { ...daAgenda, date: today, status: { in: ["confirmado", "aguardando", "concluido"] } },
      include: {
        services: { include: { service: { select: { price: true } } } },
      },
    }),
    prisma.appointmentService.groupBy({
      by: ["serviceId"],
      where: { appointment: daAgenda },
      _count: { serviceId: true },
      orderBy: { _count: { serviceId: "desc" } },
      take: 4,
    }),
  ]);

  // Receita por dia (ultimos 7 dias)
  const DAYS_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const revenueByDay: Record<string, number> = {};
  for (const apt of weekRevenueRaw) {
    const aptRevenue = apt.services.reduce((sum, as) => sum + Number(as.price ?? as.service.price), 0);
    revenueByDay[apt.date] = (revenueByDay[apt.date] || 0) + aptRevenue;
  }

  const revenueWeek = Array.from({ length: 7 }, (_, i) => {
    const dateStr = addDaysStr(weekStart, i);
    const weekday = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
    return { day: DAYS_PT[weekday], value: revenueByDay[dateStr] || 0 };
  });

  const weekRevenue = Object.values(revenueByDay).reduce((a, b) => a + b, 0);

  const estimatedRevenue = todayEstimated.reduce(
    (s, a) => s + a.services.reduce((ss, as) => ss + Number(as.price ?? as.service.price), 0),
    0
  );

  // Nomes dos serviços populares
  const serviceIds = popularServicesRaw.map((r) => r.serviceId);
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds } },
    select: { id: true, name: true },
  });
  const serviceMap = Object.fromEntries(services.map((s) => [s.id, s.name]));
  const popularServices = popularServicesRaw.map((r) => ({
    name: serviceMap[r.serviceId] || "Desconhecido",
    count: r._count?.serviceId ?? 0,
  }));

  const retentionRate =
    totalClients > 0 ? Math.round((returningClients / totalClients) * 100) : 0;

  const valores = seesValues(req);
  res.json({
    stats: {
      todayAppointments,
      upcoming,
      totalClients,
      estimatedRevenue: valores ? estimatedRevenue : null,
      weekRevenue: valores ? weekRevenue : null,
      newClients,
      retentionRate,
    },
    revenueWeek: valores ? revenueWeek : null,
    popularServices,
  });
});

export default router;
