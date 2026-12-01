import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ExpenseCategory,
  ExpenseStatus,
  ExpenseType,
  MaintenanceTicketStatus,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import {
  CreateMaintenanceRecordDto,
  UpdateMaintenanceRecordDto,
  SearchMaintenanceRecordDto,
  FindMaintenanceRecordsDto,
  LinkMaintenanceFinanceDto,
} from './dto/create-maintenance_record.dto';
import { paginate } from 'src/common/pagination/pagination';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
  withSubsidiaryScope,
} from 'src/common/utils/subsidiary-scope';
import { getActiveRole } from 'src/common/auth/role/role-identity';
import { SystemAuditService } from 'src/common/audit/system-audit.service';
import { NotificationsService } from 'src/notifications/notifications.service';

@Injectable()
export class MaintenanceRecordService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: SystemAuditService,
  ) {}

  includeAll = {
    equipment: {
      include: {
        subsidiary: { select: { id: true, subsidiaryName: true } },
      },
    },
    expenseRecord: {
      select: { id: true, status: true, amount: true, description: true },
    },
    needRequest: {
      select: { id: true, status: true, title: true, estimatedBudget: true },
    },
  };

  async create(dto: CreateMaintenanceRecordDto, user?: JwtUser) {
    const equipment = await this.prisma.equipment?.findUnique({
      where: { id: dto.equipmentId },
      select: { id: true, subsidiaryId: true, equipmentName: true },
    });
    if (dto.equipmentId && this.prisma.equipment && !equipment) {
      throw new NotFoundException(
        `Equipment with ID "${dto.equipmentId}" not found`,
      );
    }
    if (user && equipment) {
      assertSubsidiaryAccess(equipment.subsidiaryId, resolveScopeContext(user));
    }

    return this.prisma.maintenanceRecord.create({
      data: {
        id: generateId(ID_PREFIXES.MAINTENANCERECORD),
        title:
          dto.title ||
          (equipment
            ? `Intervention — ${equipment.equipmentName}`
            : undefined),
        type: dto.type,
        status: dto.status ?? MaintenanceTicketStatus.OPEN,
        maintenanceDate: new Date(dto.maintenanceDate),
        technician: dto.technician,
        description: dto.description,
        maintenanceCost: dto.maintenanceCost,
        equipmentId: dto.equipmentId,
        subsidiaryId: equipment?.subsidiaryId ?? user?.subsidiaryId ?? null,
      },
      include: this.includeAll,
    });
  }

  async findAll(query: FindMaintenanceRecordsDto, user?: JwtUser) {
    const baseWhere: Prisma.MaintenanceRecordWhereInput = {
      ...(query.equipmentId ? { equipmentId: query.equipmentId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const scopedWhere = user
      ? withSubsidiaryScope(
          baseWhere,
          resolveScopeContext(user),
          query.subsidiaryId,
        )
      : baseWhere;

    return paginate(
      this.prisma.maintenanceRecord,
      {
        where: scopedWhere,
        include: this.includeAll,
        orderBy: { maintenanceDate: 'desc' },
      },
      query,
    );
  }

  async findOne(id: string, user?: JwtUser) {
    const record = await this.prisma.maintenanceRecord.findUnique({
      where: { id },
      include: this.includeAll,
    });
    if (!record) {
      throw new NotFoundException(
        `Maintenance record with ID "${id}" not found`,
      );
    }
    if (user) {
      const subId = record.subsidiaryId ?? record.equipment?.subsidiaryId;
      if (subId) assertSubsidiaryAccess(subId, resolveScopeContext(user));
    }
    return record;
  }

  async update(id: string, dto: UpdateMaintenanceRecordDto, user?: JwtUser) {
    await this.findOne(id, user);
    return this.prisma.maintenanceRecord.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.technician !== undefined && { technician: dto.technician }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.maintenanceCost !== undefined && {
          maintenanceCost: dto.maintenanceCost,
        }),
        ...(dto.equipmentId !== undefined && { equipmentId: dto.equipmentId }),
        maintenanceDate: dto.maintenanceDate
          ? new Date(dto.maintenanceDate)
          : undefined,
      },
      include: this.includeAll,
    });
  }

  async remove(id: string, user?: JwtUser) {
    await this.findOne(id, user);
    return this.prisma.maintenanceRecord.delete({
      where: { id },
    });
  }

  async search(dto: SearchMaintenanceRecordDto, user?: JwtUser) {
    const baseWhere: Prisma.MaintenanceRecordWhereInput = {
      ...(dto.equipmentId ? { equipmentId: dto.equipmentId } : {}),
      ...(dto.type ? { type: dto.type } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      technician: dto.technician
        ? { contains: dto.technician, mode: 'insensitive' }
        : undefined,
      maintenanceDate:
        dto.fromDate || dto.toDate
          ? {
              gte: dto.fromDate ? new Date(dto.fromDate) : undefined,
              lte: dto.toDate ? new Date(dto.toDate) : undefined,
            }
          : undefined,
    };
    const scopedWhere = user
      ? withSubsidiaryScope(baseWhere, resolveScopeContext(user), dto.subsidiaryId)
      : baseWhere;

    return paginate(
      this.prisma.maintenanceRecord,
      {
        where: scopedWhere,
        include: this.includeAll,
        orderBy: { maintenanceDate: 'desc' },
      },
      dto,
    );
  }

  /** Relie un ticket de maintenance à une Dépense (brouillon à valider) ou une Expression de besoin. */
  async linkFinance(
    id: string,
    dto: LinkMaintenanceFinanceDto,
    user: JwtUser,
  ) {
    const record = await this.findOne(id, user);
    const subsidiaryId = record.subsidiaryId ?? record.equipment?.subsidiaryId;
    if (!subsidiaryId) {
      throw new BadRequestException('Filiale introuvable pour ce ticket.');
    }

    const amount = Number(dto.amount ?? record.maintenanceCost ?? 0);
    const equipName = record.equipment?.equipmentName ?? 'Équipement';
    const title =
      dto.title?.trim() ||
      record.title ||
      `Maintenance ${equipName} (${record.technician})`;
    const description =
      dto.description?.trim() ||
      `Ticket ${record.id} — ${equipName} : ${record.description}`;

    if (dto.kind === 'EXPENSE') {
      if (record.expenseRecordId) {
        throw new ConflictException(
          'Une dépense est déjà rattachée à ce ticket de maintenance.',
        );
      }
      if (!(amount > 0)) {
        throw new BadRequestException(
          'Le montant de la dépense doit être strictement positif.',
        );
      }
      return this.prisma.$transaction(async (tx) => {
        const expense = await tx.expenseRecord.create({
          data: {
            expenseDate: new Date(),
            description: `${title} — ${description}`,
            amount,
            subsidiaryId,
            category: ExpenseCategory.SERVICES,
            expenseRecordType: ExpenseType.VARIABLE,
            status: ExpenseStatus.DRAFT,
            createdById: user.id,
          },
        });
        const updated = await tx.maintenanceRecord.update({
          where: { id },
          data: { expenseRecordId: expense.id },
          include: this.includeAll,
        });
        if (this.audit) {
          await this.audit.log(
            {
              actorId: user.id,
              actorEmail: user.email,
              actorRole: getActiveRole(user),
              subsidiaryId,
              action: 'MAINTENANCE_LINKED_EXPENSE',
              entityType: 'MaintenanceRecord',
              entityId: id,
              summary: `Dépense ${expense.id} (${amount} FCFA) générée depuis le ticket maintenance ${id}`,
            },
            tx,
          );
        }
        return updated;
      });
    }

    if (record.needRequestId) {
      throw new ConflictException(
        'Une expression de besoin est déjà rattachée à ce ticket de maintenance.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const need = await tx.needRequest.create({
        data: {
          title,
          description,
          estimatedBudget: amount > 0 ? amount : undefined,
          subsidiaryId,
          requesterId: user.id,
        },
      });
      const next = await tx.maintenanceRecord.update({
        where: { id },
        data: { needRequestId: need.id },
        include: this.includeAll,
      });
      if (this.audit) {
        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId,
            action: 'MAINTENANCE_LINKED_NEED_REQUEST',
            entityType: 'MaintenanceRecord',
            entityId: id,
            summary: `Expression de besoin ${need.id} créée depuis le ticket maintenance ${id}`,
          },
          tx,
        );
      }
      return { next, needId: need.id };
    });

    if (this.notifications) {
      try {
        const superAdmins = await this.prisma.user.findMany({
          where: {
            OR: [
              { userRole: UserRole.SUPER_ADMIN },
              { roles: { has: UserRole.SUPER_ADMIN } },
              { additionalRoles: { has: UserRole.SUPER_ADMIN } },
            ],
          },
          select: { id: true },
        });
        await Promise.all(
          superAdmins.map((admin) =>
            this.notifications!.createNotification(admin.id, {
              title: `Besoin maintenance — ${equipName}`,
              message: `${title}${amount > 0 ? ` (${amount} FCFA)` : ''}`,
              type: NotificationType.SYSTEM_ALERT,
              data: {
                event: 'need.created',
                needRequestId: updated.needId,
                maintenanceRecordId: id,
                subsidiaryId,
              },
            }),
          ),
        );
      } catch {
        // Non-blocking
      }
    }

    return updated.next;
  }
}
