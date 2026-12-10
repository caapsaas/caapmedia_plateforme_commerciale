import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  AssistAttendanceDto,
  CreateAttendanceRecordDto,
  UpdateAttendanceRecordDto,
} from './dto/atendancerecord.dto';
import { AttendanceRecord, AttendanceStatus, Prisma } from '@prisma/client';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { paginate, PaginatedResult } from 'src/common/pagination/pagination';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import { attendanceDayBounds } from './services/attendance-day';

@Injectable()
export class AttendanceRecordService {
  private readonly logger = new Logger(AttendanceRecordService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly systemAudit?: SystemAuditService,
  ) {}

  async create(
    createAttendanceRecordDto: CreateAttendanceRecordDto,
    employeeId: string,
    subsidiaryId: string,
    actor?: { id?: string; name?: string },
  ): Promise<AttendanceRecord> {
    this.logger.log(`Creating attendance record for employee ${employeeId}`);

    const existingToday = await this.findTodayRecord(employeeId, subsidiaryId);
    if (existingToday) {
      throw new BadRequestException(
        "Un enregistrement de présence existe déjà pour aujourd'hui",
      );
    }

    return this.prisma.attendanceRecord.create({
      data: {
        id: generateId(ID_PREFIXES.ATTENDANCE),
        employeeId,
        subsidiaryId,
        employeeName: createAttendanceRecordDto.employeeName ?? '',
        attendanceDate: createAttendanceRecordDto.attendanceDate,
        status: createAttendanceRecordDto.status,
        arrivalTime: createAttendanceRecordDto.arrivalTime ?? null,
        departureTime: createAttendanceRecordDto.departureTime ?? null,
        breakStartTime: createAttendanceRecordDto.breakStartTime ?? null,
        breakEndTime: createAttendanceRecordDto.breakEndTime ?? null,
        signature: createAttendanceRecordDto.signature ?? null,
        arrivalLatitude: createAttendanceRecordDto.arrivalLatitude ?? null,
        arrivalLongitude: createAttendanceRecordDto.arrivalLongitude ?? null,
        departureLatitude: createAttendanceRecordDto.departureLatitude ?? null,
        departureLongitude:
          createAttendanceRecordDto.departureLongitude ?? null,
        isGeolocationValid:
          createAttendanceRecordDto.isGeolocationValid ?? false,
        accuracyMeters: createAttendanceRecordDto.accuracyMeters ?? null,
        source: 'HR_MANUAL',
        recordedByUserId: actor?.id ?? null,
        recordedByName: actor?.name ?? null,
      },
      include: {
        employee: true,
        subsidiary: true,
      },
    });
  }

