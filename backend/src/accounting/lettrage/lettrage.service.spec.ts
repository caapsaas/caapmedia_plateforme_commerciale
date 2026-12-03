import { BadRequestException, ConflictException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { buildAgedBalance } from './aged-balance';
import { LettrageService } from './lettrage.service';

const user = {
  id: 'U1',
  subsidiaryId: 'A',
  role: UserRole.ADMIN,
  roles: [UserRole.ADMIN],
  activeRole: UserRole.ADMIN,
} as JwtUser;

function line(id: string, debit: number, credit: number, overrides = {}) {
  return {
    id,
    accountId: 'ACC411',
    debitAmount: debit,
    creditAmount: credit,
    lettrageCode: null,
    account: { isReconcilable: true },
    journalEntry: { subsidiaryId: 'A', status: 'POSTED' },
    ...overrides,
  };
}

function setup(lines: unknown[], updatedCount = lines.length) {
  const updateMany = jest.fn().mockResolvedValue({ count: updatedCount });
  const prisma = {
    journalEntryLine: { findMany: jest.fn().mockResolvedValue(lines) },
    $transaction: jest.fn((run: (tx: unknown) => Promise<unknown>) =>
      run({ journalEntryLine: { updateMany } }),
    ),
  } as unknown as PrismaService;
  return { service: new LettrageService(prisma), updateMany };
}

describe('LettrageService.letter', () => {
  it('letters an invoice against its payment', async () => {
    const { service, updateMany } = setup([
      line('L1', 1000, 0),
      line('L2', 0, 1000),
    ]);
    const result = await service.letter(user, { lineIds: ['L1', 'L2'] });
    expect(result.lineCount).toBe(2);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['L1', 'L2'] }, lettrageCode: null },
      }),
    );
  });

  it('refuses lines that do not balance', async () => {
    const { service } = setup([line('L1', 1000, 0), line('L2', 0, 900)]);
    await expect(
      service.letter(user, { lineIds: ['L1', 'L2'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses lines on different accounts', async () => {
    const { service } = setup([
      line('L1', 1000, 0),
      line('L2', 0, 1000, { accountId: 'ACC401' }),
    ]);
    await expect(
      service.letter(user, { lineIds: ['L1', 'L2'] }),
    ).rejects.toThrow('même compte');
  });

  it('refuses draft entries', async () => {
    const { service } = setup([
      line('L1', 1000, 0),
      line('L2', 0, 1000, {
        journalEntry: { subsidiaryId: 'A', status: 'DRAFT' },
      }),
    ]);
    await expect(
      service.letter(user, { lineIds: ['L1', 'L2'] }),
    ).rejects.toThrow('validées');
  });

  it('refuses lines of another subsidiary', async () => {
    const { service } = setup([
      line('L1', 1000, 0, {
        journalEntry: { subsidiaryId: 'B', status: 'POSTED' },
      }),
      line('L2', 0, 1000, {
        journalEntry: { subsidiaryId: 'B', status: 'POSTED' },
      }),
    ]);
    await expect(
      service.letter(user, { lineIds: ['L1', 'L2'] }),
    ).rejects.toThrow('acces');
  });

  it('detects a concurrent lettrage', async () => {
    const { service } = setup([line('L1', 1000, 0), line('L2', 0, 1000)], 1);
    await expect(
      service.letter(user, { lineIds: ['L1', 'L2'] }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('buildAgedBalance', () => {
  const asOf = new Date('2026-12-31T00:00:00Z');
  const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

  it('spreads open balances over age buckets per third party', () => {
    const rows = buildAgedBalance(
      [
        {
          entryDate: at('2026-12-20'),
          debitAmount: 500,
          creditAmount: 0,
          thirdPartyKey: 'C1',
          thirdPartyName: 'Client 1',
        },
        {
          entryDate: at('2026-11-15'),
          debitAmount: 300,
          creditAmount: 0,
          thirdPartyKey: 'C1',
          thirdPartyName: 'Client 1',
        },
        {
          entryDate: at('2026-08-01'),
          debitAmount: 200,
          creditAmount: 0,
          thirdPartyKey: 'C1',
          thirdPartyName: 'Client 1',
        },
      ],
      asOf,
    );
    expect(rows).toEqual([
      {
        thirdPartyKey: 'C1',
        thirdPartyName: 'Client 1',
        buckets: { notDue: 500, days31to60: 300, days61to90: 0, over90: 200 },
        total: 1000,
      },
    ]);
  });

  it('drops third parties whose open lines net to zero', () => {
    const rows = buildAgedBalance(
      [
        {
          entryDate: at('2026-12-01'),
          debitAmount: 100,
          creditAmount: 0,
          thirdPartyKey: 'C2',
          thirdPartyName: 'Client 2',
        },
        {
          entryDate: at('2026-12-10'),
          debitAmount: 0,
          creditAmount: 100,
          thirdPartyKey: 'C2',
          thirdPartyName: 'Client 2',
        },
      ],
      asOf,
    );
    expect(rows).toEqual([]);
  });
});
