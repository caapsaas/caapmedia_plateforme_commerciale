import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  BankReconciliation,
  BankReconciliationStatus,
  JournalEntryStatus,
  Prisma,
} from '@prisma/client';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
  withSubsidiaryScope,
} from 'src/common/utils/subsidiary-scope';
import { MappingsService } from '../accounts/mappings.service';
import { ensureBankLedgerAccount } from '../accounts/bank-ledger-account';
import { ACCOUNTING_GLOBAL_SCOPE_ROLES } from '../shared/accounting-scope-roles.const';
import {
  AddStatementLinesDto,
  CreateBankReconciliationDto,
  MatchStatementLineDto,
} from './dto/bank-reconciliation.dto';
import {
  RECONCILIATION_TOLERANCE,
  summarizeReconciliation,
} from './reconciliation-summary';

const DEFAULT_BANK_ACCOUNT = '521000';
const LIST_PAGE_SIZE = 50;

@Injectable()
export class BankReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mappings: MappingsService,
  ) {}

  async list(user: JwtUser, treasuryAccountId?: string) {
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    return this.prisma.bankReconciliation.findMany({
      where: withSubsidiaryScope(
        treasuryAccountId ? { treasuryAccountId } : {},
        ctx,
      ),
      include: { treasuryAccount: { select: { accountName: true } } },
      orderBy: { periodEnd: 'desc' },
      take: LIST_PAGE_SIZE,
    });
  }

  async create(user: JwtUser, dto: CreateBankReconciliationDto) {
    const treasury = await this.prisma.treasuryAccount.findUnique({
      where: { id: dto.treasuryAccountId },
    });
    if (!treasury) throw new NotFoundException('Compte bancaire introuvable.');
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    assertSubsidiaryAccess(treasury.subsidiaryId, ctx);
    if (treasury.accountType !== AccountType.BANQUE) {
      throw new BadRequestException('Seul un compte bancaire se rapproche.');
    }
    await ensureBankLedgerAccount(this.prisma, treasury.id);
    const periodStart = new Date(dto.periodStart);
    const periodEnd = new Date(dto.periodEnd);
    if (periodEnd < periodStart) {
      throw new BadRequestException('La fin de période précède son début.');
    }
    return this.prisma.bankReconciliation.create({
      data: {
        subsidiaryId: treasury.subsidiaryId,
        treasuryAccountId: treasury.id,
        periodStart,
        periodEnd,
        statementOpeningBalance: dto.statementOpeningBalance,
        statementClosingBalance: dto.statementClosingBalance,
        createdById: user.id,
      },
    });
  }

  async addStatementLines(
    user: JwtUser,
    id: string,
    dto: AddStatementLinesDto,
  ) {
    await this.loadDraft(user, id);
    await this.prisma.bankStatementLine.createMany({
      data: dto.lines.map((line) => ({
        reconciliationId: id,
        operationDate: new Date(line.operationDate),
        label: line.label,
        reference: line.reference,
        amount: line.amount,
      })),
    });
    return this.getWorkspace(user, id);
  }

  async removeStatementLine(user: JwtUser, id: string, lineId: string) {
    await this.loadDraft(user, id);
    // Les lignes d'écriture pointées repassent à « non rapprochées » (SetNull).
    await this.prisma.journalEntryLine.updateMany({
      where: { bankStatementLineId: lineId },
      data: { reconciledAt: null },
    });
    await this.prisma.bankStatementLine.deleteMany({
      where: { id: lineId, reconciliationId: id },
    });
    return this.getWorkspace(user, id);
  }

  async match(user: JwtUser, id: string, dto: MatchStatementLineDto) {
    const reconciliation = await this.loadDraft(user, id);
    const statementLine = await this.prisma.bankStatementLine.findFirst({
      where: { id: dto.statementLineId, reconciliationId: id },
      include: { matchedLines: { select: { id: true } } },
    });
    if (!statementLine)
      throw new NotFoundException('Ligne de relevé introuvable.');
    if (statementLine.matchedLines.length) {
      throw new ConflictException('Cette ligne de relevé est déjà pointée.');
    }
    const where = await this.bookLinesWhere(reconciliation);
    const entryLines = await this.prisma.journalEntryLine.findMany({
      where: {
        ...where,
        id: { in: dto.entryLineIds },
        bankStatementLineId: null,
      },
    });
    if (entryLines.length !== dto.entryLineIds.length) {
      throw new BadRequestException(
        'Écriture introuvable, déjà pointée ou hors du compte de banque.',
      );
    }
    this.assertSameAmount(entryLines, Number(statementLine.amount));
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.journalEntryLine.updateMany({
        where: { id: { in: dto.entryLineIds }, bankStatementLineId: null },
        data: {
          bankStatementLineId: statementLine.id,
          reconciledAt: new Date(),
        },
      });
      // Garde anti-course : une écriture a été pointée par une autre session.
      if (count !== dto.entryLineIds.length) {
        throw new ConflictException('Une des écritures vient d’être pointée.');
      }
    });
    return this.getWorkspace(user, id);
  }

  async unmatch(user: JwtUser, id: string, statementLineId: string) {
    await this.loadDraft(user, id);
    await this.prisma.journalEntryLine.updateMany({
      where: {
        bankStatementLineId: statementLineId,
        bankStatementLine: { reconciliationId: id },
      },
      data: { bankStatementLineId: null, reconciledAt: null },
    });
    return this.getWorkspace(user, id);
  }

  async complete(user: JwtUser, id: string) {
    await this.loadDraft(user, id);
    const workspace = await this.getWorkspace(user, id);
    if (!workspace.summary.isBalanced) {
      throw new BadRequestException(
        `Rapprochement non équilibré (écart ${workspace.summary.difference.toFixed(2)}).`,
      );
    }
    return this.prisma.bankReconciliation.update({
      where: { id },
      data: {
        status: BankReconciliationStatus.COMPLETED,
        completedById: user.id,
        completedAt: new Date(),
      },
    });
  }

  async getWorkspace(user: JwtUser, id: string) {
    const reconciliation = await this.load(user, id);
    const statementLines = await this.prisma.bankStatementLine.findMany({
      where: { reconciliationId: id },
      include: { matchedLines: { select: { id: true } } },
      orderBy: { operationDate: 'asc' },
    });
    const where = await this.bookLinesWhere(reconciliation);
    const [bookTotals, unmatchedBookLines] = await Promise.all([
      this.prisma.journalEntryLine.aggregate({
        where,
        _sum: { debitAmount: true, creditAmount: true },
      }),
      this.prisma.journalEntryLine.findMany({
        where: { ...where, bankStatementLineId: null },
        include: {
          journalEntry: {
            select: {
              entryDate: true,
              sequentialNumber: true,
              description: true,
            },
          },
        },
        orderBy: { journalEntry: { entryDate: 'asc' } },
      }),
    ]);
    const summary = summarizeReconciliation({
      bookBalance:
        Number(bookTotals._sum.debitAmount ?? 0) -
        Number(bookTotals._sum.creditAmount ?? 0),
      unmatchedBookAmounts: unmatchedBookLines.map(
        (line) => Number(line.debitAmount) - Number(line.creditAmount),
      ),
      unmatchedStatementAmounts: statementLines
        .filter((line) => !line.matchedLines.length)
        .map((line) => Number(line.amount)),
      statementOpeningBalance: Number(reconciliation.statementOpeningBalance),
      statementClosingBalance: Number(reconciliation.statementClosingBalance),
      statementAmounts: statementLines.map((line) => Number(line.amount)),
    });
    return { reconciliation, statementLines, unmatchedBookLines, summary };
  }

  private async load(user: JwtUser, id: string) {
    const reconciliation = await this.prisma.bankReconciliation.findUnique({
      where: { id },
      include: {
        treasuryAccount: { select: { accountName: true, accountCode: true } },
      },
    });
    if (!reconciliation)
      throw new NotFoundException('Rapprochement introuvable.');
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    assertSubsidiaryAccess(reconciliation.subsidiaryId, ctx);
    return reconciliation;
  }

  private async loadDraft(user: JwtUser, id: string) {
    const reconciliation = await this.load(user, id);
    if (reconciliation.status !== BankReconciliationStatus.DRAFT) {
      throw new ConflictException('Ce rapprochement est déjà clôturé.');
    }
    return reconciliation;
  }

  /** Lignes validées du compte de banque de la filiale jusqu'à la fin de période. */
  private async bookLinesWhere(
    reconciliation: BankReconciliation & {
      treasuryAccount: { accountCode: string | null };
    },
  ): Promise<Prisma.JournalEntryLineWhereInput> {
    const mappings = await this.mappings.getMap();
    const accountNumber =
      reconciliation.treasuryAccount.accountCode ??
      mappings['BANK_ACCOUNT'] ??
      DEFAULT_BANK_ACCOUNT;
    return {
      account: { accountNumber },
      journalEntry: {
        subsidiaryId: reconciliation.subsidiaryId,
        status: JournalEntryStatus.POSTED,
        entryDate: { lte: reconciliation.periodEnd },
      },
    };
  }

  private assertSameAmount(
    entryLines: { debitAmount: Prisma.Decimal; creditAmount: Prisma.Decimal }[],
    statementAmount: number,
  ): void {
    const bookAmount = entryLines.reduce(
      (total, line) =>
        total + Number(line.debitAmount) - Number(line.creditAmount),
      0,
    );
    if (Math.abs(bookAmount - statementAmount) >= RECONCILIATION_TOLERANCE) {
      throw new BadRequestException(
        `Montants différents : relevé ${statementAmount.toFixed(2)}, écritures ${bookAmount.toFixed(2)}.`,
      );
    }
  }
}
