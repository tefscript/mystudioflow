import { blockedFrom } from "./plans";

// nome do estudio e assinatura ficam na conta da dona, e a equipe enxerga os mesmos
export const withStudio = {
  subscription: true,
  owner: { select: { studioName: true, subscription: true } },
} as const;

interface SubscriptionRow {
  plan: string;
  status: string;
  accessUntil: Date;
  asaasSubscriptionId: string | null;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  whatsapp: string | null;
  studioName: string;
  role: string;
  subscription?: SubscriptionRow | null;
  owner?: { studioName: string; subscription?: SubscriptionRow | null } | null;
}

export function formatUser(user: UserRow) {
  const sub = user.owner ? user.owner.subscription : user.subscription;
  const isOwner = !user.role || user.role === "dona";
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    studio_name: user.owner?.studioName ?? user.studioName,
    whatsapp: user.whatsapp,
    role: user.role ?? "dona",
    blocked: !!sub && blockedFrom(sub) < new Date(),
    // plano e vencimento sao assunto da dona. null = cortesia
    subscription:
      isOwner && sub
        ? {
            plan: sub.plan,
            status: sub.status,
            access_until: sub.accessUntil.toISOString(),
            subscribed: !!sub.asaasSubscriptionId,
          }
        : null,
  };
}
