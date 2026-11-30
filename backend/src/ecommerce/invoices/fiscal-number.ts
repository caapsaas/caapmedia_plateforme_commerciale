import { FiscalDocType, Prisma } from '@prisma/client';

const SEQUENCE_LENGTH = 6;
const PREFIXES: Record<FiscalDocType, string> = {
  INVOICE: 'FAC',
  CREDIT_NOTE: 'AVO',
  RECEIPT: 'RC',
  DELIVERY_NOTE: 'BL',
};

/**
 * Réserve le prochain numéro fiscal. À appeler dans la transaction qui crée le
 * document : en cas d'échec, le numéro est rendu et la série reste continue.
 */
export async function nextFiscalNumber(
  tx: Pick<Prisma.TransactionClient, 'fiscalDocumentSequence'>,
  subsidiary: { id: string; code: string },
  docType: FiscalDocType,
  issuedAt: Date,
): Promise<string> {
  const year = Number(
    new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: 'Africa/Douala',
    }).format(issuedAt),
  );
  const key = { subsidiaryId: subsidiary.id, docType, year };
  const { lastSequence } = await tx.fiscalDocumentSequence.upsert({
    where: { subsidiaryId_docType_year: key },
    create: { ...key, lastSequence: 1 },
    update: { lastSequence: { increment: 1 } },
  });
  const sequence = String(lastSequence).padStart(SEQUENCE_LENGTH, '0');
  return `${PREFIXES[docType]}-${subsidiary.code}-${year}-${sequence}`;
}
