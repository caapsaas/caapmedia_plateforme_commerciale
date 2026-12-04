import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JournalEntryStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import { ACCOUNTING_GLOBAL_SCOPE_ROLES } from '../shared/accounting-scope-roles.const';
import { buildAgedBalance, OpenLine } from './aged-balance';
import {
  AgedBalanceQueryDto,
  LetterLinesDto,
  OpenItemsQueryDto,
  UnletterDto,
} from './dto/lettrage.dto';

const BALANCE_TOLERANCE = 0.01;
const DEFAULT_PAGE_SIZE = 50;
const CODE_SUFFIX_BYTES = 2;
const UNASSIGNED_THIRD_PARTY = 'Tiers non identifié';

type LineToLetter = Prisma.JournalEntryLineGetPayload<{
  include: {
    account: { select: { isReconcilable: true } };
    journalEntry: { select: { subsidiaryId: true; status: true } };
  };
}>;

@Injectable()
export class LettrageService {
  constructor(private readonly prisma: PrismaService) {}

  async letter(user: JwtUser, dto: LetterLinesDto) {
    const lineIds = [...new Set(dto.lineIds)];
    const lines = await this.prisma.journalEntryLine.findMany({
      where: { id: { in: lineIds } },
      include: {
        account: { select: { isReconcilable: true } },
        journalEntry: { select: { subsidiaryId: true, status: true } },
      },
    });
    if (lines.length !== lineIds.length) {
      throw new NotFoundException('Ligne d’écriture introuvable.');
    }
    this.assertLetterable(user, lines);
    const lettrageCode = this.newLettrageCode();
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.journalEntryLine.updateMany({
        where: { id: { in: lineIds }, lettrageCode: null },
        data: { lettrageCode, letteredAt: new Date(), letteredById: user.id },
      });
      // Garde anti-course : une autre session a lettré une ligne entre-temps.
      if (count !== lineIds.length) {
        throw new ConflictException('Une des lignes vient d’être lettrée.');
      }
    });
    return { lettrageCode, lineCount: lineIds.length };
  }

  async unletter(user: JwtUser, dto: UnletterDto) {
    const lines = await this.prisma.journalEntryLine.findMany({
      where: { accountId: dto.accountId, lettrageCode: dto.lettrageCode },
      select: { id: true, journalEntry: { select: { subsidiaryId: true } } },
    });
    if (!lines.length) throw new NotFoundException('Lettrage introuvable.');
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    lines.forEach((line) =>
      assertSubsidiaryAccess(line.journalEntry.subsidiaryId, ctx),
    );
    const { count } = await this.prisma.journalEntryLine.updateMany({
      where: { id: { in: lines.map((line) => line.id) } },
      data: { lettrageCode: null, letteredAt: null, letteredById: null },
    });
    return { lineCount: count };
  }

  async getOpenItems(user: JwtUser, query: OpenItemsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const where = this.openLinesWhere(
      user,
      query.accountPrefix,
      query.subsidiaryId,
    );
    if (query.thirdPartyId) where.thirdPartyId = query.thirdPartyId;
    const [total, lines] = await this.prisma.$transaction([
      this.prisma.journalEntryLine.count({ where }),
      this.prisma.journalEntryLine.findMany({
        where,
        include: {
          account: { select: { accountNumber: true, accountName: true } },
          journalEntry: {
            select: {
              entryDate: true,
              sequentialNumber: true,
              description: true,
              subsidiaryId: true,
            },
          },
        },
        orderBy: { journalEntry: { entryDate: 'asc' } },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return { data: lines, meta: { total, page, limit } };
  }

  async getAgedBalance(user: JwtUser, query: AgedBalanceQueryDto) {
    const asOf = query.asOf ? new Date(query.asOf) : new Date();
    const where = this.openLinesWhere(
      user,
      query.accountPrefix,
      query.subsidiaryId,
      asOf,
    );
    const lines = await this.prisma.journalEntryLine.findMany({
      where,
      select: {
        debitAmount: true,
        creditAmount: true,
        thirdPartyId: true,
        thirdPartyName: true,
        account: { select: { accountNumber: true, accountName: true } },
        journalEntry: { select: { entryDate: true } },
      },
    });
    const openLines: OpenLine[] = lines.map((line) => ({
      entryDate: line.journalEntry.entryDate,
      debitAmount: Number(line.debitAmount),
      creditAmount: Number(line.creditAmount),
      // Sans tiers renseigné, on agrège par compte auxiliaire.
      thirdPartyKey: line.thirdPartyId ?? line.account.accountNumber,
      thirdPartyName:
        line.thirdPartyName ??
        line.account.accountName ??
        UNASSIGNED_THIRD_PARTY,
    }));
    return { asOf, rows: buildAgedBalance(openLines, asOf) };
  }

  private openLinesWhere(
    user: JwtUser,
    accountPrefix: string,
    requestedSubsidiaryId?: string,
    asOf?: Date,
  ): Prisma.JournalEntryLineWhereInput {
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    const subsidiaryId = resolveEffectiveSubsidiaryId(
      ctx,
      requestedSubsidiaryId,
    );
    return {
      lettrageCode: null,
      account: { accountNumber: { startsWith: accountPrefix } },
      journalEntry: {
        status: JournalEntryStatus.POSTED,
        ...(subsidiaryId ? { subsidiaryId } : {}),
        ...(asOf ? { entryDate: { lte: asOf } } : {}),
      },
    };
  }

  private assertLetterable(user: JwtUser, lines: LineToLetter[]): void {
    const ctx = resolveScopeContext(user, ACCOUNTING_GLOBAL_SCOPE_ROLES);
    const [first] = lines;
    if (!first) throw new BadRequestException('Aucune ligne à lettrer.');
    for (const line of lines) {
      assertSubsidiaryAccess(line.journalEntry.subsidiaryId, ctx);
      this.assertLineEligible(line, first);
    }
    const balance = lines.reduce(
      (sum, line) => sum + Number(line.debitAmount) - Number(line.creditAmount),
      0,
    );
    if (Math.abs(balance) > BALANCE_TOLERANCE) {
      throw new BadRequestException(
        `Lettrage impossible : les lignes ne se soldent pas (écart ${balance.toFixed(2)}).`,
      );
    }
  }

  private assertLineEligible(line: LineToLetter, first: LineToLetter): void {
    if (line.accountId !== first.accountId) {
      throw new BadRequestException(
        'Toutes les lignes doivent porter sur le même compte.',
      );
    }
    if (line.journalEntry.subsidiaryId !== first.journalEntry.subsidiaryId) {
      throw new BadRequestException(
        'Toutes les lignes doivent appartenir à la même filiale.',
      );
    }
    if (!line.account.isReconcilable) {
      throw new BadRequestException('Ce compte n’est pas lettrable.');
    }
    if (line.journalEntry.status !== JournalEntryStatus.POSTED) {
      throw new BadRequestException(
        'Seules les écritures validées peuvent être lettrées.',
      );
    }
    if (line.lettrageCode) {
      throw new ConflictException(`Ligne déjà lettrée (${line.lettrageCode}).`);
    }
  }

  private newLettrageCode(): string {
    const stamp = Date.now().toString(36).toUpperCase();
    const suffix = randomBytes(CODE_SUFFIX_BYTES).toString('hex').toUpperCase();
    return `L${stamp}${suffix}`;
  }
}
