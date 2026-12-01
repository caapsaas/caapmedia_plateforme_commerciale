import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  NotificationType,
  Prisma,
  StockMovementType,
  UserRole,
} from '@prisma/client';
import { endOfDateInput } from 'src/common/utils/date-period.util';
import { NotificationsService } from 'src/notifications/notifications.service';
import {
  CreateStockMovementDto,
  FindStockMovementsDto,
  InventoryAdjustmentDto,
  WithdrawForOrderDto,
} from './dto/stock-movement.dto';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { paginate } from 'src/common/pagination/pagination';

// Types qui AJOUTENT au stock — tout le reste retire. Source unique de vérité
// pour le sens d'un mouvement, jamais dupliquée/redéclarée ailleurs.
export const IN_MOVEMENT_TYPES = new Set<StockMovementType>([
  StockMovementType.PURCHASE_RECEIPT,
  StockMovementType.CUSTOMER_RETURN,
  StockMovementType.POSITIVE_ADJUSTMENT,
  StockMovementType.TRANSFER_IN,
]);

// Journal des mouvements de stock (Chantier 3) — toute variation de stock,
// entrée ou sortie, passe par ici. Une sortie de production n'est JAMAIS
// déduite automatiquement d'une commande : toujours saisie manuellement (voir
// withdrawForOrder), le lien à la commande n'étant là que pour la traçabilité.
@Injectable()
export class StockMovementsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  findAll(user: any, query: FindStockMovementsDto) {
    const isSuperAdmin = user.userRole === 'SUPER_ADMIN';
    const subsidiaryWhere = isSuperAdmin
      ? query.subsidiaryId
        ? { subsidiaryId: query.subsidiaryId }
        : {}
      : { subsidiaryId: user.subsidiaryId };

    return paginate(
      this.prisma.stockMovement,
      {
        where: {
          ...subsidiaryWhere,
          ...(query.itemId && { itemId: query.itemId }),
          ...(query.type && { type: query.type }),
          ...(query.startDate || query.endDate
            ? {
                createdAt: {
                  ...(query.startDate && { gte: new Date(query.startDate) }),
                  ...(query.endDate && { lte: endOfDateInput(query.endDate) }),
                },
              }
            : {}),
        },
        include: { item: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      },
      query,
    );
  }

  async createManual(dto: CreateStockMovementDto, user: any) {
    const item = await this.prisma.item.findUnique({
      where: { id: dto.itemId },
    });
    if (!item) {
      throw new NotFoundException(
        `Produit avec l'ID "${dto.itemId}" non trouvé`,
      );
    }

    const movement = await this.prisma.$transaction(async (tx) => {
      const delta = IN_MOVEMENT_TYPES.has(dto.type)
        ? dto.quantity
        : -dto.quantity;
      await tx.itemStock.upsert({
        where: {
          itemId_subsidiaryId: {
            itemId: dto.itemId,
            subsidiaryId: user.subsidiaryId,
          },
        },
        update: { stock: { increment: delta } },
        create: {
          id: generateId(ID_PREFIXES.ITEMSTOCK),
          itemId: dto.itemId,
          subsidiaryId: user.subsidiaryId,
          stock: Math.max(delta, 0),
        },
      });

      return tx.stockMovement.create({
        data: {
          id: generateId(ID_PREFIXES.STOCKMOVEMENT),
          itemId: dto.itemId,
          subsidiaryId: user.subsidiaryId,
          type: dto.type,
          quantity: dto.quantity,
          reason: dto.reason,
          createdById: user.id,
        },
      });
    });

    if (!IN_MOVEMENT_TYPES.has(dto.type)) {
      await this.notifyIfLowStock(user.subsidiaryId, [dto.itemId]);
    }
    return movement;
  }

