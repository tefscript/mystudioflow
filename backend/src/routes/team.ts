import { Router, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { onlyOwner } from "../lib/team";
import { newResetToken } from "../lib/resetToken";
import { peopleLimit } from "../lib/plans";
import { toDateStr } from "../lib/dates";
import { inviteUrl, sendInviteEmail } from "../services/email";

const router = Router();
router.use(requireAuth);

const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;
const role = z.enum(["profissional", "recepcao"]);

const createSchema = z.object({
  name: z.string().trim().min(1, "Nome é obrigatório"),
  email: z.string().trim().email("E-mail inválido"),
  role,
});

const updateSchema = z.object({
  name: z.string().trim().min(1, "Nome é obrigatório").optional(),
  role: role.optional(),
  active: z.boolean().optional(),
});

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  ownerId: string | null;
  resetToken: string | null;
  tokenVersion: number;
}

function formatMember(m: Member, comEmail: boolean) {
  return {
    id: m.id,
    name: m.name,
    role: m.role,
    active: m.active,
    // a primeira senha sobe a versao: convite aberto e versao 0 = ainda nao entrou
    ...(comEmail ? { email: m.email, pending: !!m.ownerId && !!m.resetToken && m.tokenVersion === 0 } : {}),
  };
}

async function invite(member: { id: string; email: string; name: string }, studioId: string) {
  const { token, data } = newResetToken(SETE_DIAS);
  await prisma.user.update({ where: { id: member.id }, data });
  const studio = await prisma.user.findUnique({ where: { id: studioId }, select: { studioName: true } });

  let emailSent = true;
  try {
    await sendInviteEmail(member.email, member.name, studio?.studioName ?? "MyStudioFlow", token);
  } catch (err) {
    console.error("Erro ao enviar convite:", err instanceof Error ? err.message : err);
    emailSent = false;
  }
  // o link volta pra dona poder mandar pelo WhatsApp tambem
  return { email_sent: emailSent, invite_url: inviteUrl(token) };
}

router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const studioId = req.userId!;
  const members = await prisma.user.findMany({
    where: req.role === "profissional" ? { id: req.memberId! } : { OR: [{ id: studioId }, { ownerId: studioId }] },
    orderBy: { createdAt: "asc" },
  });
  // a dona sempre primeiro
  members.sort((a, b) => Number(b.id === studioId) - Number(a.id === studioId));
  res.json(members.map((m) => formatMember(m, req.role === "dona")));
});

router.post("/", onlyOwner, async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = createSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }

  const cheio = await teamFull(req.userId!);
  if (cheio) {
    res.status(409).json({ error: cheio });
    return;
  }

  let member;
  try {
    member = await prisma.user.create({
      data: {
        name: parse.data.name,
        email: parse.data.email.toLowerCase(),
        role: parse.data.role,
        ownerId: req.userId!,
        // senha que ninguem sabe: quem entra cria a dela pelo convite
        password: await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10),
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(409).json({ error: "Este e-mail já tem uma conta no MyStudioFlow" });
      return;
    }
    console.error("Erro ao criar acesso da equipe:", err);
    res.status(500).json({ error: "Erro ao criar o acesso" });
    return;
  }

  const convite = await invite(member, req.userId!);
  res.status(201).json({ ...formatMember(member, true), pending: true, ...convite });
});

// mensagem de erro se o plano nao comporta mais uma pessoa, ou null se cabe
async function teamFull(studioId: string): Promise<string | null> {
  const sub = await prisma.subscription.findUnique({ where: { userId: studioId }, select: { plan: true } });
  const limite = peopleLimit(sub);
  if (limite === Infinity) return null;
  const ativas = await prisma.user.count({ where: { ownerId: studioId, active: true } });
  if (1 + ativas < limite) return null;
  return limite === 1
    ? "O plano Solo é pra uma pessoa. Mude pro plano Estúdio pra ter equipe."
    : `Seu plano é pra até ${limite} pessoas, contando com você.`;
}

async function findMember(req: AuthRequest, res: Response) {
  const member = await prisma.user.findFirst({
    where: { id: String(req.params.id), ownerId: req.userId! },
  });
  if (!member) res.status(404).json({ error: "Pessoa não encontrada na equipe" });
  return member;
}

router.put("/:id", onlyOwner, async (req: AuthRequest, res: Response): Promise<void> => {
  const parse = updateSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: parse.error.errors[0].message });
    return;
  }
  const member = await findMember(req, res);
  if (!member) return;

  const deixaDeAtender =
    (parse.data.active === false && member.active) ||
    (parse.data.role === "recepcao" && member.role !== "recepcao");

  // horario marcado com quem nao atende mais ficaria esquecido: primeiro passa pra outra pessoa
  if (deixaDeAtender) {
    const futuros = await prisma.appointment.count({
      where: {
        userId: req.userId!,
        professionalId: member.id,
        date: { gte: toDateStr(new Date()) },
        status: { in: ["aguardando", "confirmado"] },
      },
    });
    if (futuros > 0) {
      res.status(409).json({
        error: `${member.name} ainda tem ${futuros} ${futuros === 1 ? "horário marcado" : "horários marcados"}. Passe pra outra profissional ou cancele na agenda antes.`,
      });
      return;
    }
  }

  if (parse.data.active === true && !member.active) {
    const cheio = await teamFull(req.userId!);
    if (cheio) {
      res.status(409).json({ error: cheio });
      return;
    }
  }

  const updated = await prisma.user.update({
    where: { id: member.id },
    data: {
      ...parse.data,
      // quem saiu perde a sessao aberta e o convite que nao usou
      ...(parse.data.active === false
        ? { tokenVersion: { increment: 1 }, resetToken: null, resetTokenExpiry: null }
        : {}),
    },
  });
  res.json(formatMember(updated, true));
});

router.post("/:id/invite", onlyOwner, async (req: AuthRequest, res: Response): Promise<void> => {
  const member = await findMember(req, res);
  if (!member) return;
  // link novo so pra quem ainda nao criou a senha: depois disso a senha e so dela
  if (!formatMember(member, true).pending) {
    res.status(400).json({ error: "Essa pessoa já criou a senha. Ela pode usar o \"Esqueci minha senha\"." });
    return;
  }
  res.json(await invite(member, req.userId!));
});

export default router;
