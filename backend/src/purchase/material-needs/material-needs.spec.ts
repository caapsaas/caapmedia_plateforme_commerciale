import { Prisma } from '@prisma/client';
import {
  allocate,
  applyConsumption,
  missingQty,
  needFromCostLine,
} from './material-needs';

const D = (v: number) => new Prisma.Decimal(v);
const need = (id: string, planned: number, reserved = 0, consumed = 0) => ({
  id,
  plannedQty: D(planned),
  reservedQty: D(reserved),
  consumedQty: D(consumed),
});

describe('material-needs', () => {
  it('converts a purchase-unit line to base unit quantity and cost', () => {
    const result = needFromCostLine({
      materialItemId: 'ITEM',
      quantity: D(2),
      rate: D(25000),
      conversionFactor: D(500),
    });
    expect(result.plannedQty.toNumber()).toBe(1000);
    expect(result.plannedUnitCost.toNumber()).toBe(50);
  });

  it('keeps base unit lines unchanged', () => {
    const result = needFromCostLine({
      materialItemId: 'ITEM',
      quantity: D(30),
      rate: D(12),
      conversionFactor: null,
    });
    expect(result.plannedQty.toNumber()).toBe(30);
  });

  it('computes what is still missing', () => {
    expect(missingQty(need('a', 100, 30, 20)).toNumber()).toBe(50);
    expect(missingQty(need('a', 100, 90, 20)).toNumber()).toBe(0);
  });

  it('allocates available stock oldest first', () => {
    const updates = allocate([need('a', 60), need('b', 60, 10)], D(80));
    expect(updates.map((u) => [u.id, u.reservedQty.toNumber()])).toEqual([
      ['a', 60],
      ['b', 30],
    ]);
    expect(allocate([need('a', 60)], D(-5))).toEqual([]);
  });

  it('consumes reserved quantity and puts the surplus on the last need', () => {
    const rows = applyConsumption(
      [need('a', 50, 50), need('b', 50, 20)],
      D(120),
    );
    expect(
      rows.map((r) => [
        r.id,
        r.consumedQty.toNumber(),
        r.reservedQty.toNumber(),
      ]),
    ).toEqual([
      ['a', 50, 0],
      ['b', 70, 0],
    ]);
  });
});
