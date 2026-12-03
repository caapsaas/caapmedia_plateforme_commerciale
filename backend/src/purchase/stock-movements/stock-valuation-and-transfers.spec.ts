import { BadRequestException, ConflictException } from '@nestjs/common';
import { StockTransferStatus, UserRole } from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { applyValuedEntry, applyValuedExit } from './stock-valuation';
import { StockTransfersService } from './stock-transfers.service';

describe('Lot 5 — CMP Valuation & Inter-Subsidiary Stock Transfers', () => {
  it('recalculates weighted average cost (CMP) on entry and preserves CMP on valued exit', () => {
    // 10 units at 1000 FCFA -> receive 10 units at 1400 FCFA => CMP = 1200 FCFA, value = 24000 FCFA
    const entry = applyValuedEntry(10, 1000, 10, 1400);
    expect(entry.newStock).toBe(20);
    expect(entry.newAverageCost).toBe(1200);
    expect(entry.newTotalValue).toBe(24000);
    expect(entry.movementUnitCost).toBe(1400);
    expect(entry.movementTotalCost).toBe(14000);

    // Exit 5 units => CMP stays 1200, exit cost = 6000, remaining value = 18000
    const exit = applyValuedExit(entry.newStock, entry.newAverageCost, 5);
    expect(exit.newStock).toBe(15);
    expect(exit.averageCost).toBe(1200);
    expect(exit.movementTotalCost).toBe(6000);
    expect(exit.newTotalValue).toBe(18000);
  });

  const userA: JwtUser = {
    id: 'u-a',
    email: 'a@caap.cm',
    role: UserRole.PURCHASING_MANAGER,
    activeRole: UserRole.PURCHASING_MANAGER,
    roles: [UserRole.PURCHASING_MANAGER],
    subsidiaryId: 'sub-dla',
  };

  const userB: JwtUser = {
    ...userA,
    id: 'u-b',
    email: 'b@caap.cm',
    subsidiaryId: 'sub-yde',
  };

  it('rejects dispatch when stock is insufficient or destination equals source', async () => {
    const tx = {
      item: {
        findUnique: jest.fn().mockResolvedValue({ id: 'PRD-1', name: 'Bâche' }),
      },
      subsidiary: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'sub-yde', subsidiaryName: 'Yaoundé' }),
      },
      itemStock: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ stock: 3, averageCost: 1500 }),
      },
    };
    const prisma = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const service = new StockTransfersService(
      prisma as unknown as PrismaService,
    );

    await expect(
      service.dispatch(
        { itemId: 'PRD-1', destinationSubsidiaryId: 'sub-dla', quantity: 2 },
        userA,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.dispatch(
        { itemId: 'PRD-1', destinationSubsidiaryId: 'sub-yde', quantity: 5 },
        userA,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('dispatches IN_TRANSIT transfer and recalculates destination CMP on receive', async () => {
    const tx = {
      item: {
        findUnique: jest.fn().mockResolvedValue({ id: 'PRD-1', name: 'Bâche' }),
      },
      subsidiary: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sub-yde',
          subsidiaryName: 'Yaoundé',
          code: 'DLA',
        }),
      },
      recordSequence: {
        upsert: jest.fn().mockResolvedValue({ nextSeq: 1 }),
      },
      itemStock: {
        findUnique: jest
          .fn()
          // dispatch source level
          .mockResolvedValueOnce({ stock: 10, averageCost: 1200 })
          // receive dest level
          .mockResolvedValueOnce({
            stock: 10,
            averageCost: 1000,
            lastPurchasePrice: 1000,
          }),
        update: jest.fn(),
        upsert: jest.fn(),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({ id: 'SMV-1' }) },
      stockTransfer: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({
          id: 'STR-1',
          transferNumber: 'TRF-2026-0001',
          quantity: 10,
          unitCost: 1200,
          totalCost: 12000,
          status: StockTransferStatus.IN_TRANSIT,
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'STR-1',
          transferNumber: 'TRF-2026-0001',
          itemId: 'PRD-1',
          sourceSubsidiaryId: 'sub-dla',
          destinationSubsidiaryId: 'sub-yde',
          quantity: 10,
          unitCost: 1200,
          status: StockTransferStatus.IN_TRANSIT,
          item: { name: 'Bâche' },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({
          id: 'STR-1',
          transferNumber: 'TRF-2026-0001',
          quantity: 10,
          unitCost: 1200,
          totalCost: 12000,
          status: StockTransferStatus.RECEIVED,
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const service = new StockTransfersService(
      prisma as unknown as PrismaService,
    );

    const dispatched = await service.dispatch(
      { itemId: 'PRD-1', destinationSubsidiaryId: 'sub-yde', quantity: 10 },
      userA,
    );
    expect(dispatched.status).toBe(StockTransferStatus.IN_TRANSIT);
    expect(tx.itemStock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { stock: 0, totalValue: 0 },
      }),
    );

    const received = await service.receive('STR-1', userB);
    expect(received.status).toBe(StockTransferStatus.RECEIVED);
    expect(tx.itemStock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          stock: 20,
          averageCost: 1100,
          totalValue: 22000,
        }),
      }),
    );

    tx.stockTransfer.findUnique.mockResolvedValueOnce({
      id: 'STR-1',
      transferNumber: 'TRF-2026-0001',
      destinationSubsidiaryId: 'sub-yde',
      status: StockTransferStatus.RECEIVED,
      item: { name: 'Bâche' },
    });
    await expect(service.receive('STR-1', userB)).rejects.toThrow(
      ConflictException,
    );
  });
});
