-- equipe: cada pessoa tem login proprio, ligado ao estudio da dona (owner_id nulo = dona)
ALTER TABLE "users" ADD COLUMN "owner_id" TEXT;
ALTER TABLE "users" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'dona';
ALTER TABLE "users" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "users_owner_id_idx" ON "users"("owner_id");
ALTER TABLE "users" ADD CONSTRAINT "users_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- quem atende. Os agendamentos que ja existem ficam com a dona
ALTER TABLE "appointments" ADD COLUMN "professional_id" TEXT;
UPDATE "appointments" SET "professional_id" = "user_id";
CREATE INDEX "appointments_professional_id_date_idx" ON "appointments"("professional_id", "date");
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
