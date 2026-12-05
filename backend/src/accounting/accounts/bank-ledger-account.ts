import { AccountType, Prisma } from '@prisma/client';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';

const BANK_PARENT_ACCOUNT = '521000';
// 5211NN : 521100 reste au compte de préfinancement, les banques partent de 521101.
const BANK_SUB_ACCOUNT_PREFIX = '5211';
const FIRST_BANK_SEQUENCE = 1;
const MAX_BANK_SEQUENCE = 99;

type Db = Prisma.TransactionClient;

/**
 * Sous-compte 521 propre à un compte bancaire de trésorerie, créé à la
 * demande : les écritures et le rapprochement d'une banque ne se mélangent
 * plus avec celles des autres. Renvoie null pour un compte non bancaire.
 */
export async function ensureBankLedgerAccount(
  db: Db,
  treasuryAccountId: string,
): Promise<string | null> {
  const treasury = await db.treasuryAccount.findUnique({
    where: { id: treasuryAccountId },
    select: { accountType: true, accountCode: true, accountName: true },
  });
  if (!treasury || treasury.accountType !== AccountType.BANQUE) return null;
  if (treasury.accountCode) return treasury.accountCode;

  const accountNumber = await nextBankAccountNumber(db);
  const parent = await db.accountingAccount.findUnique({
    where: { accountNumber: BANK_PARENT_ACCOUNT },
    select: { id: true },
  });
  await db.accountingAccount.create({
    data: {
      id: generateId(ID_PREFIXES.ACCOUNTINGACCOUNT),
      accountNumber,
      accountName: `Banque — ${treasury.accountName}`.slice(0, 255),
      accountType: 'ASSET',
      class: 5,
      parentAccountId: parent?.id,
      isReconcilable: true,
    },
  });
  // Garde `accountCode: null` : si un appel concurrent a déjà attribué un
  // compte, on garde le sien plutôt que de l'écraser.
  const { count } = await db.treasuryAccount.updateMany({
    where: { id: treasuryAccountId, accountCode: null },
    data: { accountCode: accountNumber },
  });
  if (count === 1) return accountNumber;
  const winner = await db.treasuryAccount.findUniqueOrThrow({
    where: { id: treasuryAccountId },
    select: { accountCode: true },
  });
  return winner.accountCode;
}

async function nextBankAccountNumber(db: Db): Promise<string> {
  const existing = await db.accountingAccount.findMany({
    where: { accountNumber: { startsWith: BANK_SUB_ACCOUNT_PREFIX } },
    select: { accountNumber: true },
  });
  const used = new Set(existing.map((a) => a.accountNumber));
  for (let seq = FIRST_BANK_SEQUENCE; seq <= MAX_BANK_SEQUENCE; seq++) {
    const candidate = `${BANK_SUB_ACCOUNT_PREFIX}${String(seq).padStart(2, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
  throw new Error('Plus de numéro libre pour un sous-compte bancaire 5211NN.');
}
