import { CostPostKind, Prisma } from '@prisma/client';

/**
 * Moteur de prix des devis, sans accès base : le serveur recalcule tout ici à
 * chaque enregistrement (le front n'envoie que les saisies). Utilisé par les
 * devis et par les commandes directes (NewOrder), pour un seul calcul.
 */
const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const ZERO = D(0);
const ONE = D(1);
const HUNDRED = D(100);
const MONEY_DP = 2;
const UNIT_DP = 4;

export interface CostLineInput {
  kind: CostPostKind;
  quantity: Prisma.Decimal.Value;
  /** PER_PIECE : nombre de passages/faces par pièce ; 1 ailleurs. */
  multiplier?: Prisma.Decimal.Value;
  rate: Prisma.Decimal.Value;
  /** MACHINE : temps en heures (remplace quantity). */
  hours?: Prisma.Decimal.Value | null;
}

/** Montant d'une ligne de poste, arrondi au centime. */
export function costLineAmount(line: CostLineInput): Prisma.Decimal {
  const rate = D(line.rate);
  const quantity = D(line.quantity);
  const raw = {
    [CostPostKind.FLAT]: () => rate,
    [CostPostKind.PER_UNIT]: () => quantity.mul(rate),
    [CostPostKind.MATERIAL]: () => quantity.mul(rate),
    [CostPostKind.PER_PIECE]: () =>
      quantity.mul(D(line.multiplier ?? 1)).mul(rate),
    [CostPostKind.MACHINE]: () => D(line.hours ?? 0).mul(rate),
  }[line.kind]();
  return raw.toDecimalPlaces(MONEY_DP, Prisma.Decimal.ROUND_HALF_UP);
}

export interface MaterialNeedInput {
  pieces: Prisma.Decimal.Value;
  /** Nombre de poses (pièces par feuille). */
  piecesPerSheet: Prisma.Decimal.Value;
  /** Gâche en % (ex. 5 pour 5 %). */
  wastePercent?: Prisma.Decimal.Value | null;
  /** Feuilles par unité d'achat choisie (rame = 500, carton = 2500, feuille = 1). */
  conversionFactor?: Prisma.Decimal.Value | null;
}

/**
 * Aide matière : feuilles = ⌈pièces ÷ poses × (1 + gâche)⌉, puis quantité dans
 * l'unité d'achat = ⌈feuilles ÷ facteur⌉. Le commercial peut écraser le résultat.
 */
export function materialNeed(input: MaterialNeedInput) {
  const piecesPerSheet = D(input.piecesPerSheet);
  if (piecesPerSheet.lte(0)) {
    throw new RangeError('Le nombre de poses doit être positif.');
  }
  const waste = ONE.add(D(input.wastePercent ?? 0).div(HUNDRED));
  const sheets = D(input.pieces).div(piecesPerSheet).mul(waste).ceil();
  const factor = D(input.conversionFactor ?? 1);
  const quantity = factor.gt(0) ? sheets.div(factor).ceil() : sheets;
  return { sheets, quantity };
}

export interface QuoteTotalsInput {
  lineAmounts: Prisma.Decimal.Value[];
  quantity: number;
  marginPercent: Prisma.Decimal.Value;
  /** Taux de TVA en fraction (0.1925), 0 si la TVA ne s'applique pas. */
  vatRate: Prisma.Decimal.Value;
}

export interface QuoteTotals {
  totalCost: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  unitPriceHt: Prisma.Decimal;
  unitPriceTtc: Prisma.Decimal;
  totalHt: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  totalTtc: Prisma.Decimal;
  /** Marge réelle après arrondi du TTC au franc supérieur, en %. */
  realMarginPercent: Prisma.Decimal;
}

/**
 * Coût unitaire × (1 + marge) donne le HT visé ; le TTC unitaire est arrondi au
 * franc supérieur et devient la référence : HT et TVA en sont déduits, une
 * seule fois, ici.
 */
export function quoteTotals(input: QuoteTotalsInput): QuoteTotals {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new RangeError('La quantité doit être un entier positif.');
  }
  const quantity = D(input.quantity);
  const vatFactor = ONE.add(D(input.vatRate));
  const totalCost = input.lineAmounts
    .reduce<Prisma.Decimal>((sum, amount) => sum.add(D(amount)), ZERO)
    .toDecimalPlaces(MONEY_DP);
  const unitCost = totalCost.div(quantity);
  const targetHt = unitCost.mul(ONE.add(D(input.marginPercent).div(HUNDRED)));
  const unitPriceTtc = targetHt.mul(vatFactor).ceil();
  const unitPriceHt = unitPriceTtc.div(vatFactor);
  const totalTtc = unitPriceTtc.mul(quantity);
  const totalHt = totalTtc.div(vatFactor).toDecimalPlaces(MONEY_DP);
  const realMarginPercent = unitCost.isZero()
    ? ZERO
    : unitPriceHt.div(unitCost).sub(ONE).mul(HUNDRED).toDecimalPlaces(MONEY_DP);
  return {
    totalCost,
    unitCost: unitCost.toDecimalPlaces(UNIT_DP),
    unitPriceHt: unitPriceHt.toDecimalPlaces(UNIT_DP),
    unitPriceTtc,
    totalHt,
    taxAmount: totalTtc.sub(totalHt),
    totalTtc,
    realMarginPercent,
  };
}

export type MarginCheck = 'OK' | 'WARN' | 'BLOCK';

export interface MarginBounds {
  minMarginPercent: Prisma.Decimal.Value;
  maxMarginPercent: Prisma.Decimal.Value;
  enforceMarginBlock: boolean;
}

/** Marge hors fourchette CommercialParams : refus si blocage actif, sinon alerte. */
export function checkMargin(
  marginPercent: Prisma.Decimal.Value,
  bounds: MarginBounds | null,
): MarginCheck {
  if (!bounds) return 'OK';
  const margin = D(marginPercent);
  const outside =
    margin.lt(D(bounds.minMarginPercent)) ||
    margin.gt(D(bounds.maxMarginPercent));
  if (!outside) return 'OK';
  return bounds.enforceMarginBlock ? 'BLOCK' : 'WARN';
}
