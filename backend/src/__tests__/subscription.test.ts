import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../app";
import prisma from "../lib/prisma";
import { getSession } from "../lib/session";
import { blockedFrom, paidUntil } from "../lib/plans";
import { forgotLimiter, signupIpLimiter } from "../routes/auth";
import { sendAlreadyRegisteredEmail, sendSignupEmail } from "../services/email";

const TOKEN = "t".repeat(40);
const auth = { Authorization: `Bearer ${jwt.sign({ userId: "dona" }, "test-secret-key")}` };
const cadastro = { name: "Ana", studio_name: "Studio Ana", email: "ANA@x.com", plan: "solo", terms: true };

const sub = {
  id: "s1",
  userId: "dona",
  plan: "solo",
  status: "teste",
  accessUntil: new Date("2099-01-10T15:00:00Z"),
  asaasCustomerId: null,
  asaasSubscriptionId: null,
  user: { name: "Ana", email: "ana@x.com", studioName: "Studio Ana" },
};

const asaas = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  forgotLimiter.reset();
  signupIpLimiter.reset();
  vi.stubGlobal("fetch", asaas);
  vi.stubEnv("ASAAS_API_URL", "https://asaas.test/v3");
  vi.stubEnv("ASAAS_API_KEY", "chave");
  vi.stubEnv("ASAAS_WEBHOOK_TOKEN", TOKEN);
  vi.mocked(getSession).mockResolvedValue({ tokenVersion: 0, role: "dona", ownerId: null, active: true });
  vi.mocked(prisma.user.count).mockResolvedValue(0);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const responde = (body: unknown, status = 200) =>
  asaas.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });

describe("prazo do acesso", () => {
  it("o mês pago vai até o mesmo dia do mês seguinte, fim do dia em Brasília", () => {
    expect(paidUntil("2027-01-10").toISOString()).toBe("2027-02-11T02:59:59.000Z");
    expect(paidUntil("2027-01-31").toISOString()).toBe("2027-03-01T02:59:59.000Z");
    expect(paidUntil("2026-12-15").toISOString()).toBe("2027-01-16T02:59:59.000Z");
  });

  it("só quem assinou ganha a tolerância de 3 dias", () => {
    const accessUntil = new Date("2027-01-10T00:00:00Z");
    expect(blockedFrom({ accessUntil, asaasSubscriptionId: null })).toEqual(accessUntil);
    expect(blockedFrom({ accessUntil, asaasSubscriptionId: "x" }).toISOString()).toBe("2027-01-13T00:00:00.000Z");
  });

  it("vencido não entra na agenda, mas consegue pagar", async () => {
    vi.mocked(getSession).mockResolvedValue({
      tokenVersion: 0, role: "dona", ownerId: null, active: true, blocked: true,
    });
    expect((await request(app).get("/api/appointments").set(auth)).status).toBe(402);
    expect((await request(app).get("/api/clients").set(auth)).status).toBe(402);

    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({ ...sub, asaasSubscriptionId: "a1" } as any);
    responde({ data: [{ status: "OVERDUE", dueDate: "2027-01-10", invoiceUrl: "https://asaas.test/i/1" }] });
    const res = await request(app).get("/api/subscription/invoice").set(auth);
    expect(res.body.invoice_url).toBe("https://asaas.test/i/1");
  });
});

describe("cadastro", () => {
  it("cria o estúdio e manda o link, sem devolver nada da conta", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    const res = await request(app).post("/api/auth/signup").send(cadastro);
    expect(res.status).toBe(201);
    expect(Object.keys(res.body)).toEqual(["message"]);
    const { data } = vi.mocked(prisma.user.create).mock.calls[0][0] as any;
    expect(data).toMatchObject({ email: "ana@x.com", studioName: "Studio Ana" });
    expect(data.subscription.create.plan).toBe("solo");
    expect(sendSignupEmail).toHaveBeenCalledWith("ana@x.com", "Ana", expect.any(String));
  });

  it("e-mail que já tem conta recebe a mesma resposta, e a conta não é tocada", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u", name: "Ana", tokenVersion: 0, subscription: null } as any);
    const res = await request(app).post("/api/auth/signup").send(cadastro);
    expect(res.status).toBe(201);
    expect(sendAlreadyRegisteredEmail).toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([{ terms: false }, { plan: "cortesia" }, { email: "x" }, { name: " " }])("recusa %o", async (troca) => {
    expect((await request(app).post("/api/auth/signup").send({ ...cadastro, ...troca })).status).toBe(400);
  });
});

