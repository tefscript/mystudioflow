import type { PlanId } from "@/lib/api";

export const TRIAL_DAYS = 14;
export const CONTACT = "contato@mystudioflow.com.br";

// os mesmos valores de backend/src/lib/plans.ts, que e quem cobra de verdade
export const plans: { id: PlanId; name: string; price: string; people: string; text: string }[] = [
  {
    id: "solo",
    name: "Solo",
    price: "49,90",
    people: "1 pessoa",
    text: "Pra quem atende sozinha.",
  },
  {
    id: "estudio",
    name: "Estúdio",
    price: "89,90",
    people: "até 4 pessoas",
    text: "Cada uma com o próprio acesso, e uma agenda por profissional.",
  },
];

export const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? id;
