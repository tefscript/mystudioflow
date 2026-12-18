import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../app";
import prisma from "../lib/prisma";
import { getSession, type Role } from "../lib/session";

const DONA = "dona-1";

function entrar(memberId: string, role: Role) {
  vi.mocked(getSession).mockResolvedValue({
    tokenVersion: 0,
    role,
    ownerId: role === "dona" ? null : DONA,
    active: true,
  });
  return { Authorization: `Bearer ${jwt.sign({ userId: memberId }, "test-secret-key")}` };
}

const bia = {
  id: "bia",
  name: "Bia",
  email: "bia@teste.com",
  role: "profissional",
  active: true,
  ownerId: DONA,
  resetToken: "hash",
  tokenVersion: 0,
};

const apt = {
  id: "apt-1",
  userId: DONA,
  professionalId: "bia",
  clientId: "c1",
  date: "2027-01-11",
  time: "14:00",
  duration: 60,
  status: "aguardando",
  client: { name: "Ana Silva", phone: "47999990000" },
  professional: { name: "Bia" },
  services: [{ serviceId: "s1", price: 80, service: { name: "Corte", price: 80, duration: 60 } }],
};

const novo = { client_id: "c1", service_ids: ["s1"], date: "2027-01-11", time: "14:00" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.client.findFirst).mockResolvedValue({ id: "c1", name: "Ana", phone: "47" } as any);
  vi.mocked(prisma.service.findMany).mockResolvedValue([{ id: "s1", name: "Corte", duration: 60, price: 80 }] as any);
  vi.mocked(prisma.appointment.findMany).mockResolvedValue([]);
  vi.mocked(prisma.appointment.create).mockResolvedValue(apt as any);
});

describe("o que cada papel pode", () => {
  it.each([
    ["post", "/api/services"],
    ["put", "/api/services/s1"],
    ["delete", "/api/services/s1"],
    ["delete", "/api/clients/c1"],
    ["put", "/api/settings"],
    ["post", "/api/whatsapp/instance"],
    ["delete", "/api/whatsapp/instance"],
    ["post", "/api/team"],
    ["put", "/api/team/bia"],
    ["post", "/api/team/bia/invite"],
  ] as const)("só a dona: %s %s", async (metodo, rota) => {
    for (const role of ["profissional", "recepcao"] as const) {
      const res = await request(app)[metodo](rota).set(entrar("bia", role)).send({});
      expect(res.status).toBe(403);
    }
  });

  it("recepção vê a agenda sem valores", async () => {
    vi.mocked(prisma.appointment.findMany).mockResolvedValue([apt] as any);
    const res = await request(app).get("/api/appointments").set(entrar("rec", "recepcao"));
    expect(res.body[0].service_price).toBeNull();
    expect(res.body[0].services[0].price).toBeNull();
  });
});

describe("agenda por profissional", () => {
  it("profissional só enxerga os próprios horários, mesmo pedindo os de outra", async () => {
    await request(app).get("/api/appointments?professional_id=outra").set(entrar("bia", "profissional"));
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: DONA, professionalId: "bia" } }),
    );
  });

  it.each(["put", "delete"] as const)("horário de outra profissional não abre pra ela: %s", async (metodo) => {
    vi.mocked(prisma.appointment.findFirst).mockResolvedValue(null);
    const res = await request(app)[metodo]("/api/appointments/x").set(entrar("bia", "profissional")).send({});
    expect(res.status).toBe(404);
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "x", userId: DONA, professionalId: "bia" } }),
    );
  });

  it("profissional marca no próprio nome, dentro do estúdio da dona", async () => {
    const res = await request(app).post("/api/appointments").set(entrar("bia", "profissional")).send(novo);
    expect(res.status).toBe(201);
    expect(prisma.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: DONA, professionalId: "bia" }) }),
    );
  });

  it("profissional não marca no nome de outra", async () => {
    const res = await request(app)
      .post("/api/appointments")
      .set(entrar("bia", "profissional"))
      .send({ ...novo, professional_id: "outra" });
    expect(res.status).toBe(400);
  });

  it("dona não marca com quem não é da equipe", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
    const res = await request(app)
      .post("/api/appointments")
      .set(entrar(DONA, "dona"))
      .send({ ...novo, professional_id: "estranha" });
    expect(res.status).toBe(400);
  });
});

describe("equipe", () => {
  it("cria o acesso e devolve o link do convite, sem senha nem token guardado", async () => {
    vi.mocked(prisma.user.create).mockResolvedValue(bia as any);
    const res = await request(app)
      .post("/api/team")
      .set(entrar(DONA, "dona"))
      .send({ name: "Bia", email: "BIA@teste.com", role: "profissional" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Bia", pending: true, email_sent: true });
    expect(res.body.invite_url).toContain("convite=1");
    expect(JSON.stringify(res.body)).not.toContain("hash");
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ email: "bia@teste.com", ownerId: DONA }) }),
    );
  });

  it("ninguém cria outra dona", async () => {
    const res = await request(app)
      .post("/api/team")
      .set(entrar(DONA, "dona"))
      .send({ name: "X", email: "x@teste.com", role: "dona" });
    expect(res.status).toBe(400);
  });

  it("não desativa quem ainda tem horário marcado", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(bia as any);
    vi.mocked(prisma.appointment.count).mockResolvedValue(2);
    const res = await request(app).put("/api/team/bia").set(entrar(DONA, "dona")).send({ active: false });
    expect(res.status).toBe(409);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("desativar derruba a sessão", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(bia as any);
    vi.mocked(prisma.appointment.count).mockResolvedValue(0);
    vi.mocked(prisma.user.update).mockResolvedValue({ ...bia, active: false } as any);
    const res = await request(app).put("/api/team/bia").set(entrar(DONA, "dona")).send({ active: false });
    expect(res.status).toBe(200);
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tokenVersion: { increment: 1 } }) }),
    );
  });

  it("não gera link novo pra quem já criou a senha", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ ...bia, resetToken: null, tokenVersion: 1 } as any);
    const res = await request(app).post("/api/team/bia/invite").set(entrar(DONA, "dona"));
    expect(res.status).toBe(400);
  });

  it("conta desativada perde o acesso na hora", async () => {
    const auth = entrar("bia", "profissional");
    vi.mocked(getSession).mockResolvedValue({ tokenVersion: 0, role: "profissional", ownerId: DONA, active: false });
    expect((await request(app).get("/api/appointments").set(auth)).status).toBe(401);
  });
});
