import { Injectable } from '@nestjs/common';
import { CostPostKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { QuoteCostLineDto } from './dto/quote.dto';
import {
  QuoteCalculation,
  QuoteCalculatorService,
} from './quote-calculator.service';
import { QuotesService } from './quotes.service';

const PERCENT = 100;
// Bornes de la colonne Decimal(5, 2) du résumé de production.
const SUMMARY_MARGIN_LIMIT = 999.99;

export interface CostableOrderLine {
  productId: string;
  quantity: number;
  specValues?: Record<string, unknown>;
  costLines?: QuoteCostLineDto[];
  marginPercent?: number;
}

export interface CostedProductionStep {
  equipmentId: string;
  equipmentNameSnapshot: string;
  stepOrder: number;
  estimatedTimeHours: number;
  hourlyRateSnapshot: number;
  calculatedCost: number;
}

export interface CostedOrderLine {
  source: CostableOrderLine;
  calc: QuoteCalculation;
  steps: CostedProductionStep[];
  totalCost: Prisma.Decimal;
}

export interface OrderQuoteContext {
  subsidiaryId: string;
  userId: string;
  clientName: string;
  contactId?: string | null;
  opportunityId?: string | null;
}

/**
 * Commande directe sur le moteur des devis : calcule les postes de chaque
 * ligne, en dérive étapes machine et résumé de production, puis fige un devis
 * converti par ligne. Les étapes/résumés envoyés par le client sont ignorés.
 */
@Injectable()
export class OrderLineCostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: QuoteCalculatorService,
    private readonly quotes: QuotesService,
  ) {}

  /** Une entrée par ligne, `null` quand la ligne n'a pas de postes. */
  async cost(
    lines: CostableOrderLine[],
    subsidiaryId: string,
    applyTax: boolean,
  ): Promise<(CostedOrderLine | null)[]> {
    const calcs = await Promise.all(
      lines.map((line) =>
        line.costLines?.length
          ? this.calculator.calculate(
              {
                quantity: line.quantity,
                marginPercent: line.marginPercent ?? 0,
                applyTax,
                costLines: line.costLines,
              },
              subsidiaryId,
            )
          : null,
      ),
    );
    const names = await this.equipmentNames(calcs);
    return calcs.map((calc, index) =>
      calc
        ? {
            source: lines[index],
            calc,
            steps: machineSteps(calc, names),
            totalCost: calc.totals.totalCost,
          }
        : null,
    );
  }

  /** Crée le devis converti de la ligne ; renvoie son id pour `OrderItem.quoteId`. */
  async persist(
    tx: Prisma.TransactionClient,
    line: CostedOrderLine,
    context: OrderQuoteContext,
  ): Promise<string> {
    const { source, calc } = line;
    const quote = await this.quotes.createConverted(
      tx,
      {
        subsidiaryId: context.subsidiaryId,
        userId: context.userId,
        dto: {
          clientName: context.clientName,
          contactId: context.contactId ?? undefined,
          opportunityId: context.opportunityId ?? undefined,
          serviceItemId: source.productId,
          specValues: source.specValues,
          quantity: source.quantity,
          marginPercent: source.marginPercent ?? 0,
          applyTax: calc.applyTax,
          costLines: source.costLines ?? [],
        },
      },
      calc,
    );
    return quote.id;
  }

  private async equipmentNames(calcs: (QuoteCalculation | null)[]) {
    const ids = [
      ...new Set(
        calcs.flatMap((calc) =>
          (calc?.lines ?? []).flatMap((line) =>
            line.equipmentId ? [line.equipmentId] : [],
          ),
        ),
      ),
    ];
    if (!ids.length) return new Map<string, string>();
    const equipments = await this.prisma.equipment.findMany({
      where: { id: { in: ids } },
      select: { id: true, equipmentName: true },
    });
    return new Map(equipments.map((e) => [e.id, e.equipmentName]));
  }
}

function machineSteps(
  calc: QuoteCalculation,
  names: Map<string, string>,
): CostedProductionStep[] {
  return calc.lines
    .flatMap((line) =>
      line.kind === CostPostKind.MACHINE && line.equipmentId
        ? [
            {
              equipmentId: line.equipmentId,
              equipmentNameSnapshot: names.get(line.equipmentId) ?? line.label,
              stepOrder: 0,
              estimatedTimeHours: line.hours ?? 0,
              hourlyRateSnapshot: line.rate.toNumber(),
              calculatedCost: line.amount.toNumber(),
            },
          ]
        : [],
    )
    .map((step, index) => ({ ...step, stepOrder: index + 1 }));
}

/**
 * Résumé de production d'une ligne costée : coût complet du devis, marge
 * réelle sur le prix négocié (hors assemblage), prix final de la ligne.
 */
export function costedSummary(
  line: CostedOrderLine,
  lineTotal: Prisma.Decimal,
  assemblyPrice: Prisma.Decimal | null,
) {
  const net = lineTotal.sub(assemblyPrice ?? 0);
  const margin = line.totalCost.gt(0)
    ? net.sub(line.totalCost).div(line.totalCost).mul(PERCENT).toNumber()
    : 0;
  return {
    totalProductionCost: line.totalCost.toNumber(),
    marginPercent: Math.max(
      -SUMMARY_MARGIN_LIMIT,
      Math.min(SUMMARY_MARGIN_LIMIT, Math.round(margin * PERCENT) / PERCENT),
    ),
    finalPrice: lineTotal.toNumber(),
  };
}