  /**
   * Tableau du jour pour le pointage assisté au secrétariat :
   * expose uniquement l'identité professionnelle et les présences du jour (sans salaires).
   */
  async getAssistBoard(subsidiaryId?: string) {
    if (!subsidiaryId) {
      throw new BadRequestException(
        'Sélectionnez une filiale pour afficher le tableau de pointage.',
      );
    }
    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id: subsidiaryId },
      select: {
        id: true,
        subsidiaryName: true,
        attendanceStartTime: true,
        lateToleranceMinutes: true,
      },
    });
    if (!subsidiary) {
      throw new NotFoundException('Filiale introuvable.');
    }

    const day = attendanceDayBounds(
      new Date(),
      subsidiary.attendanceStartTime ?? '08:30',
      subsidiary.lateToleranceMinutes ?? 0,
    );

    const [employees, todayRecords] = await Promise.all([
      this.prisma.employee.findMany({
        where: { subsidiaryId, status: 'ACTIVE', isActive: true },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          positions: true,
          department: true,
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      this.prisma.attendanceRecord.findMany({
        where: {
          subsidiaryId,
          attendanceDate: { gte: day.start, lt: day.end },
        },
        select: {
          id: true,
          employeeId: true,
          attendanceDate: true,
          arrivalTime: true,
          departureTime: true,
          status: true,
          source: true,
          recordedByName: true,
          assistReason: true,
        },
      }),
    ]);

    const recordMap = new Map(todayRecords.map((r) => [r.employeeId, r]));
    return {
      subsidiary,
      employees: employees.map((emp) => ({
        ...emp,
        todayRecord: recordMap.get(emp.id) ?? null,
      })),
    };
  }

  /**
   * Pointage assisté par le secrétariat (téléphone éteint, pas de smartphone, panne GPS...).
   * Horodaté côté serveur, tracé avec motif et audité dans SystemAuditLog.
   */
  async assistPointage(
    dto: AssistAttendanceDto,
    subsidiaryId: string,
    actor: { id: string; email?: string; role?: string; name?: string },
  ) {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException(
        'Le motif du pointage assisté est obligatoire (3 caractères minimum).',
      );
    }

    const [employee, subsidiary] = await Promise.all([
      this.prisma.employee.findFirst({
        where: {
          id: dto.employeeId,
          subsidiaryId,
          status: 'ACTIVE',
          isActive: true,
        },
        select: { id: true, firstName: true, lastName: true },
      }),
      this.prisma.subsidiary.findUnique({
        where: { id: subsidiaryId },
        select: {
          attendanceStartTime: true,
          lateToleranceMinutes: true,
        },
      }),
    ]);

    if (!employee) {
      throw new NotFoundException(
        'Employé actif introuvable dans cette filiale.',
      );
    }

    const employeeName = `${employee.firstName} ${employee.lastName}`;
    const actorName = actor.name || actor.email || actor.id;

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ${employee.id} FOR UPDATE`;
      const now = new Date();
      const day = attendanceDayBounds(
        now,
        subsidiary?.attendanceStartTime ?? '08:30',
        subsidiary?.lateToleranceMinutes ?? 0,
      );
      const today = await tx.attendanceRecord.findFirst({
        where: {
          employeeId: employee.id,
          subsidiaryId,
          attendanceDate: { gte: day.start, lt: day.end },
        },
      });

      let saved: AttendanceRecord;
      if (dto.action === 'arrival') {
        if (today) {
          throw new BadRequestException(
            "Une arrivée est déjà enregistrée aujourd'hui pour cet employé.",
          );
        }
        saved = await tx.attendanceRecord.create({
          data: {
            id: generateId(ID_PREFIXES.ATTENDANCE),
            employeeId: employee.id,
            subsidiaryId,
            employeeName,
            attendanceDate: now,
            arrivalTime: now,
            isGeolocationValid: true,
            source: 'SECRETARY_ASSIST',
            recordedByUserId: actor.id,
            recordedByName: actorName,
            assistReason: reason,
            status: day.late
              ? AttendanceStatus.LATE
              : AttendanceStatus.PRESENT,
          },
        });
      } else {
        if (!today?.arrivalTime || today.departureTime) {
          throw new BadRequestException(
            "Le départ nécessite une arrivée enregistrée et ne peut être pointé qu'une fois.",
          );
        }
        saved = await tx.attendanceRecord.update({
          where: { id: today.id },
          data: {
            departureTime: now,
            status: AttendanceStatus.LEFT,
            source:
              today.source === 'QR_MOBILE' ? 'QR_MOBILE' : 'SECRETARY_ASSIST',
            recordedByUserId: actor.id,
            recordedByName: actorName,
            assistReason: today.assistReason
              ? `${today.assistReason} · Départ : ${reason}`
              : reason,
          },
        });
      }

      await this.systemAudit?.log(
        {
          actorId: actor.id,
          actorEmail: actor.email ?? null,
          actorRole: actor.role ?? null,
          subsidiaryId,
          action: 'ATTENDANCE_ASSISTED',
          entityType: 'AttendanceRecord',
          entityId: saved.id,
          summary: `Pointage assisté (${dto.action === 'arrival' ? 'arrivée' : 'départ'}) de ${employeeName} par ${actorName} — ${reason}`,
          metadata: {
            employeeId: employee.id,
            action: dto.action,
            reason,
            source: 'SECRETARY_ASSIST',
          },
        },
        tx,
      );

      return saved;
    });
  }

  // ------------------------------------------------------------------
  // Vérifier s'il existe déjà une présence aujourd'hui
  // ------------------------------------------------------------------
  async findTodayRecord(
    employeeId: string,
    subsidiaryId: string,
  ): Promise<AttendanceRecord | null> {
    const day = attendanceDayBounds(new Date());

    return this.prisma.attendanceRecord.findFirst({
      where: {
        employeeId,
        subsidiaryId,
        attendanceDate: {
          gte: day.start,
          lt: day.end,
        },
      },
    });
  }

  async findByDateRange(
    employeeId: string | null,
    subsidiaryId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<AttendanceRecord[]> {
    const where: any = {
      subsidiaryId,
      attendanceDate: {
        gte: startDate,
        lt: endDate,
      },
    };

    if (employeeId) {
      where.employeeId = employeeId;
    }

    return this.prisma.attendanceRecord.findMany({
      where,
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { attendanceDate: 'desc' },
    });
  }

  async findAll(
    subsidiaryId?: string,
    paginationQuery: PaginationQueryDto = {},
  ): Promise<PaginatedResult<AttendanceRecord>> {
    const where: Prisma.AttendanceRecordWhereInput = subsidiaryId
      ? { subsidiaryId }
      : {};

    if (paginationQuery.search) {
      where.OR = [
        {
          employeeName: {
            contains: paginationQuery.search,
            mode: 'insensitive',
          },
        },
        {
          employee: {
            firstName: {
              contains: paginationQuery.search,
              mode: 'insensitive',
            },
          },
        },
        {
          employee: {
            lastName: {
              contains: paginationQuery.search,
              mode: 'insensitive',
            },
          },
        },
      ];
    }

    return paginate<AttendanceRecord>(
      this.prisma.attendanceRecord,
      {
        where,
        include: {
          employee: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
        orderBy: { attendanceDate: 'desc' },
      },
      paginationQuery,
    );
  }

  async findOne(id: string): Promise<AttendanceRecord> {
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id },
      include: { employee: true },
    });

    if (!record) {
      throw new NotFoundException(`Attendance record ${id} not found`);
    }

    return record;
  }

  async update(
    id: string,
    updateAttendanceRecordDto: UpdateAttendanceRecordDto,
  ): Promise<AttendanceRecord> {
    this.logger.log(`Updating attendance record ${id}`);
    await this.findOne(id);

    return this.prisma.attendanceRecord.update({
      where: { id },
      data: updateAttendanceRecordDto,
      include: { employee: true },
    });
  }

  async remove(id: string): Promise<AttendanceRecord> {
    this.logger.log(`Removing attendance record ${id}`);
    await this.findOne(id);

    return this.prisma.attendanceRecord.delete({
      where: { id },
    });
  }
}
