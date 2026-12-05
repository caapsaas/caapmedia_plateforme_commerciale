import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FiscalYear, JournalEntryStatus } from '@prisma/client';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import {
  AutomaticEntryLineInput,
  EntriesService,
} from '../entries/entries.service';
import { PeriodsService } from '../periods/periods.service';
import { ACCOUNTING_GLOBAL_SCOPE_ROLES } from '../shared/accounting-scope-roles.const';
import {
  AccountBalance,
  applyLines,
  buildAppropriationEntry,
  buildOpeningEntry,
  buildResultEntry,
} from './closing-plan';
import { CloseFiscalYearDto } from './dto/close-fiscal-year.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE_LENGTH = 10;
const OD_JOURNAL = 'JOD';
const OPENING_JOURNAL = 'AN';
const CLOSING_SOURCE = 'YEAR_END_CLOSING';

const classOf = (accountNumber: string) => Number(accountNumber.charAt(0));
const isoDate = (date: Date) => date.toISOString().slice(0, ISO_DATE_LENGTH);

@Injectable()
export class YearEndClosingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entries: EntriesService,
    private readonly periods: PeriodsService,
  ) {}

  /** Aperçu sans écriture : ce que la clôture passerait. */
  async preview(user: JwtUser, fiscalYearId: string, dto: CloseFiscalYearDto) {
    const fiscalYear = await this.loadOpenFiscalYear(user, fiscalYearId);
    return this.plan(fiscalYear, dto);
  }

  async close(user: JwtUser, fiscalYearId: string, dto: CloseFiscalYearDto) {
    const fiscalYear = await this.loadOpenFiscalYear(user, fiscalYearId);
    const plan = await this.plan(fiscalYear, dto);
    const nextYear = await this.getOrCreateNextYear(fiscalYear);
    const closingEntry = await this.book(
      fiscalYear,
      'CLOTURE',
      OD_JOURNAL,
      fiscalYear.endDate,
      'Détermination du résultat',
      plan.resultLines,
    );
    const appropriationEntry = await this.book(
      fiscalYear,
      'AFFECTATION',
      OD_JOURNAL,
      fiscalYear.endDate,
      'Affectation du résultat',
      plan.appropriationLines,
    );
    const openingEntry = await this.book(
      fiscalYear,
      'AN',
      OPENING_JOURNAL,
      nextYear.startDate,
      `À-nouveaux ${fiscalYear.name}`,
      plan.openingLines,
    );
    await this.prisma.$transaction([
      this.prisma.fiscalYear.update({
        where: { id: fiscalYear.id },
        data: {
          isClosed: true,
          isActive: false,
          closedAt: new Date(),
          closedById: user.id,
          closingEntryId: closingEntry?.id,
          appropriationEntryId: appropriationEntry?.id,
          openingEntryId: openingEntry?.id,
        },
      }),
      this.prisma.fiscalYear.update({
        where: { id: nextYear.id },
        data: { carriedForwardFromId: fiscalYear.id },
      }),
    ]);
    return { ...plan, nextFiscalYearId: nextYear.id };
  }

  private async plan(fiscalYear: FiscalYear, dto: CloseFiscalYearDto) {
    const balances = await this.loadBalances(fiscalYear.id);
    const { result, lines: resultLines } = buildResultEntry(balances);
    let appropriationLines: AutomaticEntryLineInput[];
    try {
      appropriationLines = buildAppropriationEntry(result, {
        legalReserve: dto.legalReserve ?? 0,
        dividends: dto.dividends ?? 0,
      });
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const afterClosing = applyLines(
      balances,
      [...resultLines, ...appropriationLines],
      classOf,
    );
    const openingLines = buildOpeningEntry(afterClosing);
    return { result, resultLines, appropriationLines, openingLines };
  }

  private async loadOpenFiscalYear(user: JwtUser, id: string) {
    const fiscalYear = await this.prisma.fiscalYear.findUnique({
      where: { id },
    });
    if (!fiscalYear) throw new NotFoundException('Exercice introuvable.');
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    assertSubsidiaryAccess(fiscalYear.subsidiaryId, ctx);
    if (fiscalYear.isClosed) {
      throw new BadRequestException('Cet exercice est déjà clôturé.');
    }
    const drafts = await this.prisma.journalEntry.count({
      where: { fiscalYearId: id, status: JournalEntryStatus.DRAFT },
    });
    if (drafts > 0) {
      throw new BadRequestException(
        `Impossible de clôturer : ${drafts} écriture(s) encore en brouillon.`,
      );
    }
    return fiscalYear;
  }

  private async loadBalances(fiscalYearId: string): Promise<AccountBalance[]> {
    const sums = await this.prisma.journalEntryLine.groupBy({
      by: ['accountId'],
      where: {
        journalEntry: { fiscalYearId, status: JournalEntryStatus.POSTED },
      },
      _sum: { debitAmount: true, creditAmount: true },
    });
    const accounts = await this.prisma.accountingAccount.findMany({
      where: { id: { in: sums.map((row) => row.accountId) } },
      select: { id: true, accountNumber: true, class: true },
    });
    const byId = new Map(accounts.map((account) => [account.id, account]));
    return sums.flatMap((row) => {
      const account = byId.get(row.accountId);
      if (!account) return [];
      return [
        {
          accountNumber: account.accountNumber,
          accountClass: account.class ?? classOf(account.accountNumber),
          balance:
            Number(row._sum.debitAmount ?? 0) -
            Number(row._sum.creditAmount ?? 0),
        },
      ];
    });
  }

  private async getOrCreateNextYear(fiscalYear: FiscalYear) {
    const nextStart = new Date(fiscalYear.endDate.getTime() + DAY_MS);
    const existing = await this.prisma.fiscalYear.findFirst({
      where: {
        subsidiaryId: fiscalYear.subsidiaryId,
        startDate: { lte: nextStart },
        endDate: { gte: nextStart },
      },
    });
    if (existing) return existing;
    const nextEnd = new Date(nextStart);
    nextEnd.setUTCFullYear(nextEnd.getUTCFullYear() + 1);
    return this.periods.create(
      {
        name: `Exercice ${nextStart.getUTCFullYear()}`,
        startDate: isoDate(nextStart),
        endDate: isoDate(new Date(nextEnd.getTime() - DAY_MS)),
      },
      fiscalYear.subsidiaryId,
    );
  }

  /**
   * Réouverture : la clôture, l'affectation et les à-nouveaux sont extournés à
   * leur propre date, pour que les soldes de l'exercice et du suivant
   * redeviennent ceux d'avant clôture.
   */
  async reopen(user: JwtUser, fiscalYearId: string) {
    const fiscalYear = await this.prisma.fiscalYear.findUnique({
      where: { id: fiscalYearId },
    });
    if (!fiscalYear) throw new NotFoundException('Exercice introuvable.');
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    assertSubsidiaryAccess(fiscalYear.subsidiaryId, ctx);
    if (!fiscalYear.isClosed) {
      throw new BadRequestException('Cet exercice est déjà ouvert.');
    }
    await this.assertNextYearOpen(fiscalYear);
    const closingEntries = await this.prisma.journalEntry.findMany({
      where: {
        sourceType: CLOSING_SOURCE,
        sourceId: fiscalYear.id,
        status: JournalEntryStatus.POSTED,
        reversalOfEntryId: null,
        reversedByEntries: { none: {} },
      },
      include: { lines: true },
    });
    return this.prisma.$transaction(async (tx) => {
      for (const entry of closingEntries) {
        await this.entries.reversePostedEntry(
          tx,
          entry,
          user.id,
          true,
          entry.entryDate,
        );
      }
      return tx.fiscalYear.update({
        where: { id: fiscalYear.id },
        data: {
          isClosed: false,
          isActive: true,
          closedAt: null,
          closedById: null,
          closingEntryId: null,
          appropriationEntryId: null,
          openingEntryId: null,
        },
      });
    });
  }

  /** Les à-nouveaux à extourner vivent dans l'exercice suivant : il doit être ouvert. */
  private async assertNextYearOpen(fiscalYear: FiscalYear) {
    const nextStart = new Date(fiscalYear.endDate.getTime() + DAY_MS);
    const nextYear = await this.prisma.fiscalYear.findFirst({
      where: {
        subsidiaryId: fiscalYear.subsidiaryId,
        startDate: { lte: nextStart },
        endDate: { gte: nextStart },
      },
      select: { isClosed: true, name: true },
    });
    if (nextYear?.isClosed) {
      throw new BadRequestException(
        `Rouvrez d'abord l'exercice suivant (${nextYear.name}).`,
      );
    }
  }

  /**
   * Référence stable par clôture : relancer une clôture interrompue ne double
   * rien, et une clôture refaite après réouverture prend la génération suivante.
   */
  private async closingReference(fiscalYear: FiscalYear, kind: string) {
    const base = `${kind}-${fiscalYear.id}`;
    const reopenings = await this.prisma.journalEntry.count({
      where: {
        sourceType: CLOSING_SOURCE,
        sourceId: fiscalYear.id,
        entryNumber: { startsWith: base },
        reversedByEntries: { some: {} },
      },
    });
    return reopenings === 0 ? base : `${base}-${reopenings + 1}`;
  }

  private async book(
    fiscalYear: FiscalYear,
    kind: string,
    journalCode: string,
    date: Date,
    description: string,
    lines: AutomaticEntryLineInput[],
  ) {
    if (!lines.length) return undefined;
    return this.entries.createAutomaticEntry({
      date,
      reference: await this.closingReference(fiscalYear, kind),
      description,
      journalCode,
      subsidiaryId: fiscalYear.subsidiaryId,
      sourceType: CLOSING_SOURCE,
      sourceId: fiscalYear.id,
      lines,
    });
  }
}
