import { createHash } from 'crypto';

// Taille de JournalEntry.entryNumber (VarChar(80)) : la référence sert de clé d'idempotence.
export const MAX_ENTRY_REFERENCE_LENGTH = 80;
const HASHED_SOURCE_LENGTH = 32;

/**
 * Référence déterministe d'une écriture automatique. Une source trop longue
 * (identifiants composés) est remplacée par son empreinte : la même source
 * donne toujours la même référence, l'identifiant complet reste dans sourceId.
 */
export function automaticEntryReference(
  sourceType: string,
  sourceId: string,
): string {
  const reference = `${sourceType}-${sourceId}`;
  if (reference.length <= MAX_ENTRY_REFERENCE_LENGTH) return reference;
  const digest = createHash('sha256')
    .update(sourceId)
    .digest('hex')
    .slice(0, HASHED_SOURCE_LENGTH);
  return `${sourceType}-${digest}`;
}
