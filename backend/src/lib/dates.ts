const TZ = "America/Sao_Paulo";

// data no horario de Brasilia (o servidor roda em UTC; depois das 21h o UTC ja e o dia seguinte)
export function toDateStr(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}

export function toTimeStr(d: Date): string {
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

// meio-dia UTC pra nao escorregar de dia por causa do fuso
export function addDaysStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split("T")[0];
}
