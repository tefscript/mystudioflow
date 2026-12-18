import { describe, it, expect } from "vitest";
import { interpretClientReply } from "../lib/clientReply";

describe("interpretClientReply", () => {
  it.each([
    ["SIM", "confirmar"],
    ["não tem problema, confirmo", "confirmar"],
    ["Sem problemas, vou sim!", "confirmar"],
    ["não vou faltar", "confirmar"],
    ["não", "cancelar"],
    ["Não vou poder ir", "cancelar"],
    ["preciso desmarcar", "cancelar"],
    ["não tem problema, pode cancelar", "cancelar"],
    ["vou precisar remarcar", null],
    ["não consigo, pode ser outro dia?", null],
    ["oi, tudo bem?", null],
  ])('"%s" vira %s', (texto, esperado) => {
    expect(interpretClientReply(texto)).toBe(esperado);
  });
});
