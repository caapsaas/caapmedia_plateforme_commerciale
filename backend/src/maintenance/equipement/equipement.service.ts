import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  CreateEquipmentDto,
  UpdateEquipmentDto,
  SearchEquipmentDto,
} from './dto/create-equipement.dto';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';
import {
  EquipmentStatus,
  NotificationType,
  OrderStatus,
  Prisma,
  ProductionPauseReason,
  UserRole,
} from '@prisma/client';
import { getActiveRole } from 'src/common/auth/role/role-identity';
import { SystemAuditService } from 'src/common/audit/system-audit.service';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { generateId } from 'src/common/utils/generate-id.util';
import { NotificationsService } from 'src/notifications/notifications.service';

@Injectable()
export class EquipementService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: SystemAuditService,
  ) {}

  includeAll = {
    maintenanceRecords: { orderBy: { maintenanceDate: 'desc' as const } },
    subsidiary: true,
    costConfig: true,
  };

  async create(createEquipementDto: CreateEquipmentDto, user: JwtUser) {
    const ctx = resolveScopeContext(user);
    const subsidiaryId =
      ctx.hasGlobalScope && createEquipementDto.subsidiaryId
        ? createEquipementDto.subsidiaryId
        : ctx.subsidiaryId;

    const rest = createEquipementDto;
    const equipment = await this.prisma.equipment.create({
      data: {
        equipmentName: rest.equipmentName,
        status: rest.status,
        acquisitionValue: rest.acquisitionValue,
        lastMaintenanceDate: new Date(rest.lastMaintenanceDate),
        nextMaintenanceDate: new Date(rest.nextMaintenanceDate),
        acquisitionDate: new Date(rest.acquisitionDate),
        subsidiaryId,
      },
      include: this.includeAll,
    });
    return equipment;
  }

  async findAll(user: JwtUser, querySubsidiaryId?: string) {
    const where = withSubsidiaryScope(
      {},
      resolveScopeContext(user),
      querySubsidiaryId,
    );

    const equipments = await this.prisma.equipment.findMany({
      where,
      include: this.includeAll,
      orderBy: [
        { subsidiary: { subsidiaryName: 'asc' } },
        { equipmentName: 'asc' },
      ],
      take: 1000,
    });
    return equipments;
  }

  async findOne(id: string, user: JwtUser) {
    const equipment = await this.prisma.equipment.findUnique({
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      include: this.includeAll,
    });
    if (!equipment) {
      throw new NotFoundException(`Equipment with ID "${id}" not found`);
    }
    return equipment;
  }

  async update(
    id: string,
    updateEquipementDto: UpdateEquipmentDto,
    user: JwtUser,
  ) {
    const existing = await this.findOne(id, user);
    const rest = updateEquipementDto;
    const data: Prisma.EquipmentUpdateInput = {
      equipmentName: rest.equipmentName,
      status: rest.status,
      acquisitionValue: rest.acquisitionValue,
    };
    if (rest.lastMaintenanceDate)
      data.lastMaintenanceDate = new Date(rest.lastMaintenanceDate);
    if (rest.nextMaintenanceDate)
      data.nextMaintenanceDate = new Date(rest.nextMaintenanceDate);
    if (rest.acquisitionDate)
      data.acquisitionDate = new Date(rest.acquisitionDate);

    const updateArgs = {
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      data,
      include: this.includeAll,
    };
    const becameOutOfService =
      rest.status === EquipmentStatus.OUT_OF_SERVICE &&
      existing.status !== EquipmentStatus.OUT_OF_SERVICE;
    if (!becameOutOfService) return this.prisma.equipment.update(updateArgs);

    // Tout ou rien : jamais une machine en panne avec ses commandes actives.
    const { equipment, pausedOrderIds } = await this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.equipment.update(updateArgs);
        return {
          equipment: updated,
          pausedOrderIds: await this.pauseOrdersAffectedByBreakdown(
            tx,
            updated,
            user,
          ),
        };
      },
    );
    if (!pausedOrderIds.length) return equipment;
    await this.notifyBreakdown(equipment, pausedOrderIds);
    return {
      ...equipment,
      pausedOrdersCount: pausedOrderIds.length,
      pausedOrderIds,
    };
  }

  async archive(id: string, user: JwtUser) {
    await this.findOne(id, user);
    return this.prisma.equipment.update({
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      data: {
        isActive: false,
        archivedAt: new Date(),
        archivedBy: user.id,
      },
      include: this.includeAll,
    });
  }

  async remove(id: string, user: JwtUser) {
    await this.findOne(id, user);
    const linkedStepsCount = await (
      this.prisma as unknown as {
        orderItemProductionStep?: {
          count: (args: { where: { equipmentId: string } }) => Promise<number>;
        };
      }
    ).orderItemProductionStep?.count({
      where: { equipmentId: id },
    });

    if (linkedStepsCount && linkedStepsCount > 0) {
      return this.archive(id, user);
    }

    const equipment = await this.prisma.equipment.delete({
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      include: this.includeAll,
    });
    return equipment;
  }

  async search(query: SearchEquipmentDto, user: JwtUser) {
    const where: Prisma.EquipmentWhereInput = withSubsidiaryScope(
      {},
      resolveScopeContext(user),
    );

    if (query.equipmentName) {
      where.equipmentName = {
        contains: query.equipmentName,
        mode: 'insensitive',
      };
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.acquisitionFromDate || query.acquisitionToDate) {
      where.acquisitionDate = {};
      if (query.acquisitionFromDate) {
        where.acquisitionDate.gte = new Date(query.acquisitionFromDate);
      }
      if (query.acquisitionToDate) {
        where.acquisitionDate.lte = new Date(query.acquisitionToDate);
      }
    }

    return this.prisma.equipment.findMany({
      where,
      include: this.includeAll,
      orderBy: { equipmentName: 'asc' },
      take: 1000,
    });
  }

  private async pauseOrdersAffectedByBreakdown(
    tx: Prisma.TransactionClient,
    {
      id: equipmentId,
      equipmentName,
      subsidiaryId,
    }: { id: string; equipmentName: string; subsidiaryId: string },
    user: JwtUser,
  ): Promise<string[]> {
    const affectedOrders = await tx.order.findMany({
      where: {
        subsidiaryId,
        status: OrderStatus.IN_PRODUCTION,
        isPaused: false,
        orderItems: {
          some: {
            productionSteps: {
              some: { equipmentId },
            },
          },
        },
      },
      select: {
        id: true,
        productionStatus: true,
      },
    });

    if (affectedOrders.length === 0) return [];

    const reason = `Panne machine automatique (${equipmentName}) — réaffectation secours requise.`;
    const now = new Date();

    await tx.order.updateMany({
      where: {
        id: { in: affectedOrders.map((o) => o.id) },
        isPaused: false,
      },
      data: {
        isPaused: true,
        pauseReasonType: ProductionPauseReason.MACHINE_BREAKDOWN,
        pauseReason: reason,
        pausedAt: now,
        pausedById: user.id,
      },
    });

    await tx.orderProductionHistory.createMany({
      data: affectedOrders.map((order) => ({
        id: generateId(ID_PREFIXES.ORDERPRODUCTIONHISTORY),
        orderId: order.id,
        status: order.productionStatus,
        fromStatus: order.productionStatus,
        eventType: 'PAUSE',
        reason,
        actorId: user.id,
        actorName: user.email,
        metadata: {
          pauseReasonType: ProductionPauseReason.MACHINE_BREAKDOWN,
          equipmentId,
          automatic: true,
        },
      })),
    });

    if (this.audit) {
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId,
          action: 'EQUIPMENT_BREAKDOWN_AUTO_PAUSE',
          entityType: 'Equipment',
          entityId: equipmentId,
          summary: `${affectedOrders.length} commande(s) mise(s) en pause suite à la panne de ${equipmentName}`,
          metadata: { orderIds: affectedOrders.map((o) => o.id) },
        },
        tx,
      );
    }
    return affectedOrders.map((o) => o.id);
  }

  private async notifyBreakdown(
    {
      id: equipmentId,
      equipmentName,
      subsidiaryId,
    }: { id: string; equipmentName: string; subsidiaryId: string },
    pausedOrderIds: string[],
  ) {
    if (this.notifications) {
      try {
        await Promise.all(
          [UserRole.PRODUCTION_DIRECTOR, UserRole.ADMIN].map((role) =>
            this.notifications!.notifyUsersByRole(subsidiaryId, role, {
              title: `Panne machine — ${equipmentName}`,
              message: `${pausedOrderIds.length} commande(s) en production ont été mises en pause automatiquement (${pausedOrderIds.join(', ')}). Réaffectez vers une machine de secours.`,
              type: NotificationType.SYSTEM_ALERT,
              data: {
                equipmentId,
                pausedOrderIds,
                subsidiaryId,
              },
            }),
          ),
        );
      } catch {
        // Non-blocking notification failure
      }
    }
  }
}
