import prisma from "./prisma";
import { logWhatsAppError, type SendResult } from "../services/whatsapp";

// espera o envio terminar e guarda o resultado no agendamento, pra profissional ver na agenda.
// Nunca lanca erro: falha de WhatsApp nao pode derrubar o agendamento
export async function trackWhatsApp(
  appointmentId: string,
  tipo: string,
  envio: Promise<SendResult>,
): Promise<void> {
  let status: SendResult | "falhou";
  try {
    status = await envio;
  } catch (err) {
    logWhatsAppError(tipo, err);
    status = "falhou";
  }

  try {
    // SQL direto pra nao mexer no updated_at: o sino usa essa data pra saber quando a cliente respondeu
    await prisma.$executeRaw`UPDATE "appointments" SET "wa_status" = ${status} WHERE "id" = ${appointmentId}`;
  } catch (err) {
    logWhatsAppError(`status de ${tipo}`, err);
  }
}
