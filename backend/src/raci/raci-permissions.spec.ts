import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { RaciRole, RaciStepStatus, UserRole } from '@prisma/client';
import { SystemAuditService } from '../common/audit/system-audit.service';
import type { JwtUser } from '../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../common/utils/prisma/prisma.service';
import { RaciPdfService } from './raci-pdf.service';
import { RaciService } from './raci.service';

const asUser = (id: string, role: UserRole = UserRole.COMMERCIAL) =>
  ({
    id,
    email: `${id}@example.test`,
    role,
    activeRole: role,
    roles: [role],
    subsidiaryId: 'A',
  }) as JwtUser;

const matrix = { id: 'M', title: 'Matrice', subsidiaryId: 'A', project: null };
const baseStep = {
  id: 'S',
  matrixId: 'M',
  title: 'Paiement',
  isFinancialControl: true,
  blockingConsultation: false,
  status: RaciStepStatus.SUBMITTED_FOR_APPROVAL as RaciStepStatus,
  submittedById: 'maker' as string | null,
  matrix,
  consultations: [],
  assignments: [
    { userId: 'maker', role: RaciRole.R },
    { userId: 'checker', role: RaciRole.A },
  ],
};

function setup(step: Partial<typeof baseStep> = {}, usersFound = 1) {
  const current = { ...baseStep, ...step };
  const prisma = {
    user: {
      count: jest.fn().mockResolvedValue(usersFound),
      findUnique: jest.fn().mockResolvedValue({ id: 'x', userName: 'X' }),
    },
    raciStep: {
      findUnique: jest.fn().mockResolvedValue(current),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
      deleteMany: jest.fn(),
    },
    raciMatrix: { findUnique: jest.fn().mockResolvedValue(matrix) },
    raciAssignment: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'X',
        stepId: 'S',
        userId: 'checker',
        role: RaciRole.A,
        user: { userName: 'Checker' },
        step: current,
      }),
      findMany: jest
        .fn()
        .mockResolvedValue([
          { userId: 'checker', role: RaciRole.A, step: current },
        ]),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
    run(prisma),
  );
  const service = new RaciService(
    prisma as unknown as PrismaService,
    { log: jest.fn() } as unknown as SystemAuditService,
    new RaciPdfService(),
  );
  return { prisma, service };
}

describe('RACI permissions', () => {
  const delegation = {
    delegatedToUserId: 'intruder',
    delegationReason: 'Absence',
    delegatedFrom: '2026-12-01',
    delegatedUntil: '2026-12-05',
  };

  it('stops staff from granting themselves the approver role', async () => {
    const { prisma, service } = setup();
    await expect(
      service.delegateAssignment('X', delegation, asUser('intruder')),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.raciAssignment.update).not.toHaveBeenCalled();
  });

  it('refuses a delegate without access to the subsidiary', async () => {
    const { prisma, service } = setup({}, 0);
    await expect(
      service.delegateAssignment('X', delegation, asUser('checker')),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.raciAssignment.update).not.toHaveBeenCalled();
  });

  it('refuses approval before submission', async () => {
    const { prisma, service } = setup({ status: RaciStepStatus.PENDING });
    await expect(
      service.decideStep('S', { approved: true }, asUser('checker')),
    ).rejects.toThrow(ConflictException);
    expect(prisma.raciStep.update).not.toHaveBeenCalled();
  });

  it('refuses approval of a financial step by the person who submitted it', async () => {
    const { prisma, service } = setup({ submittedById: 'checker' });
    await expect(
      service.decideStep(
        'S',
        { approved: true },
        asUser('checker', UserRole.ADMIN),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.raciStep.update).not.toHaveBeenCalled();
  });

  it('protects matrix steps from staff and started steps from everyone', async () => {
    const steps = [
      {
        stepOrder: 1,
        title: 'Étape',
        assignments: [
          { userId: 'u', role: RaciRole.R },
          { userId: 'u', role: RaciRole.A },
        ],
      },
    ];
    const { prisma, service } = setup();
    await expect(
      service.replaceMatrixSteps('M', steps, asUser('intruder')),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.replaceMatrixSteps('M', steps, asUser('a', UserRole.ADMIN)),
    ).rejects.toThrow(ConflictException);
    expect(prisma.raciStep.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses a bulk reassignment that would merge R and A', async () => {
    const { prisma, service } = setup();
    await expect(
      service.bulkReassignUser(
        { fromUserId: 'checker', toUserId: 'maker', reason: 'Départ' },
        asUser('a', UserRole.ADMIN),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.raciAssignment.update).not.toHaveBeenCalled();
  });
});
