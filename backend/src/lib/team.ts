import { Response, NextFunction } from "express";
import type { AuthRequest } from "../middleware/auth";

export function onlyOwner(req: AuthRequest, res: Response, next: NextFunction): void {
  if (req.role !== "dona") {
    res.status(403).json({ error: "Só a dona do estúdio pode fazer isso" });
    return;
  }
  next();
}

// agendamentos de uma pessoa. Agendamento sem profissional conta como da dona
export function professionalWhere(studioId: string, professionalId: string) {
  return professionalId === studioId
    ? { AND: [{ OR: [{ professionalId }, { professionalId: null }] }] }
    : { professionalId };
}

// agendamentos que quem esta logada pode ver: a profissional so os dela, dona e recepcao todos
export function visibleAppointments(req: AuthRequest) {
  return {
    userId: req.userId!,
    ...(req.role === "profissional" ? professionalWhere(req.userId!, req.memberId!) : {}),
  };
}

// a recepcao cuida da agenda, mas nao ve faturamento
export function seesValues(req: AuthRequest): boolean {
  return req.role !== "recepcao";
}
