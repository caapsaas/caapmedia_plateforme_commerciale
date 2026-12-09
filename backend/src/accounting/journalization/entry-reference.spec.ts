import {
  automaticEntryReference,
  MAX_ENTRY_REFERENCE_LENGTH,
} from './entry-reference';

describe('automaticEntryReference', () => {
  it('keeps short references unchanged', () => {
    expect(automaticEntryReference('SALE_PAID', 'ORD-123')).toBe(
      'SALE_PAID-ORD-123',
    );
  });

  it('shortens composite purchase receipt ids so they fit the column', () => {
    const sourceId =
      '3338dc5d-2a49-4b6e-a3b1-755dfc1e4f64:ba817736-bbf9-43d9-b2ee-a22f5bf236f4';
    const reference = automaticEntryReference('PURCHASE_RECEIPT', sourceId);
    expect(reference.length).toBeLessThanOrEqual(MAX_ENTRY_REFERENCE_LENGTH);
    expect(reference.startsWith('PURCHASE_RECEIPT-')).toBe(true);
  });

  it('gives the same reference for the same source so replays stay idempotent', () => {
    const sourceId = 'x'.repeat(90);
    expect(automaticEntryReference('PURCHASE_RECEIPT', sourceId)).toBe(
      automaticEntryReference('PURCHASE_RECEIPT', sourceId),
    );
    expect(automaticEntryReference('PURCHASE_RECEIPT', sourceId)).not.toBe(
      automaticEntryReference('PURCHASE_RECEIPT', 'y'.repeat(90)),
    );
  });
});
