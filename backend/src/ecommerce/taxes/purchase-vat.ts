const CENT = 100;
const round = (value: number) => Math.round(value * CENT) / CENT;

export interface VatBreakdown {
  subtotal: number;
  taxAmount: number;
  total: number;
}

/** Prix d'achat saisis hors taxe (bon de commande) : la TVA s'ajoute. */
export function vatOnTop(subtotal: number, rate: number): VatBreakdown {
  const taxAmount = round(subtotal * rate);
  return {
    subtotal: round(subtotal),
    taxAmount,
    total: round(subtotal + taxAmount),
  };
}

/** Montant TTC d'une pièce (dépense) : on en extrait la TVA. */
export function vatFromInclusive(total: number, rate: number): VatBreakdown {
  const subtotal = round(total / (1 + rate));
  return { subtotal, taxAmount: round(total - subtotal), total: round(total) };
}
