import prisma from "./prisma";

// versao atual da sessao da usuaria, ou null se a conta nao existe mais
export async function getTokenVersion(userId: string): Promise<number | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tokenVersion: true },
  });
  return user ? user.tokenVersion : null;
}
