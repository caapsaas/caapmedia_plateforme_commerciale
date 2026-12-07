import { BadRequestException, ForbiddenException } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { AttendanceStatus } from '@prisma/client';
import { AttendanceSecurityService } from './services/attendance-security.service';
import {
  attendanceDayBounds,
  haversineDistanceMeters,
} from './services/attendance-day';

describe('Lot 7 — Pointage sécurisé (PIN + Géofencing Haversine + Retard configurable)', () => {
  it('calcule correctement la distance Haversine entre Douala Akwa et Bonapriso (~3-4 km)', () => {
    const dist = haversineDistanceMeters(4.0511, 9.7085, 4.0285, 9.714);
    expect(dist).toBeGreaterThan(2000);
    expect(dist).toBeLessThan(3500);
    expect(haversineDistanceMeters(4.0511, 9.7085, 4.0511, 9.7085)).toBe(0);
  });

  it('évalue le seuil de retard dynamiquement selon attendanceStartTime + lateToleranceMinutes', () => {
    // 08:40 Africa/Douala = 07:40 UTC
    const eightFortyDouala = new Date(Date.UTC(2026, 11, 7, 7, 40, 0));
    expect(attendanceDayBounds(eightFortyDouala, '08:30', 15).late).toBe(false);
    expect(attendanceDayBounds(eightFortyDouala, '08:30', 5).late).toBe(true);
    expect(attendanceDayBounds(eightFortyDouala, '09:00', 0).late).toBe(false);
  });

  function createService(overrides?: {
    subsidiary?: Record<string, unknown>;
    employee?: Record<string, unknown> | null;
    today?: Record<string, unknown> | null;
  }) {
    const createAttendance = jest.fn(async ({ data }) => data);
    // Simule l'incrément atomique en base à partir du compteur du jeu de test.
    const updateCred = jest.fn(
      async (args: { data: { failedAttempts?: unknown } }) =>
        args.data.failedAttempts !== undefined
          ? {
              failedAttempts:
                Number(
                  (
                    overrides?.employee?.attendanceCredential as
                      | { failedAttempts?: number }
                      | undefined
                  )?.failedAttempts ?? 0,
                ) + 1,
            }
          : {},
    );
    const prisma: any = {
      employee: {
        findFirst: jest.fn(async () =>
          overrides?.employee !== undefined
            ? overrides.employee
            : {
                id: 'EMP-1',
                firstName: 'Jean',
                lastName: 'Ndongo',
                attendanceCredential: {
                  employeeId: 'EMP-1',
                  pinHash: bcrypt.hashSync('1234', 4),
                  failedAttempts: 0,
                  lockedUntil: null,
                },
              },
        ),
      },
      subsidiary: {
        findUnique: jest.fn(async () => ({
          latitude: 4.0511,
          longitude: 9.7085,
          geofenceRadius: 150,
          attendanceRequirePin: true,
          attendanceRequireGeofence: true,
          attendanceStartTime: '08:30',
          lateToleranceMinutes: 15,
          ...(overrides?.subsidiary ?? {}),
        })),
      },
      attendanceCredential: {
        update: updateCred,
      },
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          $queryRaw: jest.fn(async () => []),
          attendanceRecord: {
            findFirst: jest.fn(async () => overrides?.today ?? null),
            create: createAttendance,
            update: jest.fn(async ({ data }) => data),
          },
        };
        return cb(tx);
      }),
    };
    const tokens: any = {
      validateToken: jest.fn(async () => 'sub-douala'),
    };
    return {
      service: new AttendanceSecurityService(prisma, tokens),
      prisma,
      createAttendance,
      updateCred,
    };
  }

  it('rejette un mauvais code PIN et bloque au 5e échec', async () => {
    const { service, updateCred } = createService({
      employee: {
        id: 'EMP-1',
        firstName: 'Jean',
        lastName: 'Ndongo',
        attendanceCredential: {
          employeeId: 'EMP-1',
          pinHash: bcrypt.hashSync('1234', 4),
          failedAttempts: 4,
          lockedUntil: null,
        },
      },
    });

    await expect(
      service.pointage({
        token: 'tok-valid-12345678901234',
        matricule: 'EMP-1',
        action: 'arrival',
        pin: '9999',
        latitude: 4.0511,
        longitude: 9.7085,
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(updateCred).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { failedAttempts: { increment: 1 } },
      }),
    );
    expect(updateCred).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { lockedUntil: expect.any(Date) },
      }),
    );
  });

  it('rejette un pointage sans coordonnées GPS quand attendanceRequireGeofence = true', async () => {
    const { service } = createService();

    await expect(
      service.pointage({
        token: 'tok-valid-12345678901234',
        matricule: 'EMP-1',
        action: 'arrival',
        pin: '1234',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejette un pointage hors périmètre Haversine quand attendanceRequireGeofence = true', async () => {
    const { service } = createService();

    await expect(
      service.pointage({
        token: 'tok-valid-12345678901234',
        matricule: 'EMP-1',
        action: 'arrival',
        pin: '1234',
        latitude: 4.08,
        longitude: 9.75,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('valide un pointage avec PIN correct dans le rayon et réinitialise le compteur échecs', async () => {
    const { service, createAttendance, updateCred } = createService({
      employee: {
        id: 'EMP-1',
        firstName: 'Jean',
        lastName: 'Ndongo',
        attendanceCredential: {
          employeeId: 'EMP-1',
          pinHash: bcrypt.hashSync('1234', 4),
          failedAttempts: 2,
          lockedUntil: null,
        },
      },
    });

    const res = await service.pointage({
      token: 'tok-valid-12345678901234',
      matricule: 'EMP-1',
      action: 'arrival',
      pin: '1234',
      latitude: 4.0512,
      longitude: 9.7086,
      accuracyMeters: 12,
    });

    expect(res.success).toBe(true);
    expect(res.isGeolocationValid).toBe(true);
    expect([AttendanceStatus.PRESENT, AttendanceStatus.LATE]).toContain(
      res.status,
    );
    expect(updateCred).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { failedAttempts: 0, lockedUntil: null },
      }),
    );
    expect(createAttendance).toHaveBeenCalledTimes(1);
  });
});
