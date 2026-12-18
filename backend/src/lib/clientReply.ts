export type ClientReply = "confirmar" | "cancelar" | null;

// frases com "nao" ou "problema" que nao querem dizer cancelamento
const NEUTRAS =
  /\b(nao tem problema|nao ha problema|sem problemas?|nao se preocupe?|nao vou faltar|nao vou cancelar|nao quero cancelar|nao precisa cancelar|nao cancela)\b/g;
const REMARCAR =
  /\b(remarcar|remarca|reagendar|reagenda|outro (dia|horario)|(mudar|trocar) o (dia|horario))\b/;
const CANCELAR = /\b(nao|cancelar|cancelado|cancela|cancele|desmarcar|desmarca|desmarco|impossivel)\b/;
const CONFIRMAR = /\b(sim|ok|confirmo|confirmar|confirmado|pode|vou|certo|claro|combinado)\b/;

// entende a resposta da cliente no WhatsApp. Na duvida devolve null e ninguem mexe na agenda
export function interpretClientReply(text: string): ClientReply {
  const normalized = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // pedido de troca de horario quem resolve e a profissional
  if (REMARCAR.test(normalized)) return null;

  const limpo = normalized.replace(NEUTRAS, " ");

  // cancelamento tem prioridade: "nao vou poder ir" tem "vou" e "nao", e tem que cancelar
  if (CANCELAR.test(limpo)) return "cancelar";
  if (CONFIRMAR.test(limpo) || /\bnao vou faltar\b/.test(normalized)) return "confirmar";
  return null;
}
