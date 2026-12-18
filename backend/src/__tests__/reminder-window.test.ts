import { describe, it, expect, vi } from "vitest";

// o setup mocka o job inteiro; aqui testamos a janela de verdade
async function buildWindow(now: Date) {
  const real = await vi.importActual<typeof import("../jobs/reminderJob")>("../jobs/reminderJob");
  return real.buildWindow(now);
}

describe("janela do lembrete", () => {
  it("pega os 15 minutos que comecam daqui a 12h, no horario de Brasilia", async () => {
    expect(await buildWindow(new Date("2026-12-18T11:00:02Z"))).toEqual([
      { date: "2026-12-18", time: { gte: "20:00", lt: "20:15" } },
    ]);
  });

  it("na virada do dia nao perde os horarios antes da meia-noite", async () => {
    expect(await buildWindow(new Date("2026-12-18T14:45:00Z"))).toEqual([
      { date: "2026-12-18", time: { gte: "23:45" } },
      { date: "2026-12-19", time: { lt: "00:00" } },
    ]);
  });
});
