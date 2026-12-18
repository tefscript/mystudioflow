// o nome do estudio fica na conta da dona, e a equipe enxerga o mesmo
export const withStudio = { owner: { select: { studioName: true } } } as const;

interface UserRow {
  id: string;
  name: string;
  email: string;
  whatsapp: string | null;
  studioName: string;
  role: string;
  owner?: { studioName: string } | null;
}

export function formatUser(user: UserRow) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    studio_name: user.owner?.studioName ?? user.studioName,
    whatsapp: user.whatsapp,
    role: user.role ?? "dona",
  };
}
