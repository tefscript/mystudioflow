import prisma from "./prisma";
import { blockedFrom } from "./plans";

export type Role = "dona" | "profissional" | "recepcao";

export interface Session {
  tokenVersion: number;
  role: Role;
  // conta da dona do estudio, ou null se a propria pessoa e a dona
  ownerId: string | null;
  active: boolean;
  // teste ou assinatura do estudio venceu
  blocked?: boolean;
}

const subscription = { select: { accessUntil: true, asaasSubscriptionId: true } } as const;

// situacao atual da conta, ou null se ela nao existe mais
export async function getSession(memberId: string): Promise<Session | null> {
  const user = await prisma.user.findUnique({
    where: { id: memberId },
    select: {
      tokenVersion: true,
      role: true,
      ownerId: true,
      active: true,
      subscription,
      // a equipe depende da assinatura da dona
      owner: { select: { subscription } },
    },
  });
  if (!user) return null;
  const sub = user.ownerId ? user.owner?.subscription : user.subscription;
  return {
    tokenVersion: user.tokenVersion,
    role: user.role as Role,
    ownerId: user.ownerId,
    active: user.active,
    blocked: !!sub && blockedFrom(sub) < new Date(),
  };
}
