import { DiscountType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { allocateProportionally, computeDiscountAmount } from './discount.util';

describe('computeDiscountAmount', () => {
  it.each([
    [10, DiscountType.PERCENT, '100'],
    [250, DiscountType.AMOUNT, '250'],
    [5000, DiscountType.AMOUNT, '1000'],
    [150, DiscountType.PERCENT, '1000'],
  ])('discount %s %s on 1000 gives %s', (discount, type, expected) => {
    expect(
      computeDiscountAmount(new Decimal(1000), discount, type).toString(),
    ).toBe(expected);
  });
});

describe('allocateProportionally', () => {
  it('gives the rounding remainder to the last share', () => {
    const shares = allocateProportionally(new Decimal(100), [
      new Decimal(1),
      new Decimal(1),
      new Decimal(1),
    ]);
    expect(shares.map(String)).toEqual(['33.33', '33.33', '33.34']);
  });

  it('keeps a zero total at zero when every line is free', () => {
    const shares = allocateProportionally(new Decimal(0), [
      new Decimal(0),
      new Decimal(0),
    ]);
    expect(shares.map(String)).toEqual(['0', '0']);
  });
});
