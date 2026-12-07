import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  AbsenceType,
  AttendanceStatus,
  NotificationType,
  RegularizationAction,
  RegularizationStatus,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { CreateRegularizationDto } from './dto/regularization.dto';
import { attendanceDayBounds } from '../attendancerecord/services/attendance-day';
import {
  assertCanRequestForEmployee,
  assertNotOwnRequest,
} from '../shared/employee-request-guards';

const HOUR_MS = 3_600_000;
const DEFAULT_ARRIVAL_HOUR = 8;
const DEFAULT_DEPARTURE_HOUR = 17;

/** Journée de Douala (UTC+1) du jour ciblé, comme le pointage. */
function dayWindow(dateStr: string) {
  const base = new Date(dateStr);
  if (Number.isNaN(base.getTime())) {
    throw new BadRequestException('Date cible invalide.');
  }
  const noonUtc = Date.UTC(
    base.getUTCFullYear(),
    base.getUTCMonth(),
    base.getUTCDate(),
    12,
  );
  const { start, end } = attendanceDayBounds(new Date(noonUtc));
  return { start, end };
}

@Injectable()
export class RegularizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async findAll(subsidiaryId?: string, status?: RegularizationStatus) {
    return this.prisma.attendanceRegularization.findMany({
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
    return this.prisma.attendanceRegularization.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const reg = await this.prisma.attendanceRegularization.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!reg) {
      throw new NotFoundException('Demande de régularisation introuvable.');
    }
    return reg;
  }

  async create(
    dto: CreateRegularizationDto,
    requester: Parameters<typeof assertCanRequestForEmployee>[0],
  ) {
    const employee = dto.employeeId
      ? await this.prisma.employee.findUnique({
          where: { id: dto.employeeId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            subsidiaryId: true,
            isActive: true,
            userId: true,
          },
        })
      : await this.prisma.employee.findUnique({
          where: { userId: requester.id },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            subsidiaryId: true,
            isActive: true,
            userId: true,
          },
        });

    if (!employee || !employee.isActive) {
      throw new NotFoundException(
        'Employé introuvable ou aucun profil employé rattaché.',
      );
    }
    assertCanRequestForEmployee(requester, employee);

    const { start, end } = dayWindow(dto.targetDate);

    const [matchingAbsence, matchingAttendance] = await Promise.all([
      this.prisma.absenceRecord.findFirst({
        where: {
          employeeId: employee.id,
          typeAbsence: AbsenceType.UNJUSTIFIED,
          startDate: { lt: end },
          endDate: { gte: start },
        },
        select: { id: true },
      }),
      this.prisma.attendanceRecord.findFirst({
        where: {
          employeeId: employee.id,
          attendanceDate: { gte: start, lt: end },
        },
        select: { id: true },
      }),
    ]);

    const reg = await this.prisma.attendanceRegularization.create({
      data: {
        id: `REG-${randomUUID()}`,
        employeeId: employee.id,
        subsidiaryId: employee.subsidiaryId,
        targetDate: start,
        action: dto.action ?? RegularizationAction.FULL_DAY,
        reason: dto.reason,
        details: dto.details.trim(),
        arrivalTime: dto.arrivalTime ? new Date(dto.arrivalTime) : null,
        departureTime: dto.departureTime ? new Date(dto.departureTime) : null,
        status: RegularizationStatus.PENDING,
        requestedById: requester.id,
        absenceRecordId: matchingAbsence?.id ?? null,
        attendanceRecordId: matchingAttendance?.id ?? null,
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    // Notifier les HR_MANAGER et ADMIN de la filiale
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
        title: 'Demande de régularisation de pointage',
        message: `${employee.firstName} ${employee.lastName} demande une régularisation pour le ${start.toLocaleDateString('fr-FR')}.`,
        type: NotificationType.REGULARIZATION_REQUESTED,
        data: { regularizationId: reg.id, employeeId: employee.id },
        targetRole: UserRole.HR_MANAGER,
      });
    }