describe("assinar", () => {
  it("cria cliente e assinatura com vencimento no fim do teste", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue(sub as any);
    responde({ id: "cus_1" });
    responde({ id: "sub_1" });
    responde({ data: [{ status: "PENDING", dueDate: "2099-01-10", invoiceUrl: "https://asaas.test/i/2" }] });

    const res = await request(app).post("/api/subscription/checkout").set(auth).send({ cpf_cnpj: "111.444.777-35" });
    expect(res.body.invoice_url).toBe("https://asaas.test/i/2");
    expect(JSON.parse(asaas.mock.calls[1][1].body)).toMatchObject({
      customer: "cus_1", value: 49.9, nextDueDate: "2099-01-10", cycle: "MONTHLY", billingType: "UNDEFINED",
    });
  });

  it("quem já assinou não ganha uma segunda assinatura", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
      ...sub, asaasCustomerId: "cus_1", asaasSubscriptionId: "sub_1",
    } as any);
    responde({ data: [] });
    const res = await request(app).post("/api/subscription/checkout").set(auth).send({ cpf_cnpj: "11144477735" });
    expect(res.body.invoice_url).toBeNull();
    expect(asaas).toHaveBeenCalledTimes(1);
  });

  it("mostra a explicação do Asaas quando o CPF é recusado", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue(sub as any);
    responde({ errors: [{ description: "O CPF informado é inválido." }] }, 400);
    const res = await request(app).post("/api/subscription/checkout").set(auth).send({ cpf_cnpj: "11111111111" });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("CPF");
  });

  it("não volta pro Solo com equipe ativa", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({ ...sub, plan: "estudio" } as any);
    vi.mocked(prisma.user.count).mockResolvedValue(2);
    const res = await request(app).put("/api/subscription/plan").set(auth).send({ plan: "solo" });
    expect(res.status).toBe(409);
  });

  it("erro passageiro do Asaas ao trocar de plano é tentado de novo", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({ ...sub, asaasSubscriptionId: "sub_1" } as any);
    responde({ errors: [{ description: "Ocorreu um erro desconhecido." }] }, 500);
    responde({ id: "sub_1" });
    const res = await request(app).put("/api/subscription/plan").set(auth).send({ plan: "estudio" });
    expect(res.status).toBe(200);
    expect(asaas).toHaveBeenCalledTimes(2);
  });

  it("criar assinatura nunca é repetido, pra não cobrar duas vezes", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({ ...sub, asaasCustomerId: "cus_1" } as any);
    responde({}, 500);
    const res = await request(app).post("/api/subscription/checkout").set(auth).send({ cpf_cnpj: "11144477735" });
    expect(res.status).toBe(502);
    expect(asaas).toHaveBeenCalledTimes(1);
  });

  it("profissional não mexe na assinatura", async () => {
    vi.mocked(getSession).mockResolvedValue({ tokenVersion: 0, role: "profissional", ownerId: "dona", active: true });
    expect((await request(app).delete("/api/subscription").set(auth)).status).toBe(403);
  });

  it("plano Solo não aceita equipe", async () => {
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({ plan: "solo" } as any);
    const res = await request(app).post("/api/team").set(auth).send({ name: "B", email: "b@x.com", role: "recepcao" });
    expect(res.status).toBe(409);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});

describe("aviso do Asaas", () => {
  const avisa = (body: object, token = TOKEN) =>
    request(app).post("/api/subscription/webhook").set("asaas-access-token", token).send(body);
  const pago = { event: "PAYMENT_RECEIVED", payment: { subscription: "sub_1", dueDate: "2027-01-10" } };

  it("sem o token certo não libera nada", async () => {
    expect((await avisa(pago, "errado")).status).toBe(401);
    expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
  });

  it("sem token configurado no servidor, fica fechado", async () => {
    vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "");
    expect((await avisa(pago, "")).status).toBe(503);
  });

  it("pagamento libera um mês a partir do vencimento, e só avança", async () => {
    expect((await avisa(pago)).status).toBe(200);
    const until = paidUntil("2027-01-10");
    expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
      where: { asaasSubscriptionId: "sub_1", accessUntil: { lt: until } },
      data: { accessUntil: until },
    });
  });

  it("cobrança que não é de assinatura é ignorada com ok", async () => {
    const res = await avisa({ event: "PAYMENT_RECEIVED", payment: { dueDate: "2027-01-10" } });
    expect(res.status).toBe(200);
    expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
  });
});
