-- CreateEnum
CREATE TYPE "RecordSequenceKind" AS ENUM ('SAV', 'PROJECT');

-- CreateTable
CREATE TABLE "record_sequences" (
    "id" TEXT NOT NULL,
    "subsidiary_id" TEXT NOT NULL,
    "kind" "RecordSequenceKind" NOT NULL,
    "year" INTEGER NOT NULL,
    "last_sequence" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "record_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "record_sequences_subsidiary_id_kind_year_key" ON "record_sequences"("subsidiary_id", "kind", "year");

-- AddForeignKey
ALTER TABLE "record_sequences" ADD CONSTRAINT "record_sequences_subsidiary_id_fkey" FOREIGN KEY ("subsidiary_id") REFERENCES "subsidiaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprend le plus grand numéro déjà attribué : aucun numéro existant ne sera réémis.
INSERT INTO "record_sequences" ("id", "subsidiary_id", "kind", "year", "last_sequence")
SELECT gen_random_uuid()::text, "subsidiary_id", 'SAV', split_part("ticket_number", '-', 3)::int, MAX(split_part("ticket_number", '-', 4)::int)
FROM "sav_tickets"
WHERE "ticket_number" ~ '^SAV-[A-Za-z0-9]+-[0-9]{4}-[0-9]+$'
GROUP BY "subsidiary_id", split_part("ticket_number", '-', 3);

INSERT INTO "record_sequences" ("id", "subsidiary_id", "kind", "year", "last_sequence")
SELECT gen_random_uuid()::text, "subsidiary_id", 'PROJECT', split_part("code", '-', 3)::int, MAX(split_part("code", '-', 4)::int)
FROM "raci_projects"
WHERE "code" ~ '^PRJ-[A-Za-z0-9]+-[0-9]{4}-[0-9]+$'
GROUP BY "subsidiary_id", split_part("code", '-', 3);
