import { ForbiddenException } from '@nestjs/common';
import {
  InstallmentStatus,
  PaymentMethod,
  PayrollBatchStatus,
  PayrollStatus,
  UserRole,
} from '@prisma/client';
import { PayrollBonusAndChargeService } from './payroll-bonus-and-charge.service';
import { PayrollWorkflowService } from './payroll-workflow.service';

describe('Lot 7 — Paie en 4 étapes, Maker-Checker & 5 dettes DGI/CNPS', () => {
  it('accumulateEmployerCharges persiste les 5 dettes légales CNPS, IRPP, CAC, CFC et FNE', async () => {
    const upsertCalls: string[] = [];
    const prisma: any = {
      payrollRecord: {
        findMany: jest.fn(async () => [
          {
            id: 'PR-1',
            subsidiaryId: 'sub-1',
            payrollPeriod: '2026-12',
            grossSalary: 450000,
            netSalary: 350000,
            cnpsEmployee: 12600,
            cnpsEmployer: 33600,
            cfcEmployee: 4500,
            cfcEmployer: 6750,
            irpp: 32000,
            cac: 3200,
            fne: 4500,
            otherDeductions: 0,
            employee: {
              id: 'EMP-1',
              firstName: 'Alice',
              lastName: 'Biyong',
              paymentMethod: PaymentMethod.BANK_TRANSFER,
              bonus: 0,
            },
          },
        ]),
      },
      payrollBonus: {
        findMany: jest.fn(async () => []),
      },
      payrollChargePayment: {
        findUnique: jest.fn(async () => null),
        upsert: jest.fn(async ({ create }: any) => {
          upsertCalls.push(create.chargeType);
          return {
            id: create.id,
            chargeType: create.chargeType,
            status: create.status,
          };
        }),
      },
    };
    const service = new PayrollBonusAndChargeService(
      prisma,
      {} as any,
      {} as any,
    );

    const summary = await service.accumulateEmployerCharges('sub-1', '2026-12');

    expect(upsertCalls.sort()).toEqual(['CAC', 'CFC', 'CNPS', 'FNE', 'IRPP']);
    expect(summary.employerCharges.CNPS.amount).toBe(46200); // 33600 + 12600
    expect(summary.employerCharges.IRPP.amount).toBe(32000);
    expect(summary.employerCharges.CAC.amount).toBe(3200);
    expect(summary.employerCharges.CFC.amount).toBe(11250); // 6750 + 4500
    expect(summary.employerCharges.FNE.amount).toBe(4500);
  });

  it('applique la séparation Maker-Checker et solde le lot + mensualités pour DAF', async () => {
    const outboxCalls: any[] = [];
    const tx: any = {
      payrollPaymentBatch: {
        create: jest.fn(async ({ data }) => data),
        findUnique: jest.fn(async () => ({
          id: 'PRB-1',
          reference: 'PAIE-202612-BAN-1',
          subsidiaryId: 'sub-1',
          payrollPeriod: '2026-12',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          treasuryAccountId: 'tr-1',
          totalAmount: 300000,
          recordsCount: 1,
          createdById: 'daf-1',
          treasuryAccount: {
            id: 'tr-1',
            accountName: 'UBA',
            accountType: 'BANQUE',
            balance: 1000000,
          },
          payrollRecords: [
            {
              id: 'PR-1',
              employeeId: 'EMP-1',
              employeeName: 'Alice Biyong',
              payrollPeriod: '2026-12',
              grossSalary: 350000,
              netSalary: 300000,
              advanceDeduction: 25000,
              employee: { userId: 'u-emp-1' },
            },
          ],
        })),
        updateMany: jest.fn(async () => ({ count: 1 })),
        findUniqueOrThrow: jest.fn(async () => ({
          id: 'PRB-1',
          reference: 'PAIE-202612-BAN-1',
          subsidiaryId: 'sub-1',
          payrollPeriod: '2026-12',
          paymentMethod: PaymentMethod.BANK_TRANSFER,
          treasuryAccountId: 'tr-1',
          totalAmount: 300000,
          recordsCount: 1,
          status: PayrollBatchStatus.PAID,
          createdById: 'daf-1',
          treasuryAccount: {
            id: 'tr-1',
            accountName: 'UBA',
            accountType: 'BANQUE',
            balance: 1000000,
          },
          payrollRecords: [
            {
              id: 'PR-1',
              employeeId: 'EMP-1',
              employeeName: 'Alice Biyong',
              payrollPeriod: '2026-12',
              grossSalary: 350000,
              netSalary: 300000,
              advanceDeduction: 25000,
              employee: { userId: 'u-emp-1' },
            },
          ],
        })),
        update: jest.fn(async ({ data }) => data),
      },
      payrollRecord: {
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      treasuryAccount: {
        update: jest.fn(async () => ({ balance: 700000 })),
        updateMany: jest.fn(async () => ({ count: 1 })),
        findUniqueOrThrow: jest.fn(async () => ({ balance: 700000 })),
      },
      financialTransaction: {
        create: jest.fn(async ({ data }) => ({ id: 'FT-1', ...data })),
      },
      loanInstallment: {
        findMany: jest.fn(async () => [
          {
            id: 'INST-1',
            advanceLoanId: 'ADV-1',
            status: InstallmentStatus.PENDING,
          },
        ]),
        update: jest.fn(async () => ({})),
        count: jest.fn(async () => 0),
      },
      salaryAdvanceLoan: {
        update: jest.fn(async () => ({})),
      },
    };

    const prisma: any = {
      treasuryAccount: {
        findUnique: jest.fn(async () => ({
          id: 'tr-1',
          subsidiaryId: 'sub-1',
          accountName: 'UBA',
          balance: 1000000,
        })),
      },
      payrollRecord: {
        findMany: jest.fn(async () => [
          {
            id: 'PR-1',
            netSalary: 300000,
            employee: { userId: 'u-emp-1' },
          },
        ]),
      },
      payrollPaymentBatch: {
        findUnique: jest.fn(async () => ({
          id: 'PRB-1',
          status: PayrollBatchStatus.PENDING_MAKER_CHECKER,
          createdById: 'hr-1',
          payrollRecords: [],
        })),
      },
      $transaction: jest.fn(async (cb: (arg: any) => Promise<any>) => cb(tx)),
    };

    const outbox: any = {
      enqueue: jest.fn(async (_tx, evt) => {
        outboxCalls.push(evt.eventType);
      }),
    };
    const notifications: any = {
      createNotification: jest.fn(async () => ({})),
    };
    const chargesService: any = { accumulateEmployerCharges: jest.fn() };

    const service = new PayrollWorkflowService(
      prisma,
      {} as any,
      outbox,
      notifications,
      chargesService,
    );

    // 1. Refuse l'auto-approbation Maker-Checker par le même initiateur
    await expect(service.approvePaymentBatch('PRB-1', 'hr-1')).rejects.toThrow(
      ForbiddenException,
    );

    // 2. Exécution DAF directe d'un lot
    const batch = await service.createPaymentBatch(
      'sub-1',
      {
        period: '2026-12',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        treasuryAccountId: 'tr-1',
      },
      { id: 'daf-1', activeRole: UserRole.FINANCIAL_DIRECTOR },
    );

    expect(batch.status).toBe(PayrollBatchStatus.PAID);
    expect(tx.payrollRecord.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: PayrollStatus.PAID }),
      }),
    );
    expect(outboxCalls).toEqual(['PAYROLL_ENTRY', 'PAYROLL_BATCH_PAYMENT']);
    expect(tx.loanInstallment.update).toHaveBeenCalledTimes(1);
    expect(tx.salaryAdvanceLoan.update).toHaveBeenCalledTimes(1);
  });
});
