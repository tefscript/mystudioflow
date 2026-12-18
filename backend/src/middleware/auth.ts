import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { getTokenVersion } from "../lib/session";

export interface AuthRequest extends Request {
  userId?: string;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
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
    const version = await getTokenVersion(payload.userId);
    if (version === null || version !== (payload.tv ?? 0)) {
      res.status(401).json({ error: "Sessão encerrada. Entre novamente." });
      return;
    }
  } catch {
    res.status(503).json({ error: "Serviço indisponível. Tente novamente." });
    return;
  }

  req.userId = payload.userId;
  next();
}
