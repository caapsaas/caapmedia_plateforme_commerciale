export const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const round4 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 10000) / 10000;

export interface ValuedEntryResult {
  newStock: number;
  newAverageCost: number;
  newTotalValue: number;
  movementUnitCost: number;
  movementTotalCost: number;
}

export interface ValuedExitResult {
  newStock: number;
  averageCost: number;
  newTotalValue: number;
  movementUnitCost: number;
  movementTotalCost: number;
}

/**
 * Calcule le nouveau CUMP (Coût Unitaire Moyen Pondéré) après une entrée
 * valorisée (réception achat, réception de transfert inter-filiales, retour).
 */
export function applyValuedEntry(
  currentStock: number,
  currentAverageCost: number,
  entryQty: number,
  entryUnitCost: number,
): ValuedEntryResult {
  const safeEntryQty = Math.max(0, entryQty);
  const safeEntryCost = Math.max(0, entryUnitCost);
  const safeOldStock = Math.max(0, currentStock);
  const safeOldAvg = Math.max(0, currentAverageCost);

  const newStock = currentStock + safeEntryQty;
  const totalBaseQty = safeOldStock + safeEntryQty;
  const totalValueBefore = safeOldStock * safeOldAvg;
  const entryValue = safeEntryQty * safeEntryCost;

  const newAverageCost =
    totalBaseQty > 0
      ? round4((totalValueBefore + entryValue) / totalBaseQty)
      : round4(safeEntryCost);

  const newTotalValue = round2(Math.max(0, newStock) * newAverageCost);

  return {
    newStock,
    newAverageCost,
    newTotalValue,
    movementUnitCost: round4(safeEntryCost),
    movementTotalCost: round2(entryValue),
  };
}

/**
 * Valorise une sortie ou consommation au CUMP courant sans modifier le CUMP.
 */
export function applyValuedExit(
  currentStock: number,
  currentAverageCost: number,
  exitQty: number,
): ValuedExitResult {
  const safeExitQty = Math.max(0, exitQty);
  const safeAvg = round4(Math.max(0, currentAverageCost));
  const newStock = currentStock - safeExitQty;
  const newTotalValue = round2(Math.max(0, newStock) * safeAvg);

  return {
    newStock,
    averageCost: safeAvg,
    newTotalValue,
    movementUnitCost: safeAvg,
    movementTotalCost: round2(safeExitQty * safeAvg),
  };
}
