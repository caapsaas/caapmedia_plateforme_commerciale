import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  LeaveRequestStatus,
  LeaveType,
  NotificationType,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { CreateLeaveRequestDto } from './dto/leave-request.dto';
import {
  assertCanRequestForEmployee,
  assertNotOwnRequest,
} from '../shared/employee-request-guards';

const DAY_MS = 86_400_000;

@Injectable()
export class LeaveRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async findAll(subsidiaryId?: string, status?: LeaveRequestStatus) {
    return this.prisma.leaveRequest.findMany({
      where: {
        ...(subsidiaryId ? { subsidiaryId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            department: true,
            positions: true,
          },
        },
        subsidiary: { select: { id: true, subsidiaryName: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async findMy(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) return [];
    return this.prisma.leaveRequest.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const item = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!item) {
      throw new NotFoundException('Demande de congé introuvable.');
    }
    return item;
  }

  async create(
    dto: CreateLeaveRequestDto,
    requester: Parameters<typeof assertCanRequestForEmployee>[0],
  ) {
    const requesterId = requester.id;
    const employee = dto.employeeId
      ? await this.prisma.employee.findUnique({
          where: { id: dto.employeeId },
          include: { leaveBalances: true },
        })
      : await this.prisma.employee.findUnique({
          where: { userId: requesterId },
          include: { leaveBalances: true },
        });

    if (!employee || !employee.isActive) {
      throw new NotFoundException(
        'Employé introuvable ou aucun profil employé rattaché.',
      );
    }
    assertCanRequestForEmployee(requester, employee);

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end < start
    ) {
      throw new BadRequestException('Dates de congé invalides.');
    }

    const calendarDays = Math.max(
      1,
      Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1,
    );
    // Le nombre saisi (jours ouvrés) ne peut pas dépasser la période réelle.
    if (dto.daysCount !== undefined && dto.daysCount > calendarDays) {
      throw new BadRequestException(
        `${dto.daysCount} jours demandés pour une période de ${calendarDays} jour(s).`,
      );
    }
    const computedDays = dto.daysCount ?? calendarDays;

    if (dto.leaveType !== LeaveType.UNPAID) {
      const bal = employee.leaveBalances.find(
        (b) => b.leaveType === dto.leaveType,
      );
      const available = Number(bal?.days ?? 0);
      if (available < computedDays) {
        throw new BadRequestException(
          `Solde insuffisant pour ${dto.leaveType} (${available} j disponibles, ${computedDays} j demandés).`,
        );
      }
    }

    const request = await this.prisma.leaveRequest.create({
      data: {
        id: `LVR-${randomUUID()}`,
        employeeId: employee.id,
        subsidiaryId: employee.subsidiaryId,
        leaveType: dto.leaveType,
        startDate: start,
        endDate: end,
        daysCount: computedDays,
        reason: dto.reason.trim(),
        status: LeaveRequestStatus.REQUESTED,
        requestedById: requesterId,
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    const hrUsers = await this.prisma.user.findMany({
      where: {
        subsidiaryId: employee.subsidiaryId,
        OR: [
          { userRole: { in: [UserRole.HR_MANAGER, UserRole.ADMIN] } },
          { roles: { hasSome: [UserRole.HR_MANAGER, UserRole.ADMIN] } },
        ],
      },
      select: { id: true },
    });
    for (const u of hrUsers) {
      await this.notifications.createNotification(u.id, {
        title: 'Nouvelle demande de congé',
        message: `${employee.firstName} ${employee.lastName} sollicite ${computedDays} jour(s) (${dto.leaveType}).`,
        type: NotificationType.LEAVE_REQUESTED,
        data: { leaveRequestId: request.id, employeeId: employee.id },
        targetRole: UserRole.HR_MANAGER,
      });
    }

    return request;
  }

  async approve(id: string, deciderId: string) {
    const req = await this.findOne(id);
    if (req.status !== LeaveRequestStatus.REQUESTED) {
      throw new ConflictException('Cette demande n’est plus en attente.');
    }
    assertNotOwnRequest(req, deciderId);

    const updated = await this.prisma.$transaction(async (tx) => {
      // Réclamation atomique : une double approbation ne débite pas deux fois le solde.
      const claim = await tx.leaveRequest.updateMany({
        where: { id, status: LeaveRequestStatus.REQUESTED },
        data: { status: LeaveRequestStatus.APPROVED },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Cette demande vient d’être traitée.');
      }
      if (req.leaveType !== LeaveType.UNPAID) {
        const dec = await tx.employeeLeaveBalance.updateMany({
          where: {
            employeeId: req.employeeId,
            leaveType: req.leaveType,
            days: { gte: req.daysCount },
          },
          data: {
            days: { decrement: req.daysCount },
            lastUpdated: new Date(),
          },
        });
        if (dec.count !== 1) {
          throw new BadRequestException(
            'Solde de congés insuffisant au moment de la validation.',
          );
        }
      }

      const leaveRecord = await tx.employeeLeaveRecord.create({
        data: {
          id: generateId(ID_PREFIXES.EMPLOYEELEAVERECORD),
          employeeId: req.employeeId,
          leaveRecordType: req.leaveType,
          startDate: req.startDate,
          endDate: req.endDate,
          days: req.daysCount,
        },
      });

      return tx.leaveRequest.update({
        where: { id },
        data: {
          status: LeaveRequestStatus.APPROVED,
          decidedById: deciderId,
          decidedAt: new Date(),
          leaveRecordId: leaveRecord.id,
        },
      });
    });

    if (req.employee.userId || req.requestedById) {
      await this.notifications.createNotification(
        req.employee.userId || req.requestedById,
        {
          title: 'Demande de congé approuvée',
          message: `Votre demande de ${req.daysCount} jour(s) (${req.leaveType}) a été validée.`,
          type: NotificationType.LEAVE_DECISION,
          data: { leaveRequestId: id, status: 'APPROVED' },
        },
      );
    }

    return updated;
  }

  async reject(id: string, rejectionReason: string, deciderId: string) {
    const req = await this.findOne(id);
    if (req.status !== LeaveRequestStatus.REQUESTED) {
      throw new ConflictException('Cette demande n’est plus en attente.');
    }
    assertNotOwnRequest(req, deciderId);

    const updated = await this.prisma.leaveRequest.update({
      where: { id },
      data: {
        status: LeaveRequestStatus.REJECTED,
        rejectionReason: rejectionReason.trim(),
        decidedById: deciderId,
        decidedAt: new Date(),
      },
    });

    if (req.employee.userId || req.requestedById) {
      await this.notifications.createNotification(
        req.employee.userId || req.requestedById,
        {
          title: 'Demande de congé refusée',
          message: `Votre demande de congé (${req.daysCount} j) a été refusée : ${rejectionReason}`,
          type: NotificationType.LEAVE_DECISION,
          data: { leaveRequestId: id, status: 'REJECTED' },
        },
      );
    }

    return updated;
  }

  async cancel(id: string, userId: string) {
    const req = await this.findOne(id);
    if (req.status !== LeaveRequestStatus.REQUESTED) {
      throw new ConflictException(
        'Seule une demande en attente peut être annulée.',
      );
    }
    if (req.requestedById !== userId && req.employee.userId !== userId) {
      throw new ForbiddenException(
        'Vous ne pouvez annuler que vos propres demandes.',
      );
    }
    return this.prisma.leaveRequest.update({
      where: { id },
      data: { status: LeaveRequestStatus.CANCELLED },
    });
  }
}
