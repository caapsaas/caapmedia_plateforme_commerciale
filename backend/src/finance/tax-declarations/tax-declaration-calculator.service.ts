import { Injectable } from '@nestjs/common';
import {
  JournalEntryStatus,
  PayrollChargePaymentStatus,
  Prisma,
  TaxDeclarationStatus,
  TaxDeclarationType,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  declarationDueDate,
  PAYROLL_CHARGE_TYPES,
  payrollDeclarationAmount,
  settleVat,
} from './declaration-rules';

const VAT_COLLECTED_PREFIX = '4431';
const VAT_DEDUCTIBLE_PREFIXES = ['4451', '4452'];
const OPENING_JOURNAL_CODE = 'AN';
// Les règlements de TVA soldent 4431/445 : ils ne font pas partie du mois déclaré.
const SETTLEMENT_SOURCE = 'TAX_DECLARATION_PAYMENT';

const periodKey = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, '0')}`;

@Injectable()
export class TaxDeclarationCalculatorService {
  constructor(private readonly prisma: PrismaService) {}

  /** (Re)calcule les cinq déclarations du mois ; une déclaration déjà engagée reste figée. */
  async computeMonth(subsidiaryId: string, year: number, month: number) {
    const charges = await this.prisma.payrollChargePayment.findMany({
      where: {
        subsidiaryId,
        month: periodKey(year, month),
        status: { not: PayrollChargePaymentStatus.PAID },
      },
      select: { chargeType: true, grossAmount: true, paidAmount: true },
    });
    const remaining = charges.map((charge) => ({
      chargeType: charge.chargeType,
      grossAmount: Number(charge.grossAmount) - Number(charge.paidAmount),
    }));
    const payrollTypes = Object.keys(
      PAYROLL_CHARGE_TYPES,
    ) as TaxDeclarationType[];
    for (const type of payrollTypes) {
      const amount = payrollDeclarationAmount(type, remaining);
      await this.upsert(subsidiaryId, type, year, month, {
        calculatedAmount: amount,
        taxableBase: amount,
      });
    }
    await this.computeVat(subsidiaryId, year, month);
    return this.prisma.taxDeclaration.findMany({
      where: { subsidiaryId, year, month },
      orderBy: { type: 'asc' },
    });
  }

  private async computeVat(subsidiaryId: string, year: number, month: number) {
    const [collected, deductible, previous] = await Promise.all([
      this.ledgerNet(subsidiaryId, year, month, [VAT_COLLECTED_PREFIX]),
      this.ledgerNet(subsidiaryId, year, month, VAT_DEDUCTIBLE_PREFIXES),
      this.prisma.taxDeclaration.findUnique({
        where: {
          subsidiaryId_type_year_month: {
            subsidiaryId,
            type: TaxDeclarationType.TVA_NETTE,
            ...(month === 1
              ? { year: year - 1, month: 12 }
              : { year, month: month - 1 }),
          },
        },
        select: { vatCreditCarriedForward: true },
      }),
    ]);
    const figures = {
      vatCollected: -collected,
      vatDeductible: deductible,
      creditBroughtForward: Number(previous?.vatCreditCarriedForward ?? 0),
    };
    const settlement = settleVat(figures);
    await this.upsert(subsidiaryId, TaxDeclarationType.TVA_NETTE, year, month, {
      vatCollected: figures.vatCollected,
      vatDeductible: figures.vatDeductible,
      vatCreditBroughtForward: figures.creditBroughtForward,
      vatCreditCarriedForward: settlement.creditCarriedForward,
      calculatedAmount: settlement.netDue,
      taxableBase: figures.vatCollected,
    });
  }

  /** Solde débit − crédit des comptes sur le mois (écritures validées). */
  private async ledgerNet(
    subsidiaryId: string,
    year: number,
    month: number,
    prefixes: string[],
  ): Promise<number> {
    const totals = await this.prisma.journalEntryLine.aggregate({
      where: {
        account: {
          OR: prefixes.map((prefix) => ({
            accountNumber: { startsWith: prefix },
          })),
        },
        journalEntry: {
          subsidiaryId,
          status: JournalEntryStatus.POSTED,
          entryDate: {
            gte: new Date(Date.UTC(year, month - 1, 1)),
            lt: new Date(Date.UTC(year, month, 1)),
          },
          journal: { code: { not: OPENING_JOURNAL_CODE } },
          OR: [
            { sourceType: null },
            { sourceType: { not: SETTLEMENT_SOURCE } },
          ],
        },
      },
      _sum: { debitAmount: true, creditAmount: true },
    });
    return (
      Number(totals._sum.debitAmount ?? 0) -
      Number(totals._sum.creditAmount ?? 0)
    );
  }

  private async upsert(
    subsidiaryId: string,
    type: TaxDeclarationType,
    year: number,
    month: number,
    amounts: Partial<Prisma.TaxDeclarationUncheckedCreateInput> & {
      calculatedAmount: number;
    },
  ): Promise<void> {
    const key = { subsidiaryId, type, year, month };
    const existing = await this.prisma.taxDeclaration.findUnique({
      where: { subsidiaryId_type_year_month: key },
      select: { declaredAt: true, paidAt: true },
    });
    // Une fois télédéclarée, la déclaration ne bouge plus (montant transmis).
    if (existing?.declaredAt || existing?.paidAt) return;
    const data = { ...amounts, totalDue: amounts.calculatedAmount };
    await this.prisma.taxDeclaration.upsert({
      where: { subsidiaryId_type_year_month: key },
      create: {
        ...key,
        ...data,
        status: TaxDeclarationStatus.CALCULATED,
        dueDate: declarationDueDate(type, year, month),
      },
      update: data,
    });
  }
}
