-- versao da sessao: trocar a senha aumenta o numero e derruba os tokens antigos
ALTER TABLE "users" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;

-- cliente com historico e arquivada em vez de apagada, pra nao sumir com o faturamento
ALTER TABLE "clients" ADD COLUMN "archived_at" TIMESTAMP(3);

-- resultado do ultimo envio de WhatsApp e controle pra nao repetir lembrete
ALTER TABLE "appointments" ADD COLUMN "wa_status" TEXT;
ALTER TABLE "appointments" ADD COLUMN "reminder_sent_at" TIMESTAMP(3);

-- preco no momento do agendamento. Os antigos recebem o preco atual do servico
ALTER TABLE "appointment_services" ADD COLUMN "price" DECIMAL(10,2);
UPDATE "appointment_services" AS aps SET "price" = s."price" FROM "services" AS s WHERE s."id" = aps."service_id";

CREATE INDEX "appointments_user_id_date_idx" ON "appointments"("user_id", "date");
CREATE INDEX "appointments_client_id_idx" ON "appointments"("client_id");
CREATE INDEX "clients_user_id_idx" ON "clients"("user_id");

-- textos das mensagens: existem em producao, mas nunca tiveram migration. Num banco novo faltavam
ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "wa_msg_confirmation" TEXT;
ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "wa_msg_reminder" TEXT;
ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "wa_msg_reschedule" TEXT;
