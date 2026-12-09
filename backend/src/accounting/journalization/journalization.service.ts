import { Injectable } from '@nestjs/common';
import { AccountType, ExpenseCategory } from '@prisma/client';
import { EntriesService } from '../entries/entries.service';
import { PeriodsService } from '../periods/periods.service';
import { MappingsService } from '../accounts/mappings.service';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { DEFAULT_VAT_WHERE } from '../../ecommerce/taxes/tax-settings';
import type { ThirdPartyRef } from '../outbox/accounting-outbox.service';
import { ensureBankLedgerAccount } from '../accounts/bank-ledger-account';
import { automaticEntryReference } from './entry-reference';

export type OperationSource =
  | 'TREASURY_INCOME'
  | 'TREASURY_EXPENSE'
  | 'TREASURY_TRANSFER'
  | 'SALE_PAID'
  | 'CUSTOMER_CREDIT_NOTE'
  | 'EXPENSE_RECORD'
  | 'EXPENSE_RECORD_PAYMENT'
  | 'SUPPLIER_DEBT_PAYMENT'
  | 'SUPPLIER_CREDIT_NOTE'
  | 'CASH_REMITTANCE_WITH_DISCREPANCY'
  | 'PREFINANCEMENT_USAGE'
  | 'EXTERNAL_TRANSACTION'
  | 'TRANSACTION_REVERSAL'
  | 'LONG_TERM_DEBT_RECEIPT'
  | 'FIXED_ASSET_ACQUISITION'
  | 'PAYROLL_ACCRUAL'
  | 'PAYROLL_CHARGE_PAYMENT'
  | 'BONUS_PAYMENT'
  | 'PURCHASE_RECEIPT'
  | 'TAX_DECLARATION_PAYMENT'
  | 'SALARY_ADVANCE_DISBURSEMENT'
  | 'PAYROLL_BATCH_PAYMENT';

export interface JournalizationContext {
  subsidiaryId: string;
  userId: string;
  operationDate: Date;
  amount: number;
  description: string;
  sourceType: OperationSource;
  sourceId: string;
  // Données spécifiques selon l'opération
  accountType?: AccountType; // pour trésorerie : BANQUE ou CASH_REGISTER (source, pour un virement)
  destinationAccountType?: AccountType; // virement inter-comptes (TREASURY_TRANSFER)
  expenseCategory?: ExpenseCategory; // pour dépenses : catégorie SYSCOHADA
  withTva?: boolean; // inclure TVA dans l'écriture
  taxAmount?: number; // TVA réellement facturée (absente = aucune TVA)
  vatDeductible?: boolean; // achat / dépense : TVA récupérable (filiale assujettie)
  airAmount?: number; // vente / avoir : acompte impôt sur revenu retenu à la source
  tvaRetainedAmount?: number; // vente / avoir : TVA retenue à la source
  feesAmount?: number; // frais bancaires / opérateur retenus sur encaissement différé
  declaredAmount?: number; // remise de caisse avec écart : montant déclaré caisse
  receivedAmount?: number; // remise de caisse avec écart : montant compté coffre
  externalType?: string; // INVESTMENT, INVESTMENT_RETURN, LOAN, DONATION
  reversedSourceType?: OperationSource; // pour contre-passation générique
  reversedSourceId?: string;
  payroll?: PayrollBreakdown; // engagement de paie : détail de la fiche
  chargeType?: string; // paiement de charge : CNPS, IRPP, CAC, CFC, FNE, SALAIRE_*
  vatCollected?: number; // déclaration TVA : TVA collectée du mois soldée
  deductibleUsed?: number; // déclaration TVA : TVA déductible imputée
  penaltyAmount?: number; // déclaration : pénalité de retard payée
  thirdParty?: ThirdPartyRef; // client/fournisseur, reporté sur les lignes 411/401
  bankAccountCode?: string; // sous-compte 5211NN de la banque source
  destinationBankAccountCode?: string; // sous-compte 5211NN de la banque destination (virement)
  treasuryAccountId?: string; // compte payeur choisi (déclaration, charge soldée par déclaration)
}

export interface PayrollBreakdown {
  grossSalary: number;
  netSalary: number;
  cnpsEmployee: number;
  cnpsEmployer: number;
  cfcEmployee: number;
  cfcEmployer: number;
  irpp: number;
  cac: number;
  fne: number;
  otherDeductions: number;
}

/**
 * Facture d'achat TTC : charge HT et TVA déductible si récupérable ; sinon la
 * TVA reste dans la charge (filiale non assujettie).
 */
