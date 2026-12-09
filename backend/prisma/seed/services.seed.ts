import { NestFactory } from '@nestjs/core';
import { AccountType, PrismaClient, UserRole } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { AccountsService } from '../../src/accounting/accounts/accounts.service';
import { MappingsService } from '../../src/accounting/accounts/mappings.service';
import { JournalsService } from '../../src/accounting/journals/journals.service';
import { PeriodsService } from '../../src/accounting/periods/periods.service';
import type { JwtUser } from '../../src/common/auth/jwt/jwt-user.interface';
import { PayrollConfigurationService } from '../../src/configuration/services/payroll-configuration.service';
import { TreasuryService } from '../../src/finance/treasury/treasury.service';
import { RaciService } from '../../src/raci/raci.service';

const CURRENCY = 'XAF';

interface ServicesContext {
  subsidiaryId: string;
  adminId: string;
  cashierId: string;
}

/**
 * Paramétrages qui ont déjà leur logique métier dans les services : on les
 * appelle plutôt que de dupliquer leurs règles (plan SYSCOHADA, journaux,
 * correspondances comptables, paie, exercice, trésorerie, modèles RACI).
 */
export async function seedThroughServices(
  prisma: PrismaClient,
  ctx: ServicesContext,
) {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    await app.get(AccountsService).seedSyscohada();
    await app.get(JournalsService).seedDefaultJournals();
    await app.get(MappingsService).seedDefaultMappings();
    await app.get(RaciService).ensureDefaultTemplates();
    await app
      .get(PayrollConfigurationService)
      .getOrCreateBySubsidiary(ctx.subsidiaryId);
    await seedFiscalYear(app.get(PeriodsService), ctx.subsidiaryId);
    await seedTreasury(prisma, app.get(TreasuryService), ctx);
  } finally {
    await app.close();
  }
}

async function seedFiscalYear(periods: PeriodsService, subsidiaryId: string) {
  const year = new Date().getFullYear();
  await periods.create(
    {
      name: `Exercice ${year}`,
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
    },
    subsidiaryId,
  );
}

async function seedTreasury(
  prisma: PrismaClient,
  treasury: TreasuryService,
  ctx: ServicesContext,
) {
  const admin: JwtUser = {
    id: ctx.adminId,
    email: '',
    role: UserRole.ADMIN,
    roles: [UserRole.ADMIN],
    activeRole: UserRole.ADMIN,
    subsidiaryId: ctx.subsidiaryId,
  };
  const bank = await prisma.bank.findFirstOrThrow({ orderBy: { name: 'asc' } });
  const accounts = [
    {
      accountName: 'Banque principale Douala',
      accountType: AccountType.BANQUE,
      bankId: bank.id,
    },
    {
      accountName: 'Caisse comptoir Douala',
      accountType: AccountType.CASH_REGISTER,
      cashierId: ctx.cashierId,
    },
    { accountName: 'Coffre Douala', accountType: AccountType.SAFE },
    {
      accountName: 'Caisse de dépenses Douala',
      accountType: AccountType.EXPENSE_BOX,
    },
  ];
  for (const account of accounts) {
    await treasury.createAccount(
      { ...account, currency: CURRENCY, initialBalance: 0 },
      admin,
    );
  }
}
