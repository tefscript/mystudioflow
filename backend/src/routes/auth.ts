import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { z } from "zod";
import prisma from "../lib/prisma";
import { requireLogin, AuthRequest } from "../middleware/auth";
import { sendPasswordResetEmail, sendSignupEmail, sendAlreadyRegisteredEmail } from "../services/email";
import { hashToken, newResetToken } from "../lib/resetToken";
import { formatUser, withStudio } from "../lib/userView";
import { trialEnd } from "../lib/plans";
import { AttemptLimiter } from "../lib/rateLimit";

const router = Router();

const QUINZE_MIN = 15 * 60 * 1000;
// conta + IP trava cedo; conta e IP sozinhos tem mais folga, pra dificultar que alguem
// tranque a dona do estudio do lado de fora errando a senha dela de proposito
export const loginLimiter = new AttemptLimiter(5, QUINZE_MIN);
export const loginAccountLimiter = new AttemptLimiter(50, QUINZE_MIN);
export const loginIpLimiter = new AttemptLimiter(50, QUINZE_MIN);
export const forgotLimiter = new AttemptLimiter(3, QUINZE_MIN);
export const signupIpLimiter = new AttemptLimiter(10, 60 * 60 * 1000);

// hash de uma senha que ninguem usa: com e-mail inexistente a resposta demora o mesmo tanto
const HASH_FALSO = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);

const loginSchema = z.object({
  email: z.string().email("E-mail inválido"),
  password: z.string().min(1, "Senha é obrigatória"),
});

const signupSchema = z.object({
  name: z.string().trim().min(1, "Informe seu nome").max(80, "Nome muito longo"),
  studio_name: z.string().trim().min(1, "Informe o nome do estúdio").max(80, "Nome do estúdio muito longo"),
  email: z.string().trim().email("E-mail inválido").max(200),
  plan: z.enum(["solo", "estudio"]),
  terms: z.literal(true, { errorMap: () => ({ message: "É preciso aceitar os termos de uso" }) }),
});

const resetSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(6),
});

router.post("/login", async (req: Request, res: Response): Promise<void> => {
  const parse = loginSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  const { password } = parse.data;
  const email = parse.data.email.toLowerCase();
  const ip = req.ip ?? "";
  const contaIp = `${email}|${ip}`;

  const espera = Math.max(
    loginLimiter.retryAfter(contaIp),
    loginAccountLimiter.retryAfter(email),
    loginIpLimiter.retryAfter(ip),
  );
  if (espera > 0) {
    res.set("Retry-After", String(espera));
    res.status(429).json({ error: `Muitas tentativas. Tente de novo em ${Math.ceil(espera / 60)} min.` });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email }, include: withStudio });
  const valid = await bcrypt.compare(password, user?.password ?? HASH_FALSO);
  if (!user || !valid) {
    loginLimiter.hit(contaIp);
    loginAccountLimiter.hit(email);
    loginIpLimiter.hit(ip);
    res.status(401).json({ error: "E-mail ou senha incorretos" });
    return;
  }

  if (user.active === false) {
    res.status(403).json({ error: "Seu acesso foi desativado. Fale com a dona do estúdio." });
    return;
  }

  loginLimiter.clear(contaIp);
  loginAccountLimiter.clear(email);

  const secret = process.env.JWT_SECRET!;
  const expiresIn = (process.env.JWT_EXPIRES_IN || "7d") as jwt.SignOptions["expiresIn"];
  const token = jwt.sign({ userId: user.id, tv: user.tokenVersion ?? 0 }, secret, { expiresIn });

  res.json({
    token,
    user: formatUser(user),
  });
});

