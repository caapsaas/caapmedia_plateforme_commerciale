import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import { AttendanceStatus } from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { DynamicTokenService } from './dynamic-token.service';
import { attendanceDayBounds, haversineDistanceMeters } from './attendance-day';
import { SecurePointageDto } from '../dto/secure-pointage.dto';

const MAX_PIN_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const DEFAULT_MAX_GPS_ACCURACY_METERS = 200;

export interface PointageClientMeta {
  userAgent?: string;
  secChUaMobile?: string;
}

function isDesktopClient(meta?: PointageClientMeta): boolean {
  if (!meta) return false;
  if (meta.secChUaMobile === '?0') return true;
  if (meta.secChUaMobile === '?1') return false;
  const ua = (meta.userAgent || '').trim();
  if (!ua) return false;
  const isMobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(
    ua,
  );
  if (isMobileUa) return false;
  return /Windows NT|Macintosh|Mac OS X|X11|Linux x86_64|CrOS/i.test(ua);
}

@Injectable()
export class AttendanceSecurityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: DynamicTokenService,
  ) {}

  async pointage(dto: SecurePointageDto, clientMeta?: PointageClientMeta) {
    if (isDesktopClient(clientMeta)) {
      throw new ForbiddenException({
        code: 'MOBILE_REQUIRED',
        message:
          'Le pointage autonome est réservé aux téléphones mobiles. Adressez-vous au secrétariat en cas de difficulté.',
      });
    }

    // 1. Validate PIN outside the rollback-on-throw attendance tx so failed
    // attempts & lockout counters always persist cleanly.
    const subsidiaryId = await this.tokens.validateToken(
      dto.token,
      this.prisma,
    );
    const [employee, subsidiary] = await Promise.all([
      this.prisma.employee.findFirst({
        where: {
          id: dto.matricule,
          subsidiaryId,
          status: 'ACTIVE',
          isActive: true,
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          attendanceCredential: true,
        },
      }),
      this.prisma.subsidiary.findUnique({
        where: { id: subsidiaryId },
        select: {
          latitude: true,
          longitude: true,
          geofenceRadius: true,
          maxGpsAccuracyMeters: true,
          attendanceRequirePin: true,
          attendanceRequireGeofence: true,
          attendanceStartTime: true,
          lateToleranceMinutes: true,
        },
      }),
    ]);

    if (!employee) {
      throw new NotFoundException('Employé non trouvé ou inactif.');
    }

    const cred = employee.attendanceCredential;
    if (subsidiary?.attendanceRequirePin || (cred && dto.pin !== undefined)) {
      if (!cred) {
        throw new ForbiddenException({
          code: 'PIN_NOT_CONFIGURED',
          message:
            'Aucun code PIN configuré pour cet employé. Demandez au service RH de définir votre PIN.',
        });
      }
      if (cred.lockedUntil && cred.lockedUntil > new Date()) {
        throw new ForbiddenException({
          code: 'PIN_LOCKED',
          message: `Trop de tentatives erronées. Réessayez après ${cred.lockedUntil.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Douala' })}.`,
        });
      }
      if (!dto.pin) {
        throw new BadRequestException({
          code: 'PIN_REQUIRED',
          message: 'Votre code PIN employé est requis pour pointer.',
        });
      }
      const match = await bcrypt.compare(dto.pin, cred.pinHash);
      if (!match) {
        // Incrément atomique : des essais parallèles ne peuvent pas contourner le verrouillage.
        const { failedAttempts: nextAttempts } =
          await this.prisma.attendanceCredential.update({
            where: { employeeId: employee.id },
            data: { failedAttempts: { increment: 1 } },
            select: { failedAttempts: true },
          });
        if (nextAttempts >= MAX_PIN_ATTEMPTS) {
          await this.prisma.attendanceCredential.update({
            where: { employeeId: employee.id },
            data: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
          });
        }
        throw new ForbiddenException({
          code: 'INVALID_PIN',
          message:
            nextAttempts >= MAX_PIN_ATTEMPTS
              ? `Code PIN incorrect. Accès bloqué pendant ${LOCK_MINUTES} minutes.`
              : `Code PIN incorrect (${MAX_PIN_ATTEMPTS - nextAttempts} essai(s) restant(s)).`,
        });
      }
      if (cred.failedAttempts > 0 || cred.lockedUntil) {
        await this.prisma.attendanceCredential.update({
          where: { employeeId: employee.id },
          data: { failedAttempts: 0, lockedUntil: null },
        });
      }
    }

    // 2. Geofence & mobile GPS accuracy check when subsidiary coordinates exist
    let distanceMeters: number | null = null;
    let isGeolocationValid = true;
    const hasCoords =
      typeof dto.latitude === 'number' && typeof dto.longitude === 'number';
    const hasSubCoords =
      subsidiary?.latitude != null && subsidiary?.longitude != null;

    if (hasSubCoords) {
      if (!hasCoords) {
        if (subsidiary.attendanceRequireGeofence) {
          throw new BadRequestException({
            code: 'GEOLOCATION_REQUIRED',
            message:
              'La localisation GPS est obligatoire pour pointer dans cette filiale.',
          });
        }
        isGeolocationValid = false;
      } else {
        const maxAccuracy =
          subsidiary.maxGpsAccuracyMeters || DEFAULT_MAX_GPS_ACCURACY_METERS;
        if (
          subsidiary.attendanceRequireGeofence &&
          typeof dto.accuracyMeters === 'number' &&
          dto.accuracyMeters > maxAccuracy
        ) {
          const roundedAccuracy = Math.round(dto.accuracyMeters);
          throw new ForbiddenException({
            code: 'LOW_GPS_ACCURACY',
            accuracyMeters: roundedAccuracy,
            maxAccuracyMeters: maxAccuracy,
            message: `Signal GPS trop imprécis (±${roundedAccuracy} m > ${maxAccuracy} m). Activez la localisation précise sur votre téléphone ou adressez-vous au secrétariat.`,
          });
        }
        distanceMeters = haversineDistanceMeters(
          subsidiary.latitude!,
          subsidiary.longitude!,
          dto.latitude!,
          dto.longitude!,
        );
        const radius = subsidiary.geofenceRadius || 100;
        isGeolocationValid = distanceMeters <= radius;
        if (!isGeolocationValid && subsidiary.attendanceRequireGeofence) {
          throw new ForbiddenException({
            code: 'OUTSIDE_GEOFENCE',
            distanceMeters,
            allowedRadius: radius,
            message: `Vous êtes hors du périmètre autorisé (${distanceMeters} m > ${radius} m).`,
          });
        }
      }
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        await this.tokens.validateToken(dto.token, tx);
        // Serializes both attempts and attendance transitions, including replays.
        await tx.$queryRaw`SELECT id FROM employees WHERE id = ${dto.matricule} FOR UPDATE`;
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
        const employeeName = `${employee.firstName} ${employee.lastName}`;
        if (dto.action === 'arrival') {
          if (today)
            throw new BadRequestException({
              code: 'ALREADY_CHECKED_IN',
              message: 'Une arrivée est déjà enregistrée aujourd’hui.',
            });
          await tx.attendanceRecord.create({
            data: {
              id: `ATT-${randomUUID()}`,
              employeeId: employee.id,
              subsidiaryId,
              employeeName,
              attendanceDate: now,
              arrivalTime: now,
              arrivalLatitude: hasCoords ? dto.latitude! : null,
              arrivalLongitude: hasCoords ? dto.longitude! : null,
              accuracyMeters:
                typeof dto.accuracyMeters === 'number'
                  ? dto.accuracyMeters
                  : null,
              isGeolocationValid,
              qrCodeToken: dto.token,
              source: 'QR_MOBILE',
              status: day.late
                ? AttendanceStatus.LATE
                : AttendanceStatus.PRESENT,
            },
          });
        } else {
          if (!today?.arrivalTime || today.departureTime)
            throw new BadRequestException({
              code: 'INVALID_DEPARTURE',
              message:
                'Le départ nécessite une arrivée enregistrée et ne peut être pointé qu’une fois.',
            });
          const departureStatus = isGeolocationValid
            ? AttendanceStatus.LEFT
            : AttendanceStatus.LEFT_OUTSIDE_GEOFENCE;
          await tx.attendanceRecord.update({
            where: { id: today.id },
            data: {
              departureTime: now,
              departureLatitude: hasCoords ? dto.latitude! : null,
              departureLongitude: hasCoords ? dto.longitude! : null,
              accuracyMeters:
                typeof dto.accuracyMeters === 'number'
                  ? dto.accuracyMeters
                  : today.accuracyMeters,
              isGeolocationValid:
                today.isGeolocationValid && isGeolocationValid,
              status: departureStatus,
            },
          });
        }
        const finalStatus =
          dto.action === 'departure'
            ? isGeolocationValid
              ? 'LEFT'
              : 'LEFT_OUTSIDE_GEOFENCE'
            : day.late
              ? 'LATE'
              : 'PRESENT';
        return {
          success: true,
          type: dto.action,
          employeeName,
          status: finalStatus,
          isGeolocationValid,
          distanceMeters,
          message: `${dto.action === 'arrival' ? 'Arrivée' : 'Départ'} enregistré à ${now.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Douala' })}`,
        };
      },
      { timeout: 15000 },
    );
    return result;
  }
}
