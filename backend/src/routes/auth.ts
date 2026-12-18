import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { z } from "zod";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { sendPasswordResetEmail } from "../services/email";
import { AttemptLimiter } from "../lib/rateLimit";

const router = Router();

const QUINZE_MIN = 15 * 60 * 1000;
// conta + IP trava cedo; conta e IP sozinhos tem mais folga, pra dificultar que alguem
// tranque a dona do estudio do lado de fora errando a senha dela de proposito
export const loginLimiter = new AttemptLimiter(5, QUINZE_MIN);
export const loginAccountLimiter = new AttemptLimiter(50, QUINZE_MIN);
export const loginIpLimiter = new AttemptLimiter(50, QUINZE_MIN);
export const forgotLimiter = new AttemptLimiter(3, QUINZE_MIN);

// hash de uma senha que ninguem usa: com e-mail inexistente a resposta demora o mesmo tanto
const HASH_FALSO = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);

// no banco fica so o hash do token de redefinicao, o token mesmo vai so no e-mail
function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

const loginSchema = z.object({
  email: z.string().email("E-mail inválido"),
  password: z.string().min(1, "Senha é obrigatória"),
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

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, user?.password ?? HASH_FALSO);
  if (!user || !valid) {
    loginLimiter.hit(contaIp);
    loginAccountLimiter.hit(email);
    loginIpLimiter.hit(ip);
    res.status(401).json({ error: "E-mail ou senha incorretos" });
    return;
  }

  loginLimiter.clear(contaIp);
  loginAccountLimiter.clear(email);

  const secret = process.env.JWT_SECRET!;
  const expiresIn = (process.env.JWT_EXPIRES_IN || "7d") as jwt.SignOptions["expiresIn"];
  const token = jwt.sign({ userId: user.id, tv: user.tokenVersion ?? 0 }, secret, { expiresIn });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      studio_name: user.studioName,
      whatsapp: user.whatsapp,
    },
  });
});

router.post("/logout", (_req: Request, res: Response): void => {
  res.json({ message: "Logout realizado" });
});

router.get("/me", requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) {
    res.status(404).json({ error: "Usuário não encontrado" });
    return;
  }
  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    studio_name: user.studioName,
    whatsapp: user.whatsapp,
  });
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
  if (!user) {
    res.json({ message: "Se este e-mail estiver cadastrado, você receberá as instruções em breve." });
    return;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: hashToken(token), resetTokenExpiry: expiry },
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
  });

  if (!user) {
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
    },
  });

  res.json({ message: "Senha redefinida com sucesso!" });
});

export default router;
