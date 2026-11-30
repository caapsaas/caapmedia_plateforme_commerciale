import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  BatStatus,
  CommercialParams,
  MarginApprovalStatus,
  Order,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { addHours } from 'date-fns';

const PERCENT = 100;
// Limite de la colonne margin_percent : Decimal(5,2).
const MAX_STORED_MARGIN = new Decimal('999.99');

export type CommercialRules = Pick<
  CommercialParams,
  | 'minMarginPercent'
  | 'maxMarginPercent'
  | 'enforceMarginBlock'
  | 'depositEnabled'
  | 'defaultDepositPercent'
  | 'productionSlaHours'
>;

export interface ProductionStepInput {
  equipmentId: string;
  stepOrder: number;
  estimatedTimeHours: number;
  hourlyRateSnapshot: number;
  calculatedCost: number;
}

export interface ControlledLine {
  /** Net de la ligne après sa remise, assemblage inclus. */
  total: Decimal;
  assemblyPrice?: Decimal | null;
  /** Absent lorsque la ligne n'a pas de coût de production connu. */
  productionCost?: Decimal | null;
}

/** Les étapes font foi : le total du résumé n'est utilisé qu'en leur absence. */
export function resolveProductionCost(
  steps?: Pick<ProductionStepInput, 'calculatedCost'>[] | null,
  summary?: { totalProductionCost: number } | null,
): Decimal | null {
  if (steps?.length) {
    return steps.reduce(
      (sum, step) => sum.add(step.calculatedCost),
      new Decimal(0),
    );
  }
  return summary ? new Decimal(summary.totalProductionCost) : null;
}

/** Marge sur coût d'une ligne, hors assemblage et après remise globale. */
export function computeLineMargin(
  line: ControlledLine,
  netRatio: Decimal,
): Decimal | null {
  if (!line.productionCost || line.productionCost.lte(0)) return null;
  return line.total
    .sub(line.assemblyPrice ?? 0)
    .mul(netRatio)
    .sub(line.productionCost)
    .div(line.productionCost)
    .mul(PERCENT)
    .toDecimalPlaces(2);
}

export function toStoredMargin(margin: Decimal): Decimal {
  return Decimal.min(
    MAX_STORED_MARGIN,
    Decimal.max(MAX_STORED_MARGIN.neg(), margin),
  );
}

/** Part nette HT de chaque franc de ligne (remise globale et TVA incluse). */
export function computeNetRatio(
  subtotal: Decimal,
  lines: ControlledLine[],
): Decimal {
  const linesSum = lines.reduce(
    (sum, line) => sum.add(line.total),
    new Decimal(0),
  );
  return linesSum.isZero() ? new Decimal(0) : subtotal.div(linesSum);
}

/**
 * Champs de contrôle figés à la création d'une commande. La marge est jugée
 * ligne par ligne : une ligne rentable ne compense pas une ligne à perte.
 */
export function buildOrderControls(
  rules: CommercialRules | null,
  order: {
    subtotal: Decimal;
    totalAmount: Decimal;
    lines: ControlledLine[];
    isFullyPaid?: boolean;
  },
  now = new Date(),
) {
  const netRatio = computeNetRatio(order.subtotal, order.lines);
  const margins = order.lines
    .map((line) => computeLineMargin(line, netRatio))
    .filter((margin): margin is Decimal => margin !== null);
  const belowMinimum =
    !!rules?.enforceMarginBlock &&
    margins.some((margin) => margin.lt(rules.minMarginPercent));

  return {
    requiredDepositAmount:
      rules?.depositEnabled && !order.isFullyPaid
        ? order.totalAmount
            .mul(rules.defaultDepositPercent)
            .div(PERCENT)
            .toDecimalPlaces(2)
        : new Decimal(0),
    marginStatus: belowMinimum
      ? MarginApprovalStatus.PENDING_APPROVAL
      : MarginApprovalStatus.OK,
    marginAlertOverMax:
      !!rules && margins.some((margin) => margin.gt(rules.maxMarginPercent)),
    batStatus: BatStatus.PENDING_UPLOAD,
    promisedDeliveryDate: rules
      ? addHours(now, rules.productionSlaHours)
      : null,
  };
}

export function assertReadyForProduction(
  order: Pick<
    Order,
    'marginStatus' | 'depositWaived' | 'amountPaid' | 'requiredDepositAmount'
  >,
): void {
  if (
    order.marginStatus === MarginApprovalStatus.PENDING_APPROVAL ||
    order.marginStatus === MarginApprovalStatus.REJECTED
  ) {
    throw new ConflictException(
      'Marge sous le seuil autorisé : une approbation est requise avant la production.',
    );
  }
  if (
    !order.depositWaived &&
    order.amountPaid.lessThan(order.requiredDepositAmount)
  ) {
    throw new ConflictException(
      `Acompte insuffisant : ${order.requiredDepositAmount.toString()} FCFA requis, ${order.amountPaid.toString()} FCFA versés.`,
    );
  }
}

/** `NONE` = commande antérieure au contrôle BAT, jamais bloquée. */
export function assertBatValidated(order: Pick<Order, 'batStatus'>): void {
  if (
    order.batStatus !== BatStatus.NONE &&
    order.batStatus !== BatStatus.VALIDATED
  ) {
    throw new ConflictException(
      'Le BAT doit être validé par le client avant le passage en impression.',
    );
  }
}

/** Valide les étapes JSON d'une proforma avant de les figer sur la commande. */
export function parseProductionSteps(json: unknown): ProductionStepInput[] {
  if (json === null || json === undefined) return [];
  if (!Array.isArray(json)) throw invalidSteps();
  return json.map((raw: unknown) => {
    if (typeof raw !== 'object' || raw === null) throw invalidSteps();
    const step = raw as Record<string, unknown>;
    if (typeof step.equipmentId !== 'string' || !step.equipmentId) {
      throw invalidSteps();
    }
    return {
      equipmentId: step.equipmentId,
      stepOrder: Math.trunc(readNonNegative(step.stepOrder)),
      estimatedTimeHours: readNonNegative(step.estimatedTimeHours),
      hourlyRateSnapshot: readNonNegative(step.hourlyRateSnapshot),
      calculatedCost: readNonNegative(step.calculatedCost),
    };
  });
}

function readNonNegative(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw invalidSteps();
  }
  return value;
}

function invalidSteps() {
  return new BadRequestException(
    'Les étapes de production de la proforma sont invalides.',
  );
}
