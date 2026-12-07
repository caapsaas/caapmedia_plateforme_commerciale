import { Injectable } from '@nestjs/common';
import { AccountType, ExpenseCategory, Prisma } from '@prisma/client';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import type { ThirdPartyType } from 'src/accounting/entries/entries.service';

// Types d'événements qu'on peut enqueuer dans l'Outbox
export type OutboxEventType =
  // Paie
  | 'PAYROLL_ENTRY'
  | 'BONUS_ENTRY'
  | 'CHARGE_PAYMENT_ENTRY'
  // Trésorerie
  | 'TREASURY_INCOME'
  | 'TREASURY_EXPENSE'
  | 'TREASURY_TRANSFER'
  // Ventes & Facturation client
  | 'SALE_PAID'
  | 'CUSTOMER_CREDIT_NOTE'
  // Dépenses
  | 'EXPENSE_RECORD'
  | 'EXPENSE_RECORD_PAYMENT'
  // Tiers
  | 'SUPPLIER_DEBT_PAYMENT'
  | 'SUPPLIER_CREDIT_NOTE'
  | 'PURCHASE_RECEIPT'
  | 'TAX_DECLARATION_PAYMENT'
  // Financement & Externe
  | 'LONG_TERM_DEBT_RECEIPT'
  | 'PREFINANCEMENT_USAGE'
  | 'EXTERNAL_TRANSACTION'
  // Trésorerie & Contrepassation (Lot 2)
  | 'CASH_REMITTANCE_WITH_DISCREPANCY'
  | 'TRANSACTION_REVERSAL'
  // Immobilisations & RH (Lot 7)
  | 'FIXED_ASSET_ACQUISITION'
  | 'PAYROLL_CHARGE_PAYMENT'
  | 'SALARY_ADVANCE_DISBURSEMENT'
  | 'PAYROLL_BATCH_PAYMENT';

/** Payload sérialisable d'un `JournalizationContext` — `operationDate` en ISO
 * string car `Json` Prisma ne préserve pas le type `Date`. */
export interface AccountingOutboxPayload {
  userId: string;
  operationDate: string;
  amount: number;
  description: string;
  sourceId: string;
  accountType?: AccountType;
  destinationAccountType?: AccountType;
  expenseCategory?: ExpenseCategory;
  withTva?: boolean;
  taxAmount?: number;
  vatDeductible?: boolean;
  vatCollected?: number;
  deductibleUsed?: number;
  penaltyAmount?: number;
  airAmount?: number;
  tvaRetainedAmount?: number;
  feesAmount?: number;
  declaredAmount?: number;
  receivedAmount?: number;
  direction?: 'INFLOW' | 'OUTFLOW';
  category?: string;
  reason?: string;
  reversedSourceId?: string;
  originalSourceId?: string;
  /** Client ou fournisseur de l'opération, reporté sur les lignes 411/401. */
  thirdParty?: ThirdPartyRef;
  /** Compte de trésorerie payeur, quand l'opération n'est pas une transaction financière. */
  treasuryAccountId?: string;
}

export interface ThirdPartyRef {
  type: ThirdPartyType;
  id: string;
  name: string;
}

export interface EnqueueAccountingEventDto {
  eventType: OutboxEventType;
  payload: AccountingOutboxPayload;
  subsidiaryId: string;
}

/**
 * Point d'entrée pour poser l'intention de journalisation comptable — pattern
 * Outbox transactionnel (voir Doc/module-comptabilite-plan-implementation.md §2.3) :
 * l'appelant DOIT passer le `tx` de sa PROPRE transaction Prisma pour que
 * l'écriture outbox soit atomique avec l'opération métier source (jamais perdue
 * même si le service comptable est indisponible au moment du commit).
 */
@Injectable()
export class AccountingOutboxService {
  async enqueue(
    tx: Prisma.TransactionClient,
    dto: EnqueueAccountingEventDto,
  ): Promise<void> {
    await tx.accountingOutboxEntry.create({
      data: {
        id: generateId(ID_PREFIXES.ACCOUNTINGOUTBOXENTRY),
        eventType: dto.eventType,
        payload: dto.payload as unknown as Prisma.InputJsonValue,
        subsidiaryId: dto.subsidiaryId,
      },
    });
  }
}
