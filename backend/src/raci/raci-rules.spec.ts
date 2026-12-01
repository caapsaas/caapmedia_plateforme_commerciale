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
  isDelegationActive,
  userHoldsRoleInAssignments,
  validateStepAssignments,
} from './raci-rules';
import { RaciService } from './raci.service';

describe('RACI Engine Rules & Execution Workflow (Lot 4)', () => {
  const stepTitle = 'Validation financière';

  it('rejects steps without exactly 1 Accountable (A) or without any Responsible (R)', () => {
    expect(() =>
      validateStepAssignments({
        title: stepTitle,
        assignments: [{ userId: 'u1', role: RaciRole.R }],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateStepAssignments({
        title: stepTitle,
        assignments: [
          { userId: 'u1', role: RaciRole.A },
          { userId: 'u2', role: RaciRole.A },
          { userId: 'u3', role: RaciRole.R },
        ],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateStepAssignments({
        title: stepTitle,
        assignments: [{ userId: 'u1', role: RaciRole.A }],
      }),
    ).toThrow(BadRequestException);
  });

  it('enforces Maker-Checker (R ≠ A) when isFinancialControl is enabled', () => {
    expect(() =>
      validateStepAssignments({
        title: stepTitle,
        isFinancialControl: true,
        assignments: [
          { userId: 'u1', role: RaciRole.A },
          { userId: 'u1', role: RaciRole.R },
        ],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateStepAssignments({
        title: stepTitle,
        isFinancialControl: true,
        assignments: [
          { userId: 'u1', role: RaciRole.A },
          { userId: 'u2', role: RaciRole.R },
        ],
      }),
    ).not.toThrow();
  });

  it('recognizes active temporary delegations and ignores expired ones', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    const activeAssignment = {
      userId: 'u-on-leave',
      role: RaciRole.A,
      delegatedToUserId: 'u-deputy',
      delegatedFrom: new Date('2026-11-30T00:00:00Z'),
      delegatedUntil: new Date('2026-12-05T23:59:59Z'),
    };
    expect(isDelegationActive(activeAssignment, now)).toBe(true);
    expect(
      userHoldsRoleInAssignments(
        [activeAssignment],
        'u-deputy',
        RaciRole.A,
        now,
      ),
    ).toBe(true);

    const expired = {
      ...activeAssignment,
      delegatedUntil: new Date('2026-11-30T23:59:59Z'),
    };
    expect(isDelegationActive(expired, now)).toBe(false);
    expect(
      userHoldsRoleInAssignments([expired], 'u-deputy', RaciRole.A, now),
    ).toBe(false);
  });

  it('blocks final approval (A) when blockingConsultation=true and a Consulted (C) has not responded', async () => {
    const userA: JwtUser = {
      id: 'u-a',
      email: 'a@caap.cm',
      role: UserRole.FINANCIAL_DIRECTOR,
      activeRole: UserRole.FINANCIAL_DIRECTOR,
      roles: [UserRole.FINANCIAL_DIRECTOR],
      subsidiaryId: 'sub-1',
    };

    const prismaMock = {
      raciStep: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'RST-1',
          matrixId: 'RMX-1',
          title: 'Budget campagne',
          status: RaciStepStatus.CONSULTATION_OPEN,
          blockingConsultation: true,
          matrix: {
            subsidiaryId: 'sub-1',
            title: 'Campagne X',
            projectId: null,
          },
          assignments: [
            { userId: 'u-r', role: RaciRole.R },
            { userId: 'u-a', role: RaciRole.A },
            { userId: 'u-c', role: RaciRole.C },
          ],
          consultations: [{ consultantId: 'u-c', advice: null }],
        }),
      },
    };

    const service = new RaciService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as SystemAuditService,
      new RaciPdfService(),
    );

    await expect(
      service.decideStep('RST-1', { approved: true }, userA),
    ).rejects.toThrow(ConflictException);

    // Non-A user cannot decide
    await expect(
      service.decideStep(
        'RST-1',
        { approved: false, reworkReason: 'Non' },
        {
          ...userA,
          id: 'u-r',
        },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Reject without reworkReason fails
    await expect(
      service.decideStep(
        'RST-1',
        { approved: false, reworkReason: '   ' },
        userA,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows approval once blocking Consulted (C) responded FAVORABLE', async () => {
    const userA: JwtUser = {
      id: 'u-a',
      email: 'a@caap.cm',
      role: UserRole.FINANCIAL_DIRECTOR,
      activeRole: UserRole.FINANCIAL_DIRECTOR,
      roles: [UserRole.FINANCIAL_DIRECTOR],
      subsidiaryId: 'sub-1',
    };

    const txMock = {
      raciStep: {
        update: jest.fn().mockResolvedValue({
          id: 'RST-1',
          status: RaciStepStatus.APPROVED,
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      raciProject: { update: jest.fn() },
    };

    const prismaMock = {
      raciStep: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'RST-1',
          matrixId: 'RMX-1',
          title: 'Budget campagne',
          status: RaciStepStatus.SUBMITTED_FOR_APPROVAL,
          blockingConsultation: true,
          matrix: {
            subsidiaryId: 'sub-1',
            title: 'Campagne X',
            projectId: 'PRJ-1',
          },
          assignments: [
            { userId: 'u-r', role: RaciRole.R },
            { userId: 'u-a', role: RaciRole.A },
            { userId: 'u-c', role: RaciRole.C },
          ],
          consultations: [
            { consultantId: 'u-c', advice: RaciAdviceChoice.FAVORABLE },
          ],
        }),
      },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(txMock)),
    };

    const service = new RaciService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as SystemAuditService,
      new RaciPdfService(),
    );

    const res = await service.decideStep('RST-1', { approved: true }, userA);
    expect(res.status).toBe(RaciStepStatus.APPROVED);
    expect(txMock.raciProject.update).toHaveBeenCalled();
  });
});
