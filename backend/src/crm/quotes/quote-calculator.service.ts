import { BadRequestException, Injectable } from '@nestjs/common';
import { CostPostKind, ItemType, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { resolveVat } from '../../ecommerce/taxes/tax-settings';
import { QuoteCostLineDto } from './dto/quote.dto';
import {
  MarginCheck,
  QuoteTotals,
  checkMargin,
  costLineAmount,
  materialNeed,
  quoteTotals,
} from './quote-pricing';

const PERCENT = 100;

export interface QuoteCalculationInput {
  quantity: number;
  marginPercent: number;
  applyTax?: boolean;
  costLines: QuoteCostLineDto[];
}

/** Ligne prête à enregistrer (hors id et quoteId). */
export interface CalculatedCostLine {
  costPostId: string | null;
  label: string;
  kind: CostPostKind;
  order: number;
  unitLabel: string | null;
  materialItemId: string | null;
  packagingUnitId: string | null;
  piecesPerSheet: number | null;
  wastePercent: number | null;
  equipmentId: string | null;
  hours: number | null;
  quantity: Prisma.Decimal;
  multiplier: Prisma.Decimal;
  rate: Prisma.Decimal;
  amount: Prisma.Decimal;
  /** Feuilles calculées par l'aide matière, pour l'affichage. */
  sheets: Prisma.Decimal | null;
}

export interface QuoteCalculation {
  lines: CalculatedCostLine[];
  totals: QuoteTotals;
  applyTax: boolean;
  /** Taux de TVA en % (19.25). */
  taxRate: Prisma.Decimal;
  marginCheck: MarginCheck;
}

interface References {
  packagingFactors: Map<string, { itemId: string; factor: Prisma.Decimal }>;
}

/**
 * Calcul complet d'un devis à partir des seules saisies : contrôle des
 * références (filiale, types), quantités matière, montants, TVA et marge.
 */
@Injectable()
export class QuoteCalculatorService {
  constructor(private readonly prisma: PrismaService) {}

  async calculate(
    input: QuoteCalculationInput,
    subsidiaryId: string,
  ): Promise<QuoteCalculation> {
    const refs = await this.loadReferences(input.costLines, subsidiaryId);
    const lines = input.costLines.map((line, order) =>
      buildLine(line, order, input.quantity, refs),
    );
    const [vat, bounds] = await Promise.all([
      resolveVat(this.prisma, subsidiaryId, input.applyTax),
      this.prisma.commercialParams.findFirst(),
    ]);
    return {
      lines,
      totals: quoteTotals({
        lineAmounts: lines.map((line) => line.amount),
        quantity: input.quantity,
        marginPercent: input.marginPercent,
        vatRate: vat.rate,
      }),
      applyTax: vat.applyTax,
      taxRate: vat.rate.mul(PERCENT),
      marginCheck: checkMargin(input.marginPercent, bounds),
    };
  }

  /** Vérifie en lot toutes les références des lignes (pas de requête par ligne). */
  private async loadReferences(
    lines: QuoteCostLineDto[],
    subsidiaryId: string,
  ): Promise<References> {
    const ids = (pick: (line: QuoteCostLineDto) => string | undefined) => [
      ...new Set(lines.map(pick).filter((id): id is string => !!id)),
    ];
    const postIds = ids((l) => l.costPostId);
    const itemIds = ids((l) => l.materialItemId);
    const unitIds = ids((l) => l.packagingUnitId);
    const equipmentIds = ids((l) => l.equipmentId);
    const [posts, items, units, machines] = await Promise.all([
      this.prisma.costPost.count({ where: { id: { in: postIds } } }),
      this.prisma.item.count({
        where: { id: { in: itemIds }, type: ItemType.STOCK_PRODUCT },
      }),
      this.prisma.itemPackagingUnit.findMany({
        where: { id: { in: unitIds } },
      }),
      this.prisma.equipment.count({
        where: { id: { in: equipmentIds }, subsidiaryId },
      }),
    ]);
    assertAll(posts, postIds, 'Poste de coût introuvable.');
    assertAll(items, itemIds, 'La matière doit être un article stocké.');
    assertAll(units.length, unitIds, 'Conditionnement introuvable.');
    assertAll(machines, equipmentIds, 'Machine introuvable dans la filiale.');
    return {
      packagingFactors: new Map(
        units.map((u) => [
          u.id,
          { itemId: u.itemId, factor: u.conversionFactor },
        ]),
      ),
    };
  }
}

function assertAll(found: number, ids: string[], message: string) {
  if (found !== ids.length) throw new BadRequestException(message);
}

function buildLine(
  line: QuoteCostLineDto,
  order: number,
  quoteQuantity: number,
  refs: References,
): CalculatedCostLine {
  const isMaterial = line.kind === CostPostKind.MATERIAL;
  const isMachine = line.kind === CostPostKind.MACHINE;
  if (isMachine && (!line.equipmentId || line.hours === undefined)) {
    throw new BadRequestException(
      `Ligne « ${line.label} » : machine et temps obligatoires.`,
    );
  }
  const packaging = isMaterial ? materialPackaging(line, refs) : null;
  // Poses renseignées : quantité calculée. Sans poses : quantité saisie à la main.
  const need =
    isMaterial && line.piecesPerSheet
      ? materialNeed({
          pieces: quoteQuantity,
          piecesPerSheet: line.piecesPerSheet,
          wastePercent: line.wastePercent,
          conversionFactor: packaging?.factor,
        })
      : null;
  const quantity = new Prisma.Decimal(
    need?.quantity ??
      (isMachine
        ? (line.hours ?? 0)
        : (line.quantity ?? defaultQuantity(line.kind, quoteQuantity))),
  );
  const multiplier = new Prisma.Decimal(
    line.kind === CostPostKind.PER_PIECE ? (line.multiplier ?? 1) : 1,
  );
  const rate = new Prisma.Decimal(line.rate);
  return {
    costPostId: line.costPostId ?? null,
    label: line.label.trim(),
    kind: line.kind,
    order,
    unitLabel: line.unitLabel?.trim() || null,
    materialItemId: isMaterial ? (line.materialItemId ?? null) : null,
    packagingUnitId: packaging ? (line.packagingUnitId ?? null) : null,
    piecesPerSheet: isMaterial ? (line.piecesPerSheet ?? null) : null,
    wastePercent: isMaterial ? (line.wastePercent ?? null) : null,
    equipmentId: isMachine ? (line.equipmentId ?? null) : null,
    hours: isMachine ? (line.hours ?? null) : null,
    quantity,
    multiplier,
    rate,
    amount: costLineAmount({
      kind: line.kind,
      quantity,
      multiplier,
      rate,
      hours: line.hours,
    }),
    sheets: need?.sheets ?? null,
  };
}

/** Le conditionnement choisi doit appartenir à la matière de la ligne. */
function materialPackaging(line: QuoteCostLineDto, refs: References) {
  if (!line.packagingUnitId) return null;
  const packaging = refs.packagingFactors.get(line.packagingUnitId);
  if (!packaging || packaging.itemId !== line.materialItemId) {
    throw new BadRequestException(
      `Ligne « ${line.label} » : conditionnement sans rapport avec la matière.`,
    );
  }
  return packaging;
}

function defaultQuantity(kind: CostPostKind, quoteQuantity: number): number {
  if (kind === CostPostKind.PER_PIECE) return quoteQuantity;
  if (kind === CostPostKind.FLAT) return 1;
  return 0;
}