  async adjustInventory(dto: InventoryAdjustmentDto, user: any) {
    const item = await this.prisma.item.findUnique({
      where: { id: dto.itemId },
    });
    if (!item) {
      throw new NotFoundException(
        `Produit avec l'ID "${dto.itemId}" non trouvé`,
      );
    }

    const isSuperAdmin = user.userRole === 'SUPER_ADMIN';
    const targetSubsidiaryId =
      isSuperAdmin && dto.subsidiaryId ? dto.subsidiaryId : user.subsidiaryId;

    const currentLevel = await this.prisma.itemStock.findUnique({
      where: {
        itemId_subsidiaryId: {
          itemId: dto.itemId,
          subsidiaryId: targetSubsidiaryId,
        },
      },
    });
    const currentStock = currentLevel ? Number(currentLevel.stock) : 0;
    const delta = dto.countedStock - currentStock;

    if (delta === 0) {
      return { adjusted: false, stock: currentStock };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.itemStock.upsert({
        where: {
          itemId_subsidiaryId: {
            itemId: dto.itemId,
            subsidiaryId: targetSubsidiaryId,
          },
        },
        update: { stock: dto.countedStock },
        create: {
          id: generateId(ID_PREFIXES.ITEMSTOCK),
          itemId: dto.itemId,
          subsidiaryId: targetSubsidiaryId,
          stock: dto.countedStock,
        },
      });

      const movement = await tx.stockMovement.create({
        data: {
          id: generateId(ID_PREFIXES.STOCKMOVEMENT),
          itemId: dto.itemId,
          subsidiaryId: targetSubsidiaryId,
          type:
            delta > 0
              ? StockMovementType.POSITIVE_ADJUSTMENT
              : StockMovementType.NEGATIVE_ADJUSTMENT,
          quantity: Math.abs(delta),
          reason: dto.reason,
          createdById: user.id,
        },
      });

      return { adjusted: true, stock: dto.countedStock, movement };
    });
    if (delta < 0) {
      await this.notifyIfLowStock(targetSubsidiaryId, [dto.itemId]);
    }
    return result;
  }

  async withdrawForOrder(dto: WithdrawForOrderDto, user: any) {
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
    });
    if (!order || order.subsidiaryId !== user.subsidiaryId) {
      throw new NotFoundException(
        `Commande avec l'ID "${dto.orderId}" non trouvée`,
      );
    }

    const itemIds = dto.items.map((i) => i.itemId);
    const items = await this.prisma.item.findMany({
      where: { id: { in: itemIds } },
    });
    if (items.length !== itemIds.length) {
      throw new BadRequestException(
        'Un ou plusieurs produits sont introuvables.',
      );
    }

    const movements = await this.prisma.$transaction(async (tx) => {
      const createdMovements: Prisma.StockMovementGetPayload<object>[] = [];
      for (const line of dto.items) {
        await tx.itemStock.upsert({
          where: {
            itemId_subsidiaryId: {
              itemId: line.itemId,
              subsidiaryId: user.subsidiaryId,
            },
          },
          update: { stock: { decrement: line.quantity } },
          create: {
            id: generateId(ID_PREFIXES.ITEMSTOCK),
            itemId: line.itemId,
            subsidiaryId: user.subsidiaryId,
            stock: -line.quantity,
          },
        });

        const movement = await tx.stockMovement.create({
          data: {
            id: generateId(ID_PREFIXES.STOCKMOVEMENT),
            itemId: line.itemId,
            subsidiaryId: user.subsidiaryId,
            type: StockMovementType.PRODUCTION_CONSUMPTION,
            quantity: line.quantity,
            orderId: dto.orderId,
            createdById: user.id,
          },
        });
        createdMovements.push(movement);
      }
      return createdMovements;
    });
    await this.notifyIfLowStock(user.subsidiaryId, itemIds);
    return movements;
  }

  private async notifyIfLowStock(subsidiaryId: string, itemIds: string[]) {
    if (!this.notifications || !this.prisma.itemStock?.findMany) return;
    try {
      const levels = await this.prisma.itemStock.findMany({
        where: {
          subsidiaryId,
          itemId: { in: itemIds },
          item: { stockManaged: true, minThreshold: { not: null } },
        },
        include: {
          item: { select: { id: true, name: true, minThreshold: true } },
        },
      });
      const roles: UserRole[] = [
        UserRole.ADMIN,
        UserRole.PRODUCTION_DIRECTOR,
        UserRole.PURCHASING_MANAGER,
      ];
      for (const level of levels) {
        const threshold = Number(level.item.minThreshold ?? 0);
        const stock = Number(level.stock ?? 0);
        if (stock <= threshold) {
          await Promise.all(
            roles.map((role) =>
              this.notifications!.notifyUsersByRole(subsidiaryId, role, {
                title: 'Alerte stock critique',
                message: `Le stock de "${level.item.name}" est passé à ${stock} (seuil minimum : ${threshold}).`,
                type: NotificationType.LOW_STOCK,
                data: {
                  event: 'stock.low',
                  itemId: level.itemId,
                  subsidiaryId,
                  stock,
                  minThreshold: threshold,
                },
              }),
            ),
          );
        }
      }
    } catch {
      // Ne jamais faire échouer un mouvement de stock sur erreur de notification.
    }
  }
}
