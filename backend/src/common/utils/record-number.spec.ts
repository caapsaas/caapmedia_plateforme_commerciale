import { RecordSequenceKind } from '@prisma/client';
import { nextRecordNumber } from './record-number';

describe('nextRecordNumber', () => {
  const tx = (lastSequence: number) => ({
    recordSequence: { upsert: jest.fn().mockResolvedValue({ lastSequence }) },
  });

  it('reserves the next number atomically for the subsidiary and year', async () => {
    const client = tx(12);
    await expect(
      nextRecordNumber(
        client as never,
        { id: 'S', code: 'DOU' },
        RecordSequenceKind.SAV,
        new Date('2026-06-01T10:00:00Z'),
      ),
    ).resolves.toBe('SAV-DOU-2026-0012');
    expect(client.recordSequence.upsert).toHaveBeenCalledWith({
      where: {
        subsidiaryId_kind_year: { subsidiaryId: 'S', kind: 'SAV', year: 2026 },
      },
      create: { subsidiaryId: 'S', kind: 'SAV', year: 2026, lastSequence: 1 },
      update: { lastSequence: { increment: 1 } },
    });
  });

  it('starts a new series each year in the Douala time zone', async () => {
    // 31/12 à 23h30 UTC correspond déjà au 1er janvier à Douala (UTC+1).
    await expect(
      nextRecordNumber(
        tx(1) as never,
        { id: 'S', code: 'KRI' },
        RecordSequenceKind.PROJECT,
        new Date('2026-12-31T23:30:00Z'),
      ),
    ).resolves.toBe('PRJ-KRI-2027-0001');
  });
});
