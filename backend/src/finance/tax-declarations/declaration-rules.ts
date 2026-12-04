import { TaxDeclarationType, TreasuryTransactionType } from '@prisma/client';
import {
  CNPS_DUE_DAY,
  DGI_DUE_DAY,
} from 'src/common/constants/cameroon-payroll.const';

const CENT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const round = (value: number) => Math.round(value * CENT) / CENT;

/** Rappels envoyés à J-5, J-2 et le jour de l'échéance. */
export const REMINDER_DAYS_BEFORE_DUE = [5, 2, 0];

/** Charges de paie (PayrollChargePayment.chargeType) regroupées par déclaration. */
export const PAYROLL_CHARGE_TYPES: Partial<
  Record<TaxDeclarationType, string[]>
> = {
  CNPS: ['CNPS'],
  IRPP_CAC: ['IRPP', 'CAC'],
  CFC: ['CFC'],
  FNE: ['FNE'],
};

export const TREASURY_TYPE_BY_DECLARATION: Record<
  TaxDeclarationType,
  TreasuryTransactionType
> = {
  CNPS: TreasuryTransactionType.CNPS_PAYMENT,
  IRPP_CAC: TreasuryTransactionType.IRPP_PAYMENT,
  CFC: TreasuryTransactionType.CFC_FNE_PAYMENT,
  FNE: TreasuryTransactionType.CFC_FNE_PAYMENT,
  TVA_NETTE: TreasuryTransactionType.TVA_PAYMENT,
};

/** Échéance au mois M+1 de la période déclarée (mois 1 à 12). */
export function declarationDueDate(
  type: TaxDeclarationType,
  year: number,
  month: number,
): Date {
  const day = type === TaxDeclarationType.CNPS ? CNPS_DUE_DAY : DGI_DUE_DAY;
  // Mois JavaScript à partir de 0 : `month` désigne déjà le mois suivant.
  return new Date(Date.UTC(year, month, day));
}

/** Nombre de jours civils entre aujourd'hui et l'échéance (négatif = retard). */
export function daysUntil(dueDate: Date, today: Date): number {
  const startOfDay = (date: Date) =>
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((startOfDay(dueDate) - startOfDay(today)) / DAY_MS);
}

export interface VatFigures {
  vatCollected: number;
  vatDeductible: number;
  creditBroughtForward: number;
}

export interface VatSettlement {
  /** TVA à reverser à la DGI. */
  netDue: number;
  /** Crédit de TVA reporté sur le mois suivant. */
  creditCarriedForward: number;
  /** Part de TVA déductible (et du crédit antérieur) imputée ce mois-ci. */
  deductibleUsed: number;
}

/** TVA nette = collectée − déductible − crédit antérieur ; un excédent se reporte. */
export function settleVat(figures: VatFigures): VatSettlement {
  const available = figures.vatDeductible + figures.creditBroughtForward;
  const netDue = round(Math.max(0, figures.vatCollected - available));
  return {
    netDue,
    creditCarriedForward: round(Math.max(0, available - figures.vatCollected)),
    deductibleUsed: round(figures.vatCollected - netDue),
  };
}

/** Montant d'une déclaration de paie : somme des charges du mois concernées. */
export function payrollDeclarationAmount(
  type: TaxDeclarationType,
  charges: { chargeType: string; grossAmount: number }[],
): number {
  const types = PAYROLL_CHARGE_TYPES[type] ?? [];
  return round(
    charges
      .filter((charge) => types.includes(charge.chargeType))
      .reduce((sum, charge) => sum + charge.grossAmount, 0),
  );
}
