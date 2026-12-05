import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { YearEndClosingService } from './year-end-closing.service';

type Dependencies = ConstructorParameters<typeof YearEndClosingService>;

const user = {
  id: 'u1',
  subsidiaryId: 'SUB-1',
  role: UserRole.SUPER_ADMIN,
} as unknown as JwtUser;

const closedYear = {
  id: 'FY-2026',
  subsidiaryId: 'SUB-1',
  name: 'Exercice 2026',
  isClosed: true,
  endDate: new Date('2026-12-31T00:00:00Z'),
};

const closingEntry = {
  id: 'JE-1',
  entryDate: new Date('2026-12-31T00:00:00Z'),
  lines: [],
};
const openingEntry = {
  id: 'JE-2',
  entryDate: new Date('2027-01-01T00:00:00Z'),
  lines: [],
};

function buildService(nextYearClosed = false) {
  const reversePostedEntry = jest
    .fn<Promise<unknown>, [unknown, unknown, string, boolean, Date]>()
    .mockResolvedValue({});
  const fiscalYearUpdate = jest.fn().mockResolvedValue({ isClosed: false });
  const prisma = {
    fiscalYear: {
      findUnique: jest.fn().mockResolvedValue(closedYear),
      findFirst: jest
        .fn()
        .mockResolvedValue({ isClosed: nextYearClosed, name: 'Exercice 2027' }),
    },
    journalEntry: {
      findMany: jest.fn().mockResolvedValue([closingEntry, openingEntry]),
    },
    $transaction: jest.fn((run: (tx: unknown) => Promise<unknown>) =>
      run({ fiscalYear: { update: fiscalYearUpdate } }),
    ),
  };
  const service = new YearEndClosingService(
    prisma as unknown as Dependencies[0],
    { reversePostedEntry } as unknown as Dependencies[1],
    {} as Dependencies[2],
  );
  return { service, reversePostedEntry, fiscalYearUpdate };
}

describe('YearEndClosingService.reopen', () => {
  it("extourne chaque écriture de clôture à sa propre date et rouvre l'exercice", async () => {
    const { service, reversePostedEntry, fiscalYearUpdate } = buildService();
    await service.reopen(user, closedYear.id);

    expect(reversePostedEntry.mock.calls.map((call) => call[4])).toEqual([
      closingEntry.entryDate,
      openingEntry.entryDate,
    ]);
    expect(fiscalYearUpdate).toHaveBeenCalledWith({
      where: { id: closedYear.id },
      data: expect.objectContaining({
        isClosed: false,
        closingEntryId: null,
        openingEntryId: null,
      }) as unknown,
    });
  });

  it("refuse tant que l'exercice suivant, qui porte les à-nouveaux, est clos", async () => {
    const { service, reversePostedEntry } = buildService(true);
    await expect(service.reopen(user, closedYear.id)).rejects.toThrow(
      BadRequestException,
    );
    expect(reversePostedEntry).not.toHaveBeenCalled();
  });
});