function purchaseInvoiceLines(
  ctx: JournalizationContext,
  mappings: Record<string, string>,
  chargeAccount: string,
): BuiltLine[] {
  const deductibleVat = ctx.vatDeductible ? (ctx.taxAmount ?? 0) : 0;
  const lines: BuiltLine[] = [
    {
      accountNumber: chargeAccount,
      description: ctx.description,
      debitAmount: ctx.amount - deductibleVat,
      creditAmount: 0,
    },
  ];
  if (deductibleVat > 0) {
    lines.push({
      accountNumber: mappings['TVA_DEDUCTIBLE_ACHAT'] || '445100',
      description: 'TVA déductible sur achats',
      debitAmount: deductibleVat,
      creditAmount: 0,
    });
  }
  lines.push({
    accountNumber: mappings['PURCHASE_SUPPLIER'] || '401000',
    description: 'Dette fournisseur',
    debitAmount: 0,
    creditAmount: ctx.amount,
  });
  return lines;
}

/**
 * Règlement d'une déclaration : solde la TVA collectée contre la déductible,
 * paie le net et l'éventuelle pénalité de retard depuis la trésorerie.
 */
function declarationPaymentLines(
  ctx: JournalizationContext,
  mappings: Record<string, string>,
  treasuryAccount: string,
): BuiltLine[] {
  const collected = ctx.vatCollected ?? 0;
  const deductibleUsed = ctx.deductibleUsed ?? 0;
  const penalty = ctx.penaltyAmount ?? 0;
  const candidates: BuiltLine[] = [
    {
      accountNumber: mappings['TVA_COLLECTEE'] || '443100',
      description: 'TVA collectée du mois',
      debitAmount: collected,
      creditAmount: 0,
    },
    {
      accountNumber: mappings['TVA_DEDUCTIBLE_ACHAT'] || '445100',
      description: 'TVA déductible imputée',
      debitAmount: 0,
      creditAmount: deductibleUsed,
    },
    {
      accountNumber: mappings['TAX_PENALTY_EXPENSE'] || '647100',
      description: 'Pénalité de retard',
      debitAmount: penalty,
      creditAmount: 0,
    },
    {
      accountNumber: treasuryAccount,
      description: ctx.description,
      debitAmount: 0,
      creditAmount: ctx.amount,
    },
  ];
  return candidates.filter(
    (line) => line.debitAmount > 0 || line.creditAmount > 0,
  );
}

// Écart toléré dû aux arrondis au centime.
const BALANCE_TOLERANCE = 0.01;

// Compte de dette soldé par le paiement de chaque type de charge.
const CHARGE_LIABILITY_MAPPING: Record<string, [string, string]> = {
  CNPS: ['PAYROLL_CNPS_LIABILITY', '431000'],
  IRPP: ['PAYROLL_INCOME_TAX_LIABILITY', '447200'],
  CAC: ['PAYROLL_INCOME_TAX_LIABILITY', '447200'],
  CFC: ['PAYROLL_OTHER_TAX_LIABILITY', '447300'],
  FNE: ['PAYROLL_OTHER_TAX_LIABILITY', '447300'],
  SALAIRE_VIREMENT_BANCAIRE: ['PAYROLL_NET_PAYABLE', '422000'],
  SALAIRE_CHEQUE: ['PAYROLL_NET_PAYABLE', '422000'],
  SALAIRE_ESPECE: ['PAYROLL_NET_PAYABLE', '422000'],
};

interface BuiltLine {
  accountNumber: string;
  description: string;
  debitAmount: number;
  creditAmount: number;
}

// Types de compte trésorerie assimilés à de la "caisse" comptable (571000) —
// tout le reste (BANQUE, COMPTE_PREFINANCEMENT) est assimilé banque (521000).
const CASH_FAMILY_ACCOUNT_TYPES: AccountType[] = [
  AccountType.CASH_REGISTER,
  AccountType.SAFE,
  AccountType.EXPENSE_BOX,
];

// Chaque espèce a son sous-compte 57x : sinon une remise caisse → coffre se solde sur un seul compte.
function cashLedgerAccount(
  accountType: AccountType | undefined,
  mappings: Record<string, string>,
): string {
  if (accountType === AccountType.SAFE)
    return mappings['SAFE_ACCOUNT'] || '571200';
  if (accountType === AccountType.EXPENSE_BOX)
    return mappings['EXPENSE_BOX_ACCOUNT'] || '571100';
  return mappings['CASH_ACCOUNT'] || '571000';
}

