import { Prisma, PrismaClient, TaxKind, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { ID_PREFIXES } from '../../src/common/constants/id-prefixes.const';
import { generateId } from '../../src/common/utils/generate-id.util';
import { SeedConfig } from './seed-config';

const BCRYPT_ROUNDS = 10;
const DOUALA_LATITUDE = 4.0511;
const DOUALA_LONGITUDE = 9.7679;

// Champs légaux à compléter dans Configuration → Filiale (aucune vraie donnée inventée).
const DOUALA = {
  subsidiaryName: 'CAAP Douala',
  code: 'DLA',
  legalName: 'CAAP Média SARL',
  brandName: 'CAAP Média',
  activityLine1: 'Imprimerie • Grand format • Signalétique',
  activityLine2: 'Communication visuelle',
  logoSvg: '',
  address: 'Douala, Cameroun',
  phone: '+237 000 000 000',
  email: 'contact.douala@caap.cm',
  documentEmail: 'contact.douala@caap.cm',
  niu: 'A COMPLETER',
  rccm: 'A COMPLETER',
  taxCenter: 'CIME Douala',
  taxRegime: 'REEL',
  bankName: 'Afriland First Bank',
  accountNumber: 'A COMPLETER',
  swiftCode: 'A COMPLETER',
  shareCapital: new Prisma.Decimal(0),
  isHeadquarter: true,
  latitude: DOUALA_LATITUDE,
  longitude: DOUALA_LONGITUDE,
  depositEnabled: true,
  defaultDepositPercent: new Prisma.Decimal(50),
};

/** Un compte par rôle à Douala, pour tester chaque espace de l'application. */
const DOUALA_STAFF: { userName: string; email: string; role: UserRole }[] = [
  {
    userName: 'Administrateur Douala',
    email: 'admin.douala@caap.cm',
    role: UserRole.ADMIN,
  },
  {
    userName: 'Commercial Douala',
    email: 'commercial.douala@caap.cm',
    role: UserRole.COMMERCIAL,
  },
  {
    userName: 'Caissier Douala',
    email: 'caissier.douala@caap.cm',
    role: UserRole.CAISSIER,
  },
  {
    userName: 'Responsable Achats Douala',
    email: 'achats.douala@caap.cm',
    role: UserRole.PURCHASING_MANAGER,
  },
  {
    userName: 'Directeur Financier Douala',
    email: 'finance.douala@caap.cm',
    role: UserRole.FINANCIAL_DIRECTOR,
  },
  {
    userName: 'Secrétaire Douala',
    email: 'secretariat.douala@caap.cm',
    role: UserRole.SECRETARY,
  },
  {
    userName: 'Responsable RH Douala',
    email: 'rh.douala@caap.cm',
    role: UserRole.HR_MANAGER,
  },
  {
    userName: 'Responsable Pré-embauche Douala',
    email: 'preembauche.douala@caap.cm',
    role: UserRole.PRE_HIRE_MANAGER,
  },
  {
    userName: 'Directeur Production Douala',
    email: 'production.douala@caap.cm',
    role: UserRole.PRODUCTION_DIRECTOR,
  },
];

// Jours fériés légaux à date fixe ; les fêtes mobiles se saisissent chaque année.
const FIXED_HOLIDAYS = [
  { month: 1, day: 1, name: 'Jour de l’An' },
  { month: 2, day: 11, name: 'Fête de la Jeunesse' },
  { month: 5, day: 1, name: 'Fête du Travail' },
  { month: 5, day: 20, name: 'Fête Nationale' },
  { month: 8, day: 15, name: 'Assomption' },
  { month: 12, day: 25, name: 'Noël' },
];

export async function seedOrganization(
  prisma: PrismaClient,
  config: SeedConfig,
) {
  const subsidiaryId = generateId(ID_PREFIXES.SUBSIDIARY);
  await prisma.subsidiary.create({ data: { id: subsidiaryId, ...DOUALA } });
  await prisma.subsidiaryTaxSetting.createMany({
    data: Object.values(TaxKind).map((kind) => ({
      subsidiaryId,
      kind,
      isEnabled: true,
    })),
  });
  await seedHolidays(prisma, subsidiaryId);
  const users = await seedUsers(prisma, subsidiaryId, config);
  return { subsidiaryId, ...users };
}

async function seedHolidays(prisma: PrismaClient, subsidiaryId: string) {
  const year = new Date().getFullYear();
  await prisma.subsidiaryHoliday.createMany({
    data: [year, year + 1].flatMap((y) =>
      FIXED_HOLIDAYS.map((h) => ({
        subsidiaryId,
        name: h.name,
        date: new Date(Date.UTC(y, h.month - 1, h.day)),
      })),
    ),
  });
}

async function seedUsers(
  prisma: PrismaClient,
  subsidiaryId: string,
  config: SeedConfig,
) {
  const passwordHash = await bcrypt.hash(config.defaultPassword, BCRYPT_ROUNDS);
  const accounts = [
    {
      userName: 'Super Administrateur',
      email: config.superAdminEmail,
      role: UserRole.SUPER_ADMIN,
    },
    ...DOUALA_STAFF,
  ];
  const ids = new Map<UserRole, string>();
  for (const account of accounts) {
    const id = generateId(ID_PREFIXES.USER);
    await prisma.user.create({
      data: {
        id,
        userName: account.userName,
        email: account.email,
        passwordHash,
        subsidiaryId,
        userRole: account.role,
        activeRole: account.role,
      },
    });
    ids.set(account.role, id);
  }
  return {
    adminId: ids.get(UserRole.ADMIN),
    cashierId: ids.get(UserRole.CAISSIER),
    accounts: accounts.map((a) => ({ email: a.email, role: a.role })),
  };
}
