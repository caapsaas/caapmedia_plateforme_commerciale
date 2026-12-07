import { UserRole } from '@prisma/client';
import { RoleCockpitService } from './role-cockpit.service';

describe('Lot 7 — Cockpits Décisionnels par Rôle & Indicateurs RACI', () => {
  function createMockPrisma() {
    const store: Record<string, any> = {};
    const makeModel = () => ({
      findMany: jest.fn(async () => []),
      findFirst: jest.fn(async () => null),
      count: jest.fn(async () => 0),
      aggregate: jest.fn(async () => ({ _sum: {} })),
      groupBy: jest.fn(async () => []),
    });
    return new Proxy(store, {
      get(target, prop: string) {
        if (!target[prop]) {
          target[prop] = makeModel();
        }
        return target[prop];
      },
    }) as any;
  }

  it.each([
    UserRole.SUPER_ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
  ])(
    'retourne un cockpit structuré (KPIs + actions + charts) pour %s',
    async (role) => {
      const service = new RoleCockpitService(createMockPrisma());
      const user: any = {
        id: 'u-1',
        userRole: role,
        activeRole: role,
        subsidiaryId: 'sub-1',
        allowedSubsidiaryIds: ['sub-1'],
      };

      const payload = await service.getCockpit(user);

      expect(payload.role).toBe(role);
      expect(payload.kpis.length).toBeGreaterThanOrEqual(4);
      expect(payload.charts.length).toBeGreaterThanOrEqual(1);
      expect(payload.raciCounts).toEqual({
        R: 0,
        A: 0,
        C: 0,
        I: 0,
        overdue: 0,
      });
    },
  );

  it.each([UserRole.SECRETARY, UserRole.PRE_HIRE_MANAGER])(
    "n'expose jamais les indicateurs de direction à %s",
    async (role) => {
      const service = new RoleCockpitService(createMockPrisma());
      const user: any = {
        id: 'u-2',
        userRole: role,
        activeRole: role,
        subsidiaryId: 'sub-1',
      };

      const payload = await service.getCockpit(user);

      expect(payload.kpis).toEqual([]);
      expect(payload.charts).toEqual([]);
    },
  );

  it('agrège les métriques RACI transverses', async () => {
    const prisma = createMockPrisma();
    prisma.raciAssignment.findMany = jest.fn(async () => [
      {
        role: 'R',
        userId: 'u-1',
        user: { id: 'u-1', userName: 'Paul' },
      },
    ]);
    prisma.raciStep.findMany = jest.fn(async () => [
      {
        id: 'step-1',
        status: 'APPROVED',
        submittedAt: new Date('2026-12-01T08:00:00Z'),
        approvedAt: new Date('2026-12-01T20:00:00Z'),
        dueDate: new Date('2026-12-02T00:00:00Z'),
      },
    ]);
    prisma.raciStep.count = jest.fn(async () => 2);

    const service = new RoleCockpitService(prisma);
    const metrics = await service.getRaciMetrics({
      id: 'u-admin',
      userRole: UserRole.SUPER_ADMIN,
      subsidiaryId: 'sub-1',
    } as any);

    expect(metrics.avgApprovalHours).toBe(12);
    expect(metrics.onTimeRatePct).toBe(100);
    expect(metrics.blockedConsultations).toBe(2);
    expect(metrics.workloadByUser).toHaveLength(1);
    expect(metrics.workloadByUser[0].userName).toBe('Paul');
  });
});