// Opérations dont la source est une transaction financière sur un compte de trésorerie.
const TREASURY_BACKED_SOURCES: OperationSource[] = [
  'TREASURY_INCOME',
  'TREASURY_EXPENSE',
  'TREASURY_TRANSFER',
  'EXPENSE_RECORD_PAYMENT',
  'SUPPLIER_DEBT_PAYMENT',
  'EXTERNAL_TRANSACTION',
];

// Mapping des catégories de dépenses → numéros de comptes SYSCOHADA
const EXPENSE_CATEGORY_ACCOUNT: Record<string, string> = {
  RENT: '613000',
  SALARIES: '661100',
  ADVERTISING: '627000',
  TRANSPORT: '624000',
  SERVICES: '628000',
  INSURANCE: '631000',
  PURCHASE_COST: '601000',
  COMMISSIONS: '628000',
  PACKAGING: '604000',
  TRANSACTION_FEES: '628000',
  OTHER: '659000',
};

/**
 * Point d'entrée pour la génération automatique d'écritures depuis les domaines
 * métier (trésorerie, ventes, achats, dettes, immobilisations). Construit les
 * lignes débit/crédit puis délègue TOUJOURS à `EntriesService.createAutomaticEntry`
 * — jamais d'écriture directe en base ici, pour garder un point d'entrée unique
 * (voir Doc/module-comptabilite-plan-implementation.md §2.2/§2.7).
 */
