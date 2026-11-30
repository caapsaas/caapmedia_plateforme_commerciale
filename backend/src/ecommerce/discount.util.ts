import { DiscountType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

/**
 * Calcule le montant d'une remise (globale ou ligne) à partir d'une base brute.
 * - `PERCENT` : pourcentage (0-100) de la base,
 * - `AMOUNT`  : montant FCFA direct.
 * Le résultat est arrondi à 2 décimales et plafonné à la base (jamais négatif).
 */
export function computeDiscountAmount(
  base: Decimal,
  discount: number | undefined | null,
  discountType: DiscountType = DiscountType.AMOUNT,
): Decimal {
  if (!discount || discount <= 0 || base.lte(0)) return new Decimal(0);
  const raw =
    discountType === DiscountType.PERCENT
      ? base.mul(Math.min(discount, 100)).div(100)
      : new Decimal(discount);
  return Decimal.min(base, Decimal.max(0, raw)).toDecimalPlaces(2);
}

/**
 * Répartit un total au prorata des poids. La dernière part absorbe l'arrondi
 * pour que la somme des parts soit toujours exactement égale au total.
 */
export function allocateProportionally(
  total: Decimal,
  weights: Decimal[],
): Decimal[] {
  const weightSum = weights.reduce((sum, w) => sum.add(w), new Decimal(0));
  let remaining = total;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return remaining;
    const share = weightSum.isZero()
      ? new Decimal(0)
      : total.mul(weight).div(weightSum).toDecimalPlaces(2);
    remaining = remaining.sub(share);
    return share;
  });
}