// cadastro aberto. Nao pede senha aqui: ela e criada pelo link que chega no e-mail. Assim
// ninguem abre conta com o e-mail de outra pessoa sabendo a senha
router.post("/signup", async (req: Request, res: Response): Promise<void> => {
  const parse = signupSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }
  const { name, studio_name, plan } = parse.data;
  const email = parse.data.email.toLowerCase();
  const ip = req.ip ?? "";

  if (signupIpLimiter.retryAfter(ip) > 0 || forgotLimiter.retryAfter(email) > 0) {
    res.status(429).json({ error: "Muitos pedidos seguidos. Aguarde alguns minutos." });
    return;
  }
  signupIpLimiter.hit(ip);
  forgotLimiter.hit(email);

  try {
    const existing = await prisma.user.findUnique({ where: { email }, include: { subscription: true } });
    const { token, data } = newResetToken(24 * 60 * 60 * 1000);

    if (!existing) {
      const senha = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
      // conta, configuracoes e assinatura nascem juntas: se uma falhar, nenhuma fica no banco
      await prisma.user.create({
        data: {
          name,
          email,
          studioName: studio_name,
          password: senha,
          ...data,
          settings: { create: {} },
          subscription: { create: { plan, accessUntil: trialEnd(), termsAcceptedAt: new Date() } },
        },
      });
      await sendSignupEmail(email, name, token);
    } else if (existing.subscription && existing.tokenVersion === 0) {
      // ja pediu e ainda nao criou a senha: link novo
      await prisma.user.update({ where: { id: existing.id }, data });
      await sendSignupEmail(email, existing.name, token);
    } else {
      await sendAlreadyRegisteredEmail(email, existing.name);
    }
  } catch (err) {
    console.error("Erro no cadastro:", err instanceof Error ? err.message : err);
    res.status(500).json({ error: "Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos." });
    return;
  }

  // a mesma resposta nos tres casos, pra nao revelar quem ja tem conta
  res.status(201).json({ message: "Enviamos um link pro seu e-mail." });
});

router.post("/logout", (_req: Request, res: Response): void => {
  res.json({ message: "Logout realizado" });
});

router.get("/me", requireLogin, async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { id: req.memberId }, include: withStudio });
  if (!user) {
    res.status(404).json({ error: "Usuário não encontrado" });
    return;
  }
  res.json(formatUser(user));
});

router.post("/forgot-password", async (req: Request, res: Response): Promise<void> => {
  const { email } = req.body;
  if (!email || typeof email !== "string") {
    res.status(400).json({ error: "E-mail obrigatório" });
    return;
  }

  if (forgotLimiter.retryAfter(email.toLowerCase()) > 0) {
    res.status(429).json({ error: "Muitos pedidos seguidos. Aguarde alguns minutos." });
    return;
  }
  forgotLimiter.hit(email.toLowerCase());

  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });

  // Sempre retorna sucesso para não vazar se o e-mail existe
  if (!user || user.active === false) {
    res.json({ message: "Se este e-mail estiver cadastrado, você receberá as instruções em breve." });
    return;
  }

  const { token, data } = newResetToken(60 * 60 * 1000); // 1 hora

  await prisma.user.update({
    where: { id: user.id },
    data,
  });

  try {
    await sendPasswordResetEmail(user.email, user.name, token);
  } catch (err) {
    console.error("Erro ao enviar e-mail de reset:", err);
    res.status(500).json({ error: "Erro ao enviar e-mail. Tente novamente mais tarde." });
    return;
  }

  res.json({ message: "Se este e-mail estiver cadastrado, você receberá as instruções em breve." });
});

router.post("/reset-password", async (req: Request, res: Response): Promise<void> => {
  // token e senha tem que ser texto: um objeto aqui viraria operador do Prisma no where
  const parse = resetSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Token e nova senha (mínimo 6 caracteres) são obrigatórios" });
    return;
  }
  const { token, password } = parse.data;

  const user = await prisma.user.findFirst({
    where: {
      resetToken: hashToken(token),
      resetTokenExpiry: { gt: new Date() },
    },
    include: { subscription: { select: { id: true } } },
  });

  if (!user || user.active === false) {
    res.status(400).json({ error: "Link inválido ou expirado. Solicite um novo." });
    return;
  }

  const hashed = await bcrypt.hash(password, 10);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashed,
      resetToken: null,
      resetTokenExpiry: null,
      tokenVersion: { increment: 1 },
      // primeira senha de um estudio novo: os 14 dias contam daqui, nao do preenchimento do cadastro
      ...(user.subscription && user.tokenVersion === 0
        ? { subscription: { update: { accessUntil: trialEnd() } } }
        : {}),
    },
  });

  res.json({ message: "Senha redefinida com sucesso!" });
});

export default router;
