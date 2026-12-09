import { Prisma } from '@prisma/client';

const ZERO = new Prisma.Decimal(0);
const UNIT_COST_DECIMALS = 4;

export interface MaterialCostLine {
  materialItemId: string;
  quantity: Prisma.Decimal;
  rate: Prisma.Decimal;
  /** Unités de base par unité d'achat choisie ; null = unité de base. */
  conversionFactor: Prisma.Decimal | null;
}

/** Besoin en unité de base : la ligne du devis est saisie en unité d'achat. */
export function needFromCostLine(line: MaterialCostLine) {
  const factor =
    line.conversionFactor && line.conversionFactor.gt(0)
      ? line.conversionFactor
      : new Prisma.Decimal(1);
  return {
    itemId: line.materialItemId,
    plannedQty: line.quantity.mul(factor),
    plannedUnitCost: line.rate.div(factor).toDecimalPlaces(UNIT_COST_DECIMALS),
  };
}

export interface NeedBalance {
  plannedQty: Prisma.Decimal;
  reservedQty: Prisma.Decimal;
  consumedQty: Prisma.Decimal;
}

/** Quantité encore à réserver ou à acheter. */
export function missingQty(need: NeedBalance): Prisma.Decimal {
  return Prisma.Decimal.max(
    ZERO,
    need.plannedQty.sub(need.consumedQty).sub(need.reservedQty),
  );
}

/** Répartit le disponible entre les besoins, dans l'ordre donné (le plus ancien d'abord). */
export function allocate<T extends NeedBalance & { id: string }>(
  needs: T[],
  available: Prisma.Decimal,
) {
  let left = Prisma.Decimal.max(ZERO, available);
  return needs.flatMap((need) => {
    const add = Prisma.Decimal.min(left, missingQty(need));
    left = left.sub(add);
    return add.gt(0)
      ? [{ id: need.id, reservedQty: need.reservedQty.add(add) }]
      : [];
  });
}

/** Impute une sortie réelle sur les besoins d'un article, dans l'ordre. */
export function applyConsumption<T extends NeedBalance & { id: string }>(
  needs: T[],
  quantity: Prisma.Decimal,
) {
  let left = quantity;
  return needs.flatMap((need, index) => {
    const isLast = index === needs.length - 1;
    const room = Prisma.Decimal.max(
      ZERO,
      need.plannedQty.sub(need.consumedQty),
    );
    // Le surplus (gâche réelle supérieure) va sur le dernier besoin.
    const used = isLast ? left : Prisma.Decimal.min(left, room);
    left = left.sub(used);
    if (used.lte(0)) return [];
    return [
      {
        id: need.id,
        consumedQty: need.consumedQty.add(used),
        reservedQty: Prisma.Decimal.max(ZERO, need.reservedQty.sub(used)),
        used,
      },
    ];
  });
}