@Injectable()
export class JournalizationService {
  constructor(
    private readonly entriesService: EntriesService,
    private readonly periodsService: PeriodsService,
    private readonly mappingsService: MappingsService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Point d'entrée unique. Construit et crée l'écriture comptable pour une
   * opération financière donnée. Propage toute erreur — l'appelant est
   * `AccountingOutboxProcessor` (retry borné + dead-letter après 5 tentatives,
   * voir Doc/module-comptabilite-plan-implementation.md §2.3), donc rien ne
   * doit être avalé silencieusement ici.
   */
  async journalize(ctx: JournalizationContext): Promise<void> {
    const { subsidiaryId, operationDate, description, sourceType, sourceId } =
      ctx;

    if (sourceType === 'TRANSACTION_REVERSAL') {
      const targetSourceId = ctx.reversedSourceId || sourceId;
      const originals = await this.prisma.journalEntry.findMany({
        where: {
          subsidiaryId,
          sourceId: targetSourceId,
          status: 'POSTED',
        },
        include: { lines: true },
      });
      if (originals.length > 0) {
        await this.prisma.$transaction(async (tx) => {
          for (const entry of originals) {
            await this.entriesService.reversePostedEntry(
              tx,
              entry,
              ctx.userId,
              true,
            );
          }
        });
      }
      return;
    }

    // S'assure qu'un exercice existe pour l'année courante (convenience —
    // n'empêche pas de travailler sur des exercices personnalisés créés à la
    // main ; EntriesService résout de toute façon la bonne période par date).
    await this.periodsService.getOrCreateCurrentFiscalYear(subsidiaryId);

    const mappings = await this.mappingsService.getMap();
    // Le taux de TVA appliqué aux écritures automatiques vient toujours du
    // taux par défaut configuré dans le module taxes — jamais d'une valeur
    // en dur ici, pour rester cohérent avec le taux réellement facturé
    // côté ventes/commandes.
    const tvaRate = this.requiresTvaRate(ctx)
      ? await this.getDefaultTvaRate()
      : 0;
    const { journalCode, lines } = this.buildLines(
      await this.loadBankAccounts(await this.loadPayrollDetails(ctx)),
      mappings,
      tvaRate,
    );
    if (!lines || lines.length === 0) return;

    await this.entriesService.createAutomaticEntry({
      date: operationDate,
      reference: automaticEntryReference(sourceType, sourceId),
      description,
      journalCode,
      subsidiaryId,
      sourceType,
      sourceId,
      lines: attachThirdParty(lines, ctx.thirdParty),
    });
  }

  /** La fiche de paie et la charge payée portent le détail que l'événement ne transporte pas. */
  private async loadPayrollDetails(
    ctx: JournalizationContext,
  ): Promise<JournalizationContext> {
    if (ctx.sourceType === 'PAYROLL_ACCRUAL') {
      const record = await this.prisma.payrollRecord.findUniqueOrThrow({
        where: { id: ctx.sourceId },
      });
      return {
        ...ctx,
        payroll: {
          grossSalary: Number(record.grossSalary),
          netSalary: Number(record.netSalary),
          cnpsEmployee: Number(record.cnpsEmployee),
          cnpsEmployer: Number(record.cnpsEmployer),
          cfcEmployee: Number(record.cfcEmployee),
          cfcEmployer: Number(record.cfcEmployer),
          irpp: Number(record.irpp),
          cac: Number(record.cac),
          fne: Number(record.fne),
          otherDeductions: Number(record.otherDeductions),
        },
      };
    }
    if (ctx.sourceType === 'PAYROLL_CHARGE_PAYMENT') {
      const charge = await this.prisma.payrollChargePayment.findUniqueOrThrow({
        where: { id: ctx.sourceId },
        select: { chargeType: true },
      });
      return { ...ctx, chargeType: charge.chargeType };
    }
    return ctx;
  }

  /** Les opérations de trésorerie portent sur une banque précise : son sous-compte remplace le 521 global. */
  private async loadBankAccounts(
    ctx: JournalizationContext,
  ): Promise<JournalizationContext> {
    if (ctx.treasuryAccountId) {
      const code = await ensureBankLedgerAccount(
        this.prisma,
        ctx.treasuryAccountId,
      );
      return { ...ctx, bankAccountCode: code ?? undefined };
    }
    if (!TREASURY_BACKED_SOURCES.includes(ctx.sourceType)) return ctx;
    const transaction = await this.prisma.financialTransaction.findUnique({
      where: { id: ctx.sourceId },
      select: {
        treasuryAccountId: true,
        sourceAccountId: true,
        destinationAccountId: true,
      },
    });
    if (!transaction) return ctx;
    const sourceId =
      transaction.sourceAccountId ?? transaction.treasuryAccountId;
    const [bankAccountCode, destinationBankAccountCode] = await Promise.all([
      sourceId ? ensureBankLedgerAccount(this.prisma, sourceId) : null,
      transaction.destinationAccountId
        ? ensureBankLedgerAccount(this.prisma, transaction.destinationAccountId)
        : null,
    ]);
    return {
      ...ctx,
      bankAccountCode: bankAccountCode ?? undefined,
      destinationBankAccountCode: destinationBankAccountCode ?? undefined,
    };
  }

  private requiresTvaRate(ctx: JournalizationContext): boolean {
    return (
      (ctx.sourceType === 'EXPENSE_RECORD' && ctx.taxAmount === undefined) ||
      (ctx.sourceType === 'TREASURY_EXPENSE' && !!ctx.withTva)
    );
  }

  private async getDefaultTvaRate(): Promise<number> {
    const taxRate = await this.prisma.taxRate.findFirstOrThrow({
      where: DEFAULT_VAT_WHERE,
    });
    return Number(taxRate.rate);
  }

  private buildLines(
    ctx: JournalizationContext,
    mappings: Record<string, string>,
    tvaRate: number,
  ): { journalCode: string; lines: BuiltLine[] } {
    const {
      amount,
      sourceType,
      accountType,
      destinationAccountType,
      expenseCategory,
      withTva,
    } = ctx;

    const isCashFamily =
      !!accountType && CASH_FAMILY_ACCOUNT_TYPES.includes(accountType);
    const treasuryAccount = isCashFamily
      ? cashLedgerAccount(accountType, mappings)
      : ctx.bankAccountCode || mappings['BANK_ACCOUNT'] || '521000';

    switch (sourceType) {
      // ── VIREMENT INTER-COMPTES TRÉSORERIE (décaissement typé) ────────
      // Écriture de bilan pure (aucune charge/produit) — ex. retrait
      // coffre→banque, alimentation coffre→caisse dépense.
      case 'TREASURY_TRANSFER': {
        const isDestCashFamily =
          !!destinationAccountType &&
          CASH_FAMILY_ACCOUNT_TYPES.includes(destinationAccountType);
        const destinationAccount = isDestCashFamily
          ? cashLedgerAccount(destinationAccountType, mappings)
          : ctx.destinationBankAccountCode ||
            mappings['BANK_ACCOUNT'] ||
            '521000';
        return {
          journalCode: 'JOD',
          lines: [
            {
              accountNumber: destinationAccount,
              description: 'Virement interne — destination',
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: treasuryAccount,
              description: 'Virement interne — source',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── RECETTE TRÉSORERIE (avec frais opérateur/banque optionnels) ────
      case 'TREASURY_INCOME': {
        const fees = Math.max(0, Number(ctx.feesAmount ?? 0));
        const gross = amount + fees;
        const lines: BuiltLine[] = [
          {
            accountNumber: treasuryAccount,
            description: fees > 0 ? 'Encaissement net reçu' : 'Encaissement',
            debitAmount: amount,
            creditAmount: 0,
          },
          {
            accountNumber: mappings['SALES_CLIENT'] || '411000',
            description: 'Client',
            debitAmount: 0,
            creditAmount: gross,
          },
        ];
        if (fees > 0) {
          lines.splice(1, 0, {
            accountNumber: mappings['BANK_FEES'] || '631800',
            description: 'Frais bancaires / commission opérateur',
            debitAmount: fees,
            creditAmount: 0,
          });
        }
        return {
          journalCode: isCashFamily ? 'JC' : 'JB',
          lines,
        };
      }

      // ── DÉPENSE TRÉSORERIE ──────────────────────────────────────────
      case 'TREASURY_EXPENSE': {
        const chargeNum =
          EXPENSE_CATEGORY_ACCOUNT[expenseCategory ?? 'OTHER'] ?? '659000';
        const amountHT = withTva ? amount / (1 + tvaRate) : amount;
        const tvaAmount = withTva ? amount - amountHT : 0;

        const lines: BuiltLine[] = [
          {
            accountNumber: chargeNum,
            description: 'Charge',
            debitAmount: amountHT,
            creditAmount: 0,
          },
          {
            accountNumber: treasuryAccount,
            description: 'Règlement',
            debitAmount: 0,
            creditAmount: amount,
          },
        ];
        if (withTva) {
          lines.splice(1, 0, {
            accountNumber: mappings['TVA_DEDUCTIBLE_ACHAT'] || '445100',
            description: `TVA déductible ${(tvaRate * 100).toFixed(2)}%`,
            debitAmount: tvaAmount,
            creditAmount: 0,
          });
        }
        return {
          journalCode: isCashFamily ? 'JC' : 'JB',
          lines,
        };
      }

      // ── VENTE CLIENT / AVOIR CLIENT (avec TVA et retenues DGI) ──────
      case 'SALE_PAID':
      case 'CUSTOMER_CREDIT_NOTE': {
        const isCreditNote = sourceType === 'CUSTOMER_CREDIT_NOTE';
        const tvaAmount = Math.max(0, Number(ctx.taxAmount ?? 0));
        const airAmount = Math.max(0, Number(ctx.airAmount ?? 0));
        const tvaRetainedAmount = Math.max(
          0,
          Number(ctx.tvaRetainedAmount ?? 0),
        );
        const clientAmount = Math.max(
          0,
          amount - airAmount - tvaRetainedAmount,
        );
        const revenueHt = Math.max(0, amount - tvaAmount);

        const pushLine = (
          accountNumber: string,
          description: string,
          isReceivableSide: boolean,
          value: number,
        ) => {
          if (value <= 0) return;
          const isDebit = isCreditNote ? !isReceivableSide : isReceivableSide;
          lines.push({
            accountNumber,
            description,
            debitAmount: isDebit ? value : 0,
            creditAmount: isDebit ? 0 : value,
          });
        };

        const lines: BuiltLine[] = [];
        pushLine(
          mappings['SALES_CLIENT'] || '411000',
          isCreditNote ? 'Avoir client' : 'Vente client',
          true,
          clientAmount,
        );
        pushLine(
          mappings['AIR_CLIENT'] || '446000',
          isCreditNote ? 'Régularisation AIR client' : 'AIR retenu par client',
          true,
          airAmount,
        );
        pushLine(
          mappings['TVA_RETENUE_CLIENT'] || '447500',
          isCreditNote
            ? 'Régularisation TVA retenue'
            : 'TVA retenue à la source',
          true,
          tvaRetainedAmount,
        );
        pushLine(
          isCreditNote
            ? mappings['SALES_CREDIT_NOTE'] ||
                mappings['SALES_REVENUE'] ||
                '706000'
            : mappings['SALES_REVENUE'] || '706000',
          isCreditNote ? 'Avoir sur produit HT' : 'Produit HT',
          false,
          revenueHt,
        );
        pushLine(
          mappings['TVA_COLLECTEE'] || '443100',
          isCreditNote ? 'TVA collectée à déduire' : 'TVA collectée',
          false,
          tvaAmount,
        );
        return { journalCode: 'JV', lines };
      }

      // ── DÉPENSE OPÉRATIONNELLE (ExpenseRecord) ──────────────────────
      case 'EXPENSE_RECORD': {
        const chargeNum =
          EXPENSE_CATEGORY_ACCOUNT[expenseCategory ?? 'OTHER'] ?? '659000';
        if (ctx.taxAmount !== undefined) {
          return {
            journalCode: 'JOD',
            lines: purchaseInvoiceLines(ctx, mappings, chargeNum),
          };
        }
        // Événements antérieurs à la TVA paramétrable : TVA déduite d'office.
        const amountHT = amount / (1 + tvaRate);
        const tvaAmount = amount - amountHT;
        return {
          journalCode: 'JOD',
          lines: [
            {
              accountNumber: chargeNum,
              description: 'Charge enregistrée',
              debitAmount: amountHT,
              creditAmount: 0,
            },
            {
              accountNumber: mappings['TVA_DEDUCTIBLE_ACHAT'] || '445100',
              description: `TVA déductible ${(tvaRate * 100).toFixed(2)}%`,
              debitAmount: tvaAmount,
              creditAmount: 0,
            },
            {
              accountNumber: mappings['PURCHASE_SUPPLIER'] || '401000',
              description: 'Fournisseur ou caisse',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── PAIEMENT DETTE FOURNISSEUR ──────────────────────────────────
      case 'EXPENSE_RECORD_PAYMENT':
      case 'SUPPLIER_DEBT_PAYMENT': {
        const paysExpense = sourceType === 'EXPENSE_RECORD_PAYMENT';
        return {
          journalCode: paysExpense ? 'JC' : 'JA',
          lines: [
            {
              accountNumber: mappings['PURCHASE_SUPPLIER'] || '401000',
              description: paysExpense
                ? 'Apurement de la charge'
                : 'Apurement dette fournisseur',
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: paysExpense
                ? mappings['SAFE_ACCOUNT'] || '571200'
                : treasuryAccount,
              description: 'Règlement',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── RÉCEPTION EMPRUNT LONG TERME ────────────────────────────────
      case 'LONG_TERM_DEBT_RECEIPT': {
        return {
          journalCode: 'JB',
          lines: [
            {
              accountNumber: mappings['BANK_ACCOUNT'] || '521000',
              description: 'Réception emprunt',
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: mappings['LONG_TERM_DEBT'] || '162000',
              description: 'Emprunt LT',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── ACQUISITION IMMOBILISATION ──────────────────────────────────
      case 'FIXED_ASSET_ACQUISITION': {
        return {
          journalCode: 'JOD',
          lines: [
            {
              accountNumber: mappings['FIXED_ASSET'] || '215000',
              description: 'Acquisition immobilisation',
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: mappings['BANK_ACCOUNT'] || '521000',
              description: 'Règlement',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── REMISE DE CAISSE AVEC ÉCART RÉEL (Lot 2) ──────────────────────
      case 'CASH_REMITTANCE_WITH_DISCREPANCY': {
        const declared = Number(ctx.declaredAmount ?? amount);
        const received = Number(ctx.receivedAmount ?? amount);
        const diff = received - declared;
        const cashRegisterAcc = mappings['CASH_ACCOUNT'] || '571000';
        const safeAcc = mappings['SAFE_ACCOUNT'] || '571200';
        const lines: BuiltLine[] = [
          {
            accountNumber: safeAcc,
            description: 'Remise de caisse — montant compté au coffre',
            debitAmount: received,
            creditAmount: 0,
          },
          {
            accountNumber: cashRegisterAcc,
            description: 'Remise de caisse — solde déclaré caisse',
            debitAmount: 0,
            creditAmount: declared,
          },
        ];
        if (diff < 0) {
          lines.splice(1, 0, {
            accountNumber: mappings['CASH_DISCREPANCY_LOSS'] || '471000',
            description: 'Manquant de caisse à régulariser',
            debitAmount: Math.abs(diff),
            creditAmount: 0,
          });
        } else if (diff > 0) {
          lines.push({
            accountNumber: mappings['CASH_DISCREPANCY_GAIN'] || '758000',
            description: 'Excédent de caisse constaté',
            debitAmount: 0,
            creditAmount: diff,
          });
        }
        return { journalCode: 'JOD', lines };
      }

      // ── AVOIR FOURNISSEUR (Lot 2) ─────────────────────────────────────
      case 'TAX_DECLARATION_PAYMENT': {
        return {
          journalCode: isCashFamily ? 'JC' : 'JB',
          lines: declarationPaymentLines(ctx, mappings, treasuryAccount),
        };
      }

      case 'PURCHASE_RECEIPT': {
        return {
          journalCode: 'JA',
          lines: purchaseInvoiceLines(
            ctx,
            mappings,
            mappings['PURCHASE_COST'] || '601000',
          ),
        };
      }

      case 'SUPPLIER_CREDIT_NOTE': {
        // L'avoir contre-passe la facture : mêmes comptes, sens inversé.
        return {
          journalCode: 'JA',
          lines: purchaseInvoiceLines(
            ctx,
            mappings,
            mappings['PURCHASE_COST'] || '601000',
          ).map((line) => ({
            ...line,
            debitAmount: line.creditAmount,
            creditAmount: line.debitAmount,
          })),
        };
      }

      // ── UTILISATION PRÉFINANCEMENT SUR COMMANDE (Lot 2) ───────────────
      case 'PREFINANCEMENT_USAGE': {
        const chargeNum =
          EXPENSE_CATEGORY_ACCOUNT[expenseCategory ?? 'PURCHASE_COST'] ??
          '601000';
        return {
          journalCode: 'JOD',
          lines: [
            {
              accountNumber: chargeNum,
              description: 'Emploi fonds de préfinancement',
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: mappings['PREFINANCEMENT_ACCOUNT'] || '521100',
              description: 'Compte de préfinancement',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── OPÉRATION EXTERNE (Apport PDG / Prêt / Retour) (Lot 2) ────────
      case 'EXTERNAL_TRANSACTION': {
        const extType = ctx.externalType || 'INVESTMENT';
        const isInflow =
          extType === 'INVESTMENT' ||
          extType === 'LOAN' ||
          extType === 'DONATION';
        const counterpartAccount =
          extType === 'LOAN'
            ? mappings['LONG_TERM_DEBT'] || '162000'
            : extType === 'DONATION'
              ? mappings['OTHER_INCOME'] || '758000'
              : mappings['OWNER_EQUITY_CURRENT'] || '455000';
        return {
          journalCode: isCashFamily ? 'JC' : 'JB',
          lines: isInflow
            ? [
                {
                  accountNumber: treasuryAccount,
                  description: 'Entrée de fonds externe',
                  debitAmount: amount,
                  creditAmount: 0,
                },
                {
                  accountNumber: counterpartAccount,
                  description: 'Compte courant associé / prêteur',
                  debitAmount: 0,
                  creditAmount: amount,
                },
              ]
            : [
                {
                  accountNumber: counterpartAccount,
                  description: 'Remboursement apport / prêt',
                  debitAmount: amount,
                  creditAmount: 0,
                },
                {
                  accountNumber: treasuryAccount,
                  description: 'Sortie de trésorerie',
                  debitAmount: 0,
                  creditAmount: amount,
                },
              ],
        };
      }

      // ── ENGAGEMENT DE PAIE (signature de la fiche) ───────────────────
      case 'PAYROLL_ACCRUAL': {
        const p = ctx.payroll;
        if (!p) throw new Error('Détail de paie manquant.');
        const employerCharges = p.cnpsEmployer + p.cfcEmployer + p.fne;
        const lines: BuiltLine[] = [
          {
            accountNumber: mappings['PAYROLL_EXPENSE'] || '661100',
            description: 'Salaire brut',
            debitAmount: p.grossSalary,
            creditAmount: 0,
          },
          {
            accountNumber: mappings['PAYROLL_CHARGES_EXPENSE'] || '664100',
            description: 'Charges patronales',
            debitAmount: employerCharges,
            creditAmount: 0,
          },
          {
            accountNumber: mappings['PAYROLL_NET_PAYABLE'] || '422000',
            description: 'Net à payer',
            debitAmount: 0,
            creditAmount: p.netSalary,
          },
          {
            accountNumber: mappings['PAYROLL_CNPS_LIABILITY'] || '431000',
            description: 'CNPS salariale et patronale',
            debitAmount: 0,
            creditAmount: p.cnpsEmployee + p.cnpsEmployer,
          },
          {
            accountNumber: mappings['PAYROLL_INCOME_TAX_LIABILITY'] || '447200',
            description: 'IRPP et CAC retenus',
            debitAmount: 0,
            creditAmount: p.irpp + p.cac,
          },
          {
            accountNumber: mappings['PAYROLL_OTHER_TAX_LIABILITY'] || '447300',
            description: 'CFC et FNE',
            debitAmount: 0,
            creditAmount: p.cfcEmployee + p.cfcEmployer + p.fne,
          },
          {
            accountNumber: mappings['PAYROLL_ADVANCES'] || '421000',
            description: 'Avances et retenues',
            debitAmount: 0,
            creditAmount: p.otherDeductions,
          },
        ].filter((line) => line.debitAmount > 0 || line.creditAmount > 0);
        const debit = lines.reduce((sum, line) => sum + line.debitAmount, 0);
        const credit = lines.reduce((sum, line) => sum + line.creditAmount, 0);
        // Une fiche incohérente ne doit pas produire une écriture fausse.
        if (Math.abs(debit - credit) > BALANCE_TOLERANCE) {
          throw new Error(
            `Fiche de paie ${ctx.sourceId} déséquilibrée (débit ${debit}, crédit ${credit}).`,
          );
        }
        return { journalCode: 'JOD', lines };
      }

      // ── PAIEMENT D'UNE CHARGE DE PAIE (CNPS, DGI, salaires) ──────────
      case 'PAYROLL_CHARGE_PAYMENT': {
        const liability = CHARGE_LIABILITY_MAPPING[ctx.chargeType ?? ''];
        if (!liability) {
          throw new Error(
            `Type de charge de paie inconnu : ${ctx.chargeType}.`,
          );
        }
        // Payée par déclaration : le compte choisi fait foi ; sinon, ancien
        // comportement (espèces pour SALAIRE_ESPECE, banque pour le reste).
        const isCash = ctx.accountType
          ? isCashFamily
          : ctx.chargeType === 'SALAIRE_ESPECE';
        const paymentAccount = ctx.accountType
          ? treasuryAccount
          : isCash
            ? mappings['CASH_ACCOUNT'] || '571000'
            : mappings['BANK_ACCOUNT'] || '521000';
        return {
          journalCode: isCash ? 'JC' : 'JB',
          lines: [
            {
              accountNumber: mappings[liability[0]] || liability[1],
              description: ctx.description,
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: paymentAccount,
              description: 'Paiement',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };
      }

      // ── PAIEMENT D'UNE PRIME HORS BULLETIN ────────────────────────────
      case 'BONUS_PAYMENT':
        return {
          journalCode: 'JB',
          lines: [
            {
              accountNumber: mappings['PAYROLL_BONUS_EXPENSE'] || '661100',
              description: 'Prime versée',
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: mappings['BANK_ACCOUNT'] || '521000',
              description: 'Paiement prime',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };

      // ── DÉCAISSEMENT AVANCE / PRÊT EMPLOYÉ (421000 → Trésorerie) ──────
      case 'SALARY_ADVANCE_DISBURSEMENT':
        return {
          journalCode: isCashFamily ? 'JC' : 'JB',
          lines: [
            {
              accountNumber: mappings['PAYROLL_ADVANCES'] || '421000',
              description: ctx.description,
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: treasuryAccount,
              description: 'Décaissement avance / prêt salarié',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };

      // ── PAIEMENT PAR LOT DE PAIE (422000 → Trésorerie) ────────────────
      case 'PAYROLL_BATCH_PAYMENT':
        return {
          journalCode: isCashFamily ? 'JC' : 'JB',
          lines: [
            {
              accountNumber: mappings['PAYROLL_NET_PAYABLE'] || '422000',
              description: ctx.description,
              debitAmount: amount,
              creditAmount: 0,
            },
            {
              accountNumber: treasuryAccount,
              description: 'Règlement salaires par lot',
              debitAmount: 0,
              creditAmount: amount,
            },
          ],
        };

      default:
        // Sans règle comptable, l'événement doit rester en échec dans l'outbox
        // plutôt que d'être marqué traité sans aucune écriture.
        throw new Error(
          `Aucune règle de journalisation pour ${ctx.sourceType} : écriture non générée.`,
        );
    }
  }
}

const THIRD_PARTY_ACCOUNT_PREFIX: Record<ThirdPartyRef['type'], string> = {
  CUSTOMER: '411',
  SUPPLIER: '401',
};

/** Le tiers ne s'attache qu'aux comptes de tiers qui lui correspondent, pour le lettrage et la balance âgée. */
export function attachThirdParty<T extends { accountNumber: string }>(
  lines: T[],
  thirdParty?: ThirdPartyRef,
): (T & {
  thirdPartyType?: ThirdPartyRef['type'];
  thirdPartyId?: string;
  thirdPartyName?: string;
})[] {
  if (!thirdParty) return lines;
  const prefix = THIRD_PARTY_ACCOUNT_PREFIX[thirdParty.type];
  return lines.map((line) =>
    line.accountNumber.startsWith(prefix)
      ? {
          ...line,
          thirdPartyType: thirdParty.type,
          thirdPartyId: thirdParty.id,
          thirdPartyName: thirdParty.name,
        }
      : line,
  );
}