    return reg;
  }

  async approve(id: string, deciderId: string) {
    const reg = await this.findOne(id);
    if (reg.status !== RegularizationStatus.PENDING) {
      throw new ConflictException('Cette demande a déjà été traitée.');
    }
    assertNotOwnRequest(reg, deciderId);

    const { start, end } = dayWindow(reg.targetDate.toISOString());
    const empName = `${reg.employee.firstName} ${reg.employee.lastName}`;
    const defaultArrival =
      reg.arrivalTime ??
      new Date(start.getTime() + DEFAULT_ARRIVAL_HOUR * HOUR_MS);
    const defaultDeparture =
      reg.departureTime ??
      new Date(start.getTime() + DEFAULT_DEPARTURE_HOUR * HOUR_MS);

    const updated = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.attendanceRegularization.updateMany({
        where: { id, status: RegularizationStatus.PENDING },
        data: { status: RegularizationStatus.APPROVED },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Cette demande vient d’être traitée.');
      }
      // 1. Justifier l'absence éventuelle couvrant cette journée
      await tx.absenceRecord.updateMany({
        where: {
          employeeId: reg.employeeId,
          typeAbsence: AbsenceType.UNJUSTIFIED,
          startDate: { lt: end },
          endDate: { gte: start },
        },
        data: {
          typeAbsence: AbsenceType.JUSTIFIED,
          reason: `[Régularisé] ${reg.reason} : ${reg.details}`,
        },
      });

      // 2. Créer ou compléter l'AttendanceRecord du jour
      let attendanceId = reg.attendanceRecordId;
      if (attendanceId) {
        await tx.attendanceRecord.update({
          where: { id: attendanceId },
          data: {
            ...(reg.action !== RegularizationAction.DEPARTURE && {
              arrivalTime: defaultArrival,
            }),
            ...(reg.action !== RegularizationAction.ARRIVAL && {
              departureTime: defaultDeparture,
            }),
            status:
              reg.action === RegularizationAction.ARRIVAL
                ? AttendanceStatus.PRESENT
                : AttendanceStatus.LEFT,
          },
        });
      } else {
        const existingAtt = await tx.attendanceRecord.findFirst({
          where: {
            employeeId: reg.employeeId,
            attendanceDate: { gte: start, lt: end },
          },
        });
        if (existingAtt) {
          attendanceId = existingAtt.id;
          await tx.attendanceRecord.update({
            where: { id: existingAtt.id },
            data: {
              arrivalTime: existingAtt.arrivalTime ?? defaultArrival,
              departureTime: existingAtt.departureTime ?? defaultDeparture,
              status: AttendanceStatus.LEFT,
            },
          });
        } else {
          const created = await tx.attendanceRecord.create({
            data: {
              id: `ATT-${randomUUID()}`,
              employeeId: reg.employeeId,
              subsidiaryId: reg.subsidiaryId,
              employeeName: empName,
              attendanceDate: defaultArrival,
              arrivalTime:
                reg.action === RegularizationAction.DEPARTURE
                  ? null
                  : defaultArrival,
              departureTime:
                reg.action === RegularizationAction.ARRIVAL
                  ? null
                  : defaultDeparture,
              isGeolocationValid: true,
              status:
                reg.action === RegularizationAction.ARRIVAL
                  ? AttendanceStatus.PRESENT
                  : AttendanceStatus.LEFT,
            },
          });
          attendanceId = created.id;
        }
      }

      // 3. Marquer la régularisation approuvée
      return tx.attendanceRegularization.update({
        where: { id },
        data: {
          status: RegularizationStatus.APPROVED,
          decidedById: deciderId,
          decidedAt: new Date(),
          attendanceRecordId: attendanceId,
        },
      });
    });

    if (reg.employee.userId || reg.requestedById) {
      await this.notifications.createNotification(
        reg.employee.userId || reg.requestedById,
        {
          title: 'Régularisation approuvée',
          message: `Votre demande de régularisation du ${start.toLocaleDateString('fr-FR')} a été approuvée.`,
          type: NotificationType.REGULARIZATION_DECISION,
          data: { regularizationId: id, status: 'APPROVED' },
        },
      );
    }

    return updated;
  }

  async reject(id: string, rejectionReason: string, deciderId: string) {
    const reg = await this.findOne(id);
    if (reg.status !== RegularizationStatus.PENDING) {
      throw new ConflictException('Cette demande a déjà été traitée.');
    }
    assertNotOwnRequest(reg, deciderId);

    const updated = await this.prisma.attendanceRegularization.update({
      where: { id },
      data: {
        status: RegularizationStatus.REJECTED,
        rejectionReason: rejectionReason.trim(),
        decidedById: deciderId,
        decidedAt: new Date(),
      },
    });

    if (reg.employee.userId || reg.requestedById) {
      await this.notifications.createNotification(
        reg.employee.userId || reg.requestedById,
        {
          title: 'Régularisation refusée',
          message: `Votre demande du ${reg.targetDate.toLocaleDateString('fr-FR')} a été refusée : ${rejectionReason}`,
          type: NotificationType.REGULARIZATION_DECISION,
          data: { regularizationId: id, status: 'REJECTED' },
        },
      );
    }

    return updated;
  }
}
