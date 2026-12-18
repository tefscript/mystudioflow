import prisma from "./prisma";

export type Role = "dona" | "profissional" | "recepcao";

export interface Session {
  tokenVersion: number;
  role: Role;
  // conta da dona do estudio, ou null se a propria pessoa e a dona
  ownerId: string | null;
  active: boolean;
}

// situacao atual da conta, ou null se ela nao existe mais
export async function getSession(memberId: string): Promise<Session | null> {
  const user = await prisma.user.findUnique({
    where: { id: memberId },
    select: { tokenVersion: true, role: true, ownerId: true, active: true },
  });
  return user ? { ...user, role: user.role as Role } : null;
}
