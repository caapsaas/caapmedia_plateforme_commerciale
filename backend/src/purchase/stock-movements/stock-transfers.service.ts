import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  NotificationType,
  Prisma,
  StockMovementType,
  StockTransferStatus,
  UserRole,
} from '@prisma/client';
import { SystemAuditService } from 'src/common/audit/system-audit.service';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { getActiveRole } from 'src/common/auth/role/role-identity';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { deriveSubsidiaryCode } from 'src/common/subsidiaries/subsidiaries/subsidiary-code';
import { generateId } from 'src/common/utils/generate-id.util';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import { NotificationsService } from 'src/notifications/notifications.service';
import {
  CreateStockTransferDto,
  FindStockTransfersDto,
} from './dto/stock-movement.dto';
import { applyValuedEntry, applyValuedExit } from './stock-valuation';

const TRANSFER_INCLUDE = {
  item: { select: { id: true, name: true, sku: true, baseUnit: true } },
  sourceSubsidiary: { select: { id: true, subsidiaryName: true } },
  destinationSubsidiary: { select: { id: true, subsidiaryName: true } },
  dispatchedBy: { select: { id: true, userName: true } },
  receivedBy: { select: { id: true, userName: true } },
  cancelledBy: { select: { id: true, userName: true } },
} satisfies Prisma.StockTransferInclude;

