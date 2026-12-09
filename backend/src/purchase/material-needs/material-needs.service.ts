import { Injectable } from '@nestjs/common';
import { CostPostKind, OrderStatus, Prisma } from '@prisma/client';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { generateId } from 'src/common/utils/generate-id.util';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  allocate,
  applyConsumption,
  missingQty,
  needFromCostLine,
} from './material-needs';

type Tx = Prisma.TransactionClient;

// Une commande livrée, soldée ou annulée ne retient plus de matière.
const CLOSED_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.DELIVERED,
  OrderStatus.COMPLETED,
];
const OPEN_NEED_WHERE = {
  order: { status: { notIn: CLOSED_ORDER_STATUSES } },
} satisfies Prisma.OrderMaterialNeedWhereInput;

@Injectable()
export class MaterialNeedsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Crée les besoins depuis les lignes MATIÈRE des devis de la commande, puis réserve. */
  async planForOrder(tx: Tx, orderId: string): Promise<void> {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        subsidiaryId: true,
        orderItems: {
          select: {
            id: true,
            quote: {
              select: {
                costLines: {
                  where: {
                    kind: CostPostKind.MATERIAL,
                    materialItem: { stockManaged: true },
                  },
                  select: {
                    materialItemId: true,
                    quantity: true,
                    rate: true,
                    packagingUnit: { select: { conversionFactor: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const needs = order.orderItems.flatMap((item) =>
      (item.quote?.costLines ?? []).flatMap((line) =>
        line.materialItemId && line.quantity.gt(0)
          ? [
              {
                id: generateId(ID_PREFIXES.ORDERMATERIALNEED),
                orderId,
                orderItemId: item.id,
                subsidiaryId: order.subsidiaryId,
                ...needFromCostLine({
                  materialItemId: line.materialItemId,
                  quantity: line.quantity,
                  rate: line.rate,
                  conversionFactor:
                    line.packagingUnit?.conversionFactor ?? null,
                }),
              },
            ]
          : [],
      ),
    );
    if (!needs.length) return;
    await tx.orderMaterialNeed.createMany({ data: needs });
    await this.reserve(tx, order.subsidiaryId, [
      ...new Set(needs.map((n) => n.itemId)),
    ]);
  }

  /**
   * Réserve le disponible (stock − réservé) sur les besoins ouverts, du plus
   * ancien au plus récent. La ligne de stock est verrouillée pour que deux
   * transactions ne réservent pas la même quantité.
   */
  async reserve(tx: Tx, subsidiaryId: string, itemIds: string[]) {
    for (const itemId of [...itemIds].sort()) {
      const [level] = await tx.$queryRaw<{ stock: Prisma.Decimal }[]>`
        SELECT stock FROM item_stocks
        WHERE item_id = ${itemId} AND subsidiary_id = ${subsidiaryId}
        FOR UPDATE`;
      if (!level) continue;
      const needs = await tx.orderMaterialNeed.findMany({
        where: { ...OPEN_NEED_WHERE, subsidiaryId, itemId },
        orderBy: { createdAt: 'asc' },
      });
      const reserved = needs.reduce(
        (sum, need) => sum.add(need.reservedQty),
        new Prisma.Decimal(0),
      );
      const updates = allocate(
        needs,
        new Prisma.Decimal(level.stock).sub(reserved),
      );
      for (const { id, reservedQty } of updates) {
        await tx.orderMaterialNeed.update({
          where: { id },
          data: { reservedQty },
        });
      }
    }
  }

  /** Commande annulée : la matière retenue redevient disponible pour les autres. */
  async release(tx: Tx, orderId: string): Promise<void> {
    const needs = await tx.orderMaterialNeed.findMany({
      where: { orderId, reservedQty: { gt: 0 } },
      select: { itemId: true, subsidiaryId: true },
    });
    if (!needs.length) return;
    await tx.orderMaterialNeed.updateMany({
      where: { orderId },
      data: { reservedQty: 0 },
    });
    const [first] = needs;
    await this.reserve(tx, first.subsidiaryId, [
      ...new Set(needs.map((n) => n.itemId)),
    ]);
  }

  /** Sortie réelle pour la commande : quantité et coût consommés sur ses besoins. */
  async recordConsumption(
    tx: Tx,
    input: {
      orderId: string;
      itemId: string;
      quantity: Prisma.Decimal.Value;
      unitCost: Prisma.Decimal.Value;
    },
  ): Promise<void> {
    const needs = await tx.orderMaterialNeed.findMany({
      where: { orderId: input.orderId, itemId: input.itemId },
      orderBy: { createdAt: 'asc' },
    });
    const unitCost = new Prisma.Decimal(input.unitCost);
    for (const row of applyConsumption(
      needs,
      new Prisma.Decimal(input.quantity),
    )) {
      await tx.orderMaterialNeed.update({
        where: { id: row.id },
        data: {
          consumedQty: row.consumedQty,
          reservedQty: row.reservedQty,
          consumedCost: {
            increment: row.used.mul(unitCost).toDecimalPlaces(2),
          },
        },
      });
    }
  }

  /** Besoins d'une commande avec l'écart prévu / réel. */
  async forOrder(orderId: string, subsidiaryId: string) {
    const needs = await this.prisma.orderMaterialNeed.findMany({
      where: { orderId, subsidiaryId },
      include: { item: { select: { name: true, baseUnit: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return needs.map((need) => ({
      id: need.id,
      itemId: need.itemId,
      itemName: need.item.name,
      unit: need.item.baseUnit?.symbol ?? need.item.baseUnit?.name ?? null,
      plannedQty: need.plannedQty.toNumber(),
      reservedQty: need.reservedQty.toNumber(),
      consumedQty: need.consumedQty.toNumber(),
      missingQty: missingQty(need).toNumber(),
      plannedCost: need.plannedQty
        .mul(need.plannedUnitCost)
        .toDecimalPlaces(2)
        .toNumber(),
      consumedCost: need.consumedCost.toNumber(),
    }));
  }

  /** Manques des commandes ouvertes, regroupés par fournisseur principal. */
  async shortages(subsidiaryId: string) {
    const needs = await this.prisma.orderMaterialNeed.findMany({
      where: { ...OPEN_NEED_WHERE, subsidiaryId },
      include: {
        item: {
          select: {
            name: true,
            mainSupplierId: true,
            mainSupplier: { select: { supplierName: true } },
            stockLevels: {
              where: { subsidiaryId },
              select: { lastPurchasePrice: true, averageCost: true },
            },
          },
        },
      },
    });
    const byItem = new Map<string, ShortageLine>();
    for (const need of needs) {
      const missing = missingQty(need);
      if (missing.lte(0)) continue;
      const line = byItem.get(need.itemId) ?? toShortageLine(need);
      line.missingQty = line.missingQty.add(missing);
      line.orderIds.add(need.orderId);
      byItem.set(need.itemId, line);
    }
    return groupBySupplier([...byItem.values()]);
  }
}

interface ShortageLine {
  itemId: string;
  itemName: string;
  supplierId: string | null;
  supplierName: string | null;
  missingQty: Prisma.Decimal;
  purchasePrice: Prisma.Decimal;
  orderIds: Set<string>;
}

function toShortageLine(need: {
  itemId: string;
  plannedUnitCost: Prisma.Decimal;
  item: {
    name: string;
    mainSupplierId: string | null;
    mainSupplier: { supplierName: string } | null;
    stockLevels: {
      lastPurchasePrice: Prisma.Decimal;
      averageCost: Prisma.Decimal;
    }[];
  };
}): ShortageLine {
  const level = need.item.stockLevels[0];
  const price = [level?.lastPurchasePrice, level?.averageCost].find((p) =>
    p?.gt(0),
  );
  return {
    itemId: need.itemId,
    itemName: need.item.name,
    supplierId: need.item.mainSupplierId,
    supplierName: need.item.mainSupplier?.supplierName ?? null,
    missingQty: new Prisma.Decimal(0),
    purchasePrice: price ?? need.plannedUnitCost,
    orderIds: new Set(),
  };
}

function groupBySupplier(lines: ShortageLine[]) {
  const groups = new Map<string, ShortageLine[]>();
  for (const line of lines) {
    const key = line.supplierId ?? '';
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return [...groups.values()].map((group) => ({
    supplierId: group[0].supplierId,
    supplierName: group[0].supplierName,
    lines: group.map((line) => ({
      itemId: line.itemId,
      itemName: line.itemName,
      // Les bons d'achat sont en quantités entières d'unité de base.
      quantity: line.missingQty.ceil().toNumber(),
      purchasePrice: line.purchasePrice.toDecimalPlaces(2).toNumber(),
      orderCount: line.orderIds.size,
    })),
  }));
}
