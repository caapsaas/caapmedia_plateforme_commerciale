import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  RaciAdviceChoice,
  RaciRole,
  RaciStepStatus,
  UserRole,
} from '@prisma/client';
import { SystemAuditService } from '../common/audit/system-audit.service';
import type { JwtUser } from '../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../common/utils/prisma/prisma.service';
import { RaciPdfService } from './raci-pdf.service';
import {
  userHoldsRoleInAssignments,
  validateStepAssignments,
} from './raci-rules';
import { RaciService } from './raci.service';

describe('RACI Rules & Workflow', () => {
  it('enforces exactly 1 Accountable (A) and >= 1 Responsible (R)', () => {
    expect(() =>
      validateStepAssignments({
        title: 'Sans A',
        assignments: [{ userId: 'u1', role: RaciRole.R }],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateStepAssignments({
        title: 'Deux A',
        assignments: [
          { userId: 'u1', role: RaciRole.R },
          { userId: 'u2', role: RaciRole.A },
          { userId: 'u3', role: RaciRole.A },
        ],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateStepAssignments({
        title: 'Sans R',
        assignments: [{ userId: 'u1', role: RaciRole.A }],
      }),
    ).toThrow(BadRequestException);
  });

  it('enforces Maker-Checker (R !== A) on financial control steps', () => {
    expect(() =>
      validateStepAssignments({
        title: 'Validation Paiement',
        isFinancialControl: true,
        assignments: [
          { userId: 'u1', role: RaciRole.R },
          { userId: 'u1', role: RaciRole.A },
        ],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateStepAssignments({
        title: 'Validation Paiement OK',
        isFinancialControl: true,
        assignments: [
          { userId: 'u1', role: RaciRole.R },
          { userId: 'u2', role: RaciRole.A },
        ],
      }),
    ).not.toThrow();
  });

  it('recognizes active temporary delegations inside date window only', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const assignments = [
      {
        userId: 'absent-a',
        role: RaciRole.A,
        delegatedToUserId: 'backup-a',
        delegatedFrom: new Date('2026-11-30T00:00:00Z'),
        delegatedUntil: new Date('2026-12-05T23:59:59Z'),
      },
    ];
    expect(
      userHoldsRoleInAssignments(assignments, 'backup-a', RaciRole.A, now),
    ).toBe(true);
    expect(
      userHoldsRoleInAssignments(
        assignments,
        'backup-a',
        RaciRole.A,
        new Date('2026-12-10T00:00:00Z'),
      ),
    ).toBe(false);
  });

  it('blocks final A approval when blocking consultation (C) is pending and enforces rework reason', async () => {
    const stepRecord = {
      id: 'RST-1',
      matrixId: 'RMX-1',
      title: 'Validation BAT',
      blockingConsultation: true,
      isFinancialControl: false,
      status: RaciStepStatus.CONSULTATION_OPEN,
      matrix: {
        id: 'RMX-1',
        title: 'Campagne',
        subsidiaryId: 'sub-1',
        projectId: null,
        project: null,
      },
      assignments: [
        { userId: 'user-r', role: RaciRole.R },
        { userId: 'user-a', role: RaciRole.A },
        { userId: 'user-c', role: RaciRole.C },
      ],
      consultations: [],
    };

    const prisma = {
      raciStep: {
        findUnique: jest.fn().mockResolvedValue(stepRecord),
        update: jest.fn().mockResolvedValue({
          ...stepRecord,
          status: RaciStepStatus.REWORK_REQUIRED,
          reworkReason: 'Couleur non conforme',
        }),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
      run(prisma),
    );
    const audit = { log: jest.fn() };
    const service = new RaciService(
      prisma as unknown as PrismaService,
      audit as unknown as SystemAuditService,
      new RaciPdfService(),
    );

    const approver: JwtUser = {
      id: 'user-a',
      email: 'a@caap.cm',
      role: UserRole.ADMIN,
      activeRole: UserRole.ADMIN,
      roles: [UserRole.ADMIN],
      subsidiaryId: 'sub-1',
    };
    const outsider: JwtUser = { ...approver, id: 'user-r' };

    await expect(
      service.decideStep('RST-1', { approved: true }, outsider),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.decideStep('RST-1', { approved: true }, approver),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      service.decideStep(
        'RST-1',
        { approved: false, reworkReason: '' },
        approver,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const reworked = await service.decideStep(
      'RST-1',
      { approved: false, reworkReason: 'Couleur non conforme' },
      approver,
    );
    expect(reworked.status).toBe(RaciStepStatus.REWORK_REQUIRED);
    expect(audit.log).toHaveBeenCalled();

    // Verify consultation unlocks approval once answered
    stepRecord.consultations = [
      {
        consultantId: 'user-c',
        advice: RaciAdviceChoice.FAVORABLE,
      } as never,
    ];
    prisma.raciStep.update.mockResolvedValueOnce({
      ...stepRecord,
      status: RaciStepStatus.APPROVED,
    });
    const approved = await service.decideStep(
      'RST-1',
      { approved: true },
      approver,
    );
    expect(approved.status).toBe(RaciStepStatus.APPROVED);
  });
});
