import { Router, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { formatUser, withStudio } from "../lib/userView";
import { requireLogin, AuthRequest } from "../middleware/auth";

const router = Router();
router.use(requireLogin);

const profileSchema = z.object({
  name: z.string().min(1).optional(),
  studio_name: z.string().optional(),
  email: z.string().email("E-mail inválido").optional(),
  whatsapp: z.string().optional(),
  password: z.string().min(6, "Senha deve ter ao menos 6 caracteres").optional(),
  current_password: z.string().optional(),
});

router.put("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = profileSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  const { name, studio_name, whatsapp, password, current_password } = parse.data;
  const email = parse.data.email?.toLowerCase();

  const atual = await prisma.user.findUnique({ where: { id: req.memberId } });
  if (!atual) {
    res.status(404).json({ error: "Usuário não encontrado" });
    return;
  }

  // e-mail e senha sao a chave da conta: so troca quem sabe a senha atual
  const trocaEmail = email !== undefined && email !== atual.email;
  if (password || trocaEmail) {
    const ok = !!current_password && (await bcrypt.compare(current_password, atual.password));
    if (!ok) {
      res.status(400).json({ error: "Informe a senha atual correta pra trocar o e-mail ou a senha" });
      return;
    }
  }

  const updateData: Record<string, unknown> = {};
  if (name) updateData.name = name;
  // o nome do estudio so a dona muda
  if (studio_name !== undefined && req.role === "dona") updateData.studioName = studio_name;
  if (email) updateData.email = email;
  if (whatsapp !== undefined) updateData.whatsapp = whatsapp;
  if (password) {
    updateData.password = await bcrypt.hash(password, 10);
    updateData.tokenVersion = { increment: 1 };
  }

  let user;
  try {
    user = await prisma.user.update({
      where: { id: req.memberId },
      data: updateData,
      include: withStudio,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(409).json({ error: "Este e-mail já está em uso" });
      return;
    }
    console.error("Erro ao atualizar perfil:", err);
    res.status(500).json({ error: "Erro ao atualizar perfil" });
    return;
  }

  // trocar a senha derruba as outras sessoes; esta continua com um token novo
  const token = password
    ? jwt.sign({ userId: user.id, tv: user.tokenVersion ?? 0 }, process.env.JWT_SECRET!, {
        expiresIn: (process.env.JWT_EXPIRES_IN || "7d") as jwt.SignOptions["expiresIn"],
      })
    : undefined;

  res.json({
    ...(token ? { token } : {}),
    ...formatUser(user),
  });
});

export default router;
