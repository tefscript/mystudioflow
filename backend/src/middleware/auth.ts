import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { getSession, type Role } from "../lib/session";

export interface AuthRequest extends Request {
  // estudio: id da dona. E com ele que clientes, servicos e agendamentos sao guardados
  userId?: string;
  // quem esta logada. Igual ao userId quando e a propria dona
  memberId?: string;
  role?: Role;
  blocked?: boolean;
}

// so confere quem e. Use onde a pessoa precisa entrar mesmo com a assinatura vencida
export async function requireLogin(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Não autenticado" });
    return;
  }

  const token = header.slice(7);
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ error: "Configuração de servidor inválida" });
    return;
  }

  let payload: { userId: string; tv?: number };
  try {
    payload = jwt.verify(token, secret) as { userId: string; tv?: number };
  } catch {
    res.status(401).json({ error: "Token inválido ou expirado" });
    return;
  }

  try {
    // token emitido antes da ultima troca de senha nao vale mais
    const session = await getSession(payload.userId);
    if (!session?.active || session.tokenVersion !== (payload.tv ?? 0)) {
      res.status(401).json({ error: "Sessão encerrada. Entre novamente." });
      return;
    }
    req.memberId = payload.userId;
    req.userId = session.ownerId ?? payload.userId;
    req.role = session.role;
    req.blocked = session.blocked;
  } catch {
    res.status(503).json({ error: "Serviço indisponível. Tente novamente." });
    return;
  }

  next();
}

// o padrao de toda rota: logada e com o estudio em dia
export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  await requireLogin(req, res, () => {
    if (req.blocked) {
      res.status(402).json({ error: "O acesso do estúdio está pausado. Regularize a assinatura pra continuar." });
      return;
    }
    next();
  });
}