@Injectable()
export class StockTransfersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: SystemAuditService,
  ) {}

  async listDestinations(user: JwtUser) {
    const scope = resolveScopeContext(user);
    return this.prisma.subsidiary.findMany({
      where: scope.hasGlobalScope
        ? undefined
        : { id: { not: scope.subsidiaryId } },
      select: { id: true, subsidiaryName: true, code: true },
      orderBy: { subsidiaryName: 'asc' },
    });
  }

  async list(user: JwtUser, query: FindStockTransfersDto) {
    const scope = resolveScopeContext(user);
    const sid = query.subsidiaryId || scope.subsidiaryId;
    const allowed = scope.allowedSubsidiaryIds?.length
      ? scope.allowedSubsidiaryIds
      : [scope.subsidiaryId];

    let scopeWhere: Prisma.StockTransferWhereInput = {};
    if (scope.hasGlobalScope) {
      if (query.subsidiaryId) {
        scopeWhere = {
          OR: [
            { sourceSubsidiaryId: query.subsidiaryId },
            { destinationSubsidiaryId: query.subsidiaryId },
          ],
        };
      }
    } else {
      scopeWhere = {
        OR: [
          { sourceSubsidiaryId: { in: allowed } },
          { destinationSubsidiaryId: { in: allowed } },
        ],
      };
      if (query.subsidiaryId && allowed.includes(query.subsidiaryId)) {
        scopeWhere = {
          OR: [
            { sourceSubsidiaryId: sid },
            { destinationSubsidiaryId: sid },
          ],
        };
      }
    }

    const rows = await this.prisma.stockTransfer.findMany({
      where: {
        ...scopeWhere,
        ...(query.status && { status: query.status as StockTransferStatus }),
        ...(query.itemId && { itemId: query.itemId }),
      },
      include: TRANSFER_INCLUDE,
      orderBy: { dispatchedAt: 'desc' },
    });

    return rows.map((r) => ({
      ...r,
      quantity: Number(r.quantity),
      unitCost: Number(r.unitCost),
      totalCost: Number(r.totalCost),
    }));
  }

  async dispatch(dto: CreateStockTransferDto, user: JwtUser) {
    const scope = resolveScopeContext(user);
    const sourceSubsidiaryId = dto.sourceSubsidiaryId ?? scope.subsidiaryId;
    if (!scope.hasGlobalScope) {
      assertSubsidiaryAccess(sourceSubsidiaryId, scope);
    }
    if (sourceSubsidiaryId === dto.destinationSubsidiaryId) {
      throw new BadRequestException(
        'La filiale source et la filiale destinataire doivent être distinctes.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const [item, destSub] = await Promise.all([
        tx.item.findUnique({ where: { id: dto.itemId } }),
        tx.subsidiary.findUnique({
          where: { id: dto.destinationSubsidiaryId },
          select: { id: true, subsidiaryName: true },
        }),
      ]);
      if (!item) {
        throw new NotFoundException(`Article "${dto.itemId}" introuvable.`);
      }
      if (!destSub) {
        throw new NotFoundException('Filiale destinataire introuvable.');
      }

      const sourceStock = await tx.itemStock.findUnique({
        where: {
          itemId_subsidiaryId: {
            itemId: dto.itemId,
            subsidiaryId: sourceSubsidiaryId,
          },
        },
      });
      const currentQty = sourceStock ? Number(sourceStock.stock) : 0;
      if (currentQty < dto.quantity) {
        throw new BadRequestException(
          `Stock insuffisant (${currentQty} disponible, ${dto.quantity} demandé).`,
        );
      }

      const currentAvg = sourceStock ? Number(sourceStock.averageCost ?? 0) : 0;
      const exit = applyValuedExit(currentQty, currentAvg, dto.quantity);

      await tx.itemStock.update({
        where: {
          itemId_subsidiaryId: {
            itemId: dto.itemId,
            subsidiaryId: sourceSubsidiaryId,
          },
        },
        data: {
          stock: exit.newStock,
          totalValue: exit.newTotalValue,
        },
      });

      const outMovement = await tx.stockMovement.create({
        data: {
          id: generateId(ID_PREFIXES.STOCKMOVEMENT),
          itemId: dto.itemId,
          subsidiaryId: sourceSubsidiaryId,
          type: StockMovementType.TRANSFER_OUT,
          quantity: dto.quantity,
          unitCost: exit.movementUnitCost,
          totalCost: exit.movementTotalCost,
          stockAfter: exit.newStock,
          cmpAfter: exit.averageCost,
          reason:
            dto.reason?.trim() ||
            `Transfert vers ${destSub.subsidiaryName}`,
          createdById: user.id,
        },
      });

      const [sourceSub, seqCount] = await Promise.all([
        tx.subsidiary.findUnique({
          where: { id: sourceSubsidiaryId },
          select: { code: true, subsidiaryName: true },
        }),
        tx.stockTransfer.count({ where: { sourceSubsidiaryId } }),
      ]);
      const code =
        sourceSub?.code ||
        deriveSubsidiaryCode(sourceSub?.subsidiaryName || 'FIL', []);
      const year = new Date().getFullYear();
      const transferNumber = `TRF-${code}-${year}-${String(seqCount + 1).padStart(4, '0')}`;

      const transfer = await tx.stockTransfer.create({
        data: {
          id: generateId(ID_PREFIXES.STOCKTRANSFER),
          transferNumber,
          itemId: dto.itemId,
          sourceSubsidiaryId,
          destinationSubsidiaryId: dto.destinationSubsidiaryId,
          quantity: dto.quantity,
          unitCost: exit.movementUnitCost,
          totalCost: exit.movementTotalCost,
          status: StockTransferStatus.IN_TRANSIT,
          reason: dto.reason?.trim() || null,
          dispatchedById: user.id,
          outMovementId: outMovement.id,
        },
        include: TRANSFER_INCLUDE,
      });

      if (this.audit) {
        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId: sourceSubsidiaryId,
            action: 'STOCK_TRANSFER_DISPATCHED',
            entityType: 'StockTransfer',
            entityId: transfer.id,
            summary: `Transfert ${transferNumber} expédié (${dto.quantity} × ${item.name} → ${destSub.subsidiaryName})`,
          },
          tx,
        );
      }

      return { transfer, item, destSub };
    });

    if (this.notifications) {
      try {
        for (const role of [UserRole.ADMIN, UserRole.PURCHASING_MANAGER]) {
          await this.notifications.notifyUsersByRole(
            dto.destinationSubsidiaryId,
            role,
            {
              title: `Transfert en transit (${result.transfer.transferNumber})`,
              message: `${Number(result.transfer.quantity)} × ${result.item.name} expédié vers votre filiale.`,
              type: NotificationType.SYSTEM_ALERT,
              data: {
                event: 'stock.transfer.dispatched',
                transferId: result.transfer.id,
                subsidiaryId: dto.destinationSubsidiaryId,
              },
            },
          );
        }
      } catch {
        // Non-blocking notification
      }
    }

    return {
      ...result.transfer,
      quantity: Number(result.transfer.quantity),
      unitCost: Number(result.transfer.unitCost),
      totalCost: Number(result.transfer.totalCost),
    };
  }

  async receive(id: string, user: JwtUser) {
    const scope = resolveScopeContext(user);
    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.findUnique({
        where: { id },
        include: { item: { select: { name: true } } },
      });
      if (!transfer) {
        throw new NotFoundException(`Transfert "${id}" introuvable.`);
      }
      if (!scope.hasGlobalScope) {
        assertSubsidiaryAccess(transfer.destinationSubsidiaryId, scope);
      }
      if (transfer.status !== StockTransferStatus.IN_TRANSIT) {
        throw new ConflictException(
          `Ce transfert n'est plus en transit (statut : ${transfer.status}).`,
        );
      }

      const cas = await tx.stockTransfer.updateMany({
        where: { id, status: StockTransferStatus.IN_TRANSIT },
        data: {
          status: StockTransferStatus.RECEIVED,
          receivedById: user.id,
          receivedAt: new Date(),
        },
      });
      if (cas.count === 0) {
        throw new ConflictException('Ce transfert vient déjà d’être traité.');
      }

      const destStock = await tx.itemStock.findUnique({
        where: {
          itemId_subsidiaryId: {
            itemId: transfer.itemId,
            subsidiaryId: transfer.destinationSubsidiaryId,
          },
        },
      });
      const qty = Number(transfer.quantity);
      const unitCost = Number(transfer.unitCost);
      const entry = applyValuedEntry(
        destStock ? Number(destStock.stock) : 0,
        destStock ? Number(destStock.averageCost ?? 0) : 0,
        qty,
        unitCost,
      );

      await tx.itemStock.upsert({
        where: {
          itemId_subsidiaryId: {
            itemId: transfer.itemId,
            subsidiaryId: transfer.destinationSubsidiaryId,
          },
        },
        update: {
          stock: entry.newStock,
          averageCost: entry.newAverageCost,
          totalValue: entry.newTotalValue,
          ...(destStock && Number(destStock.lastPurchasePrice ?? 0) === 0
            ? { lastPurchasePrice: unitCost }
            : {}),
        },
        create: {
          id: generateId(ID_PREFIXES.ITEMSTOCK),
          itemId: transfer.itemId,
          subsidiaryId: transfer.destinationSubsidiaryId,
          stock: entry.newStock,
          averageCost: entry.newAverageCost,
          lastPurchasePrice: unitCost,
          totalValue: entry.newTotalValue,
        },
      });

      const inMovement = await tx.stockMovement.create({
        data: {
          id: generateId(ID_PREFIXES.STOCKMOVEMENT),
          itemId: transfer.itemId,
          subsidiaryId: transfer.destinationSubsidiaryId,
          type: StockMovementType.TRANSFER_IN,
          quantity: qty,
          unitCost: entry.movementUnitCost,
          totalCost: entry.movementTotalCost,
          stockAfter: entry.newStock,
          cmpAfter: entry.newAverageCost,
          reason: `Réception transfert ${transfer.transferNumber}`,
          createdById: user.id,
        },
      });

      const updated = await tx.stockTransfer.update({
        where: { id },
        data: { inMovementId: inMovement.id },
        include: TRANSFER_INCLUDE,
      });

      if (this.audit) {
        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId: transfer.destinationSubsidiaryId,
            action: 'STOCK_TRANSFER_RECEIVED',
            entityType: 'StockTransfer',
            entityId: id,
            summary: `Transfert ${transfer.transferNumber} réceptionné (${qty} × ${transfer.item.name})`,
          },
          tx,
        );
      }

      return {
        ...updated,
        quantity: Number(updated.quantity),
        unitCost: Number(updated.unitCost),
        totalCost: Number(updated.totalCost),
      };
    });
  }

  async cancel(id: string, reason: string | undefined, user: JwtUser) {
    const scope = resolveScopeContext(user);
    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.findUnique({
        where: { id },
        include: { item: { select: { name: true } } },
      });
      if (!transfer) {
        throw new NotFoundException(`Transfert "${id}" introuvable.`);
      }
      const allowed = scope.allowedSubsidiaryIds?.length
        ? scope.allowedSubsidiaryIds
        : [scope.subsidiaryId];
      if (!scope.hasGlobalScope && !allowed.includes(transfer.sourceSubsidiaryId)) {
        throw new ForbiddenException(
          'Seule la filiale expéditrice peut annuler un transfert en transit.',
        );
      }
      if (transfer.status !== StockTransferStatus.IN_TRANSIT) {
        throw new ConflictException(
          `Impossible d'annuler un transfert au statut ${transfer.status}.`,
        );
      }

      const cas = await tx.stockTransfer.updateMany({
        where: { id, status: StockTransferStatus.IN_TRANSIT },
        data: {
          status: StockTransferStatus.CANCELLED,
          cancelledById: user.id,
          cancelledAt: new Date(),
        },
      });
      if (cas.count === 0) {
        throw new ConflictException('Ce transfert a déjà été mis à jour.');
      }

      const sourceStock = await tx.itemStock.findUnique({
        where: {
          itemId_subsidiaryId: {
            itemId: transfer.itemId,
            subsidiaryId: transfer.sourceSubsidiaryId,
          },
        },
      });
      const qty = Number(transfer.quantity);
      const unitCost = Number(transfer.unitCost);
      const entry = applyValuedEntry(
        sourceStock ? Number(sourceStock.stock) : 0,
        sourceStock ? Number(sourceStock.averageCost ?? 0) : 0,
        qty,
        unitCost,
      );

      await tx.itemStock.upsert({
        where: {
          itemId_subsidiaryId: {
            itemId: transfer.itemId,
            subsidiaryId: transfer.sourceSubsidiaryId,
          },
        },
        update: {
          stock: entry.newStock,
          averageCost: entry.newAverageCost,
          totalValue: entry.newTotalValue,
        },
        create: {
          id: generateId(ID_PREFIXES.ITEMSTOCK),
          itemId: transfer.itemId,
          subsidiaryId: transfer.sourceSubsidiaryId,
          stock: entry.newStock,
          averageCost: entry.newAverageCost,
          totalValue: entry.newTotalValue,
        },
      });

      await tx.stockMovement.create({
        data: {
          id: generateId(ID_PREFIXES.STOCKMOVEMENT),
          itemId: transfer.itemId,
          subsidiaryId: transfer.sourceSubsidiaryId,
          type: StockMovementType.POSITIVE_ADJUSTMENT,
          quantity: qty,
          unitCost: entry.movementUnitCost,
          totalCost: entry.movementTotalCost,
          stockAfter: entry.newStock,
          cmpAfter: entry.newAverageCost,
          reason: `Annulation transfert ${transfer.transferNumber}${reason ? ` : ${reason}` : ''}`,
          createdById: user.id,
        },
      });

      const updated = await tx.stockTransfer.findUniqueOrThrow({
        where: { id },
        include: TRANSFER_INCLUDE,
      });

      if (this.audit) {
        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId: transfer.sourceSubsidiaryId,
            action: 'STOCK_TRANSFER_CANCELLED',
            entityType: 'StockTransfer',
            entityId: id,
            summary: `Transfert ${transfer.transferNumber} annulé (${qty} × ${transfer.item.name} restitués)`,
          },
          tx,
        );
      }

      return {
        ...updated,
        quantity: Number(updated.quantity),
        unitCost: Number(updated.unitCost),
        totalCost: Number(updated.totalCost),
      };
    });
  }
}
