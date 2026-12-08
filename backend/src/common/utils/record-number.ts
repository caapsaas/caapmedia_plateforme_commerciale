import { Prisma, RecordSequenceKind } from '@prisma/client';

const SEQUENCE_LENGTH = 4;
const TIME_ZONE = 'Africa/Douala';
const PREFIXES: Record<RecordSequenceKind, string> = {
  SAV: 'SAV',
  PROJECT: 'PRJ',
  QUOTE: 'DEV',
};

/**
 * Réserve le prochain numéro de la filiale pour l'année. À appeler dans la
 * transaction de création : l'upsert verrouille le compteur, deux créations
 * simultanées ne peuvent donc pas obtenir le même numéro.
 */
export async function nextRecordNumber(
  tx: Pick<Prisma.TransactionClient, 'recordSequence'>,
  subsidiary: { id: string; code: string },
  kind: RecordSequenceKind,
  createdAt: Date,
): Promise<string> {
  const year = Number(
    new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: TIME_ZONE,
    }).format(createdAt),
  );
  const key = { subsidiaryId: subsidiary.id, kind, year };
  const { lastSequence } = await tx.recordSequence.upsert({
    where: { subsidiaryId_kind_year: key },
    create: { ...key, lastSequence: 1 },
    update: { lastSequence: { increment: 1 } },
  });
  const sequence = String(lastSequence).padStart(SEQUENCE_LENGTH, '0');
  return `${PREFIXES[kind]}-${subsidiary.code}-${year}-${sequence}`;
}
