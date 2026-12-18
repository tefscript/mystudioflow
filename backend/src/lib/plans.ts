export const PLANS = {
  solo: { name: "Solo", price: 49.9, people: 1 },
  estudio: { name: "Estúdio", price: 89.9, people: 4 },
} as const;

export type PlanId = keyof typeof PLANS;

export const TRIAL_DAYS = 14;
// depois que o mes pago vence, ainda funciona uns dias: boleto e Pix demoram a ser pagos
const TOLERANCIA_DIAS = 3;
const DIA = 24 * 60 * 60 * 1000;

interface SubscriptionRow {
  plan: string;
  accessUntil: Date;
  asaasSubscriptionId: string | null;
}

// ultimo instante em que o estudio consegue usar o sistema
export function blockedFrom(sub: Pick<SubscriptionRow, "accessUntil" | "asaasSubscriptionId">): Date {
  const extra = sub.asaasSubscriptionId ? TOLERANCIA_DIAS * DIA : 0;
  return new Date(sub.accessUntil.getTime() + extra);
}

export function trialEnd(now = new Date()): Date {
  return new Date(now.getTime() + TRIAL_DAYS * DIA);
}

// fim do periodo pago: um mes depois do vencimento, ate o fim do dia em Brasilia.
// Conta a partir do vencimento, e nao de hoje: o mesmo aviso repetido da sempre a mesma data
export function paidUntil(dueDate: string): Date {
  const [y, m, d] = dueDate.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  // 23:59:59 em Brasilia = 02:59:59 do dia seguinte em UTC
  return new Date(Date.UTC(y, m, Math.min(d, ultimoDia) + 1, 2, 59, 59));
}

// quantas pessoas cabem no estudio, contando a dona. Sem assinatura (cortesia) nao tem limite
export function peopleLimit(sub: { plan: string } | null | undefined): number {
  if (!sub) return Infinity;
  return PLANS[sub.plan as PlanId]?.people ?? 1;
}
