import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, TaxKind } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

export interface WithholdingChoices {
  applyAir?: boolean;
  applyVatWithholding?: boolean;
}

export interface WithholdingRates {
  applyAir: boolean;
  airRate: Decimal;
  applyVatWithholding: boolean;
  vatWithholdingRate: Decimal;
}

export interface Withholdings extends WithholdingRates {
  airAmount: Decimal;
  vatWithheldAmount: Decimal;
}

type WithholdingClient = Pick<
  Prisma.TransactionClient,
  'subsidiary' | 'taxRate'
>;

/**
 * Taux des retenues demandées. Elles sont toujours optionnelles, et refusées
 * si elles sont désactivées ou sans taux configuré : aucun taux de secours.
 */
export async function resolveWithholdings(
  client: WithholdingClient,
  subsidiaryId: string,
  choices: WithholdingChoices,
  isVatApplied: boolean,
): Promise<WithholdingRates> {
  const applyAir = choices.applyAir ?? false;
  const applyVatWithholding = choices.applyVatWithholding ?? false;
  const rates: WithholdingRates = {
    applyAir,
    airRate: new Decimal(0),
    applyVatWithholding,
    vatWithholdingRate: new Decimal(0),
  };
  if (!applyAir && !applyVatWithholding) return rates;
  if (applyVatWithholding && !isVatApplied) {
    throw new BadRequestException(
      'La TVA retenue à la source nécessite d’appliquer la TVA.',
    );
  }

  const [subsidiary, vatWithholdingTax] = await Promise.all([
    client.subsidiary.findUniqueOrThrow({
      where: { id: subsidiaryId },
      select: {
        taxSettings: true,
        taxRegimeConfig: { include: { airTaxRate: true } },
      },
    }),
    client.taxRate.findFirst({
      where: { kind: TaxKind.VAT_WITHHOLDING, isDefault: true },
    }),
  ]);
  const requireRate = (kind: TaxKind, label: string, rate?: Decimal) => {
    const isEnabled = subsidiary.taxSettings.some(
      (setting) => setting.kind === kind && setting.isEnabled,
    );
    if (!isEnabled || !rate) {
      throw new ConflictException(
        `${label} : taxe désactivée ou sans taux configuré. Vérifiez Configuration → Taxes.`,
      );
    }
    return rate;
  };

  if (applyAir) {
    rates.airRate = requireRate(
      TaxKind.AIR,
      'AIR',
      subsidiary.taxRegimeConfig?.airTaxRate?.rate,
    );
  }
  if (applyVatWithholding) {
    rates.vatWithholdingRate = requireRate(
      TaxKind.VAT_WITHHOLDING,
      'TVA retenue à la source',
      vatWithholdingTax?.rate,
    );
  }
  return rates;
}

/** L'AIR porte sur le HT ; la retenue de TVA, sur la TVA facturée. */
export function applyWithholdings(
  rates: WithholdingRates,
  subtotal: Decimal.Value,
  taxAmount: Decimal.Value,
): Withholdings {
  return {
    ...rates,
    airAmount: new Decimal(subtotal).mul(rates.airRate).toDecimalPlaces(2),
    vatWithheldAmount: new Decimal(taxAmount)
      .mul(rates.vatWithholdingRate)
      .toDecimalPlaces(2),
  };
}

/** Recopie les retenues figées d'un document vers le suivant. */
export function copyWithholdings(source: Partial<Withholdings>): Withholdings {
  return {
    applyAir: source.applyAir ?? false,
    airRate: source.airRate ?? new Decimal(0),
    airAmount: source.airAmount ?? new Decimal(0),
    applyVatWithholding: source.applyVatWithholding ?? false,
    vatWithholdingRate: source.vatWithholdingRate ?? new Decimal(0),
    vatWithheldAmount: source.vatWithheldAmount ?? new Decimal(0),
  };
}

/**
 * Ce que le client doit réellement verser. Tout calcul de solde, de créance ou
 * d'encaissement doit passer par ici, jamais par `totalAmount` directement.
 */
export function getNetToPay(document: {
  totalAmount: Decimal.Value;
  airAmount?: Decimal.Value;
  vatWithheldAmount?: Decimal.Value;
}): Decimal {
  return new Decimal(document.totalAmount)
    .sub(document.airAmount ?? 0)
    .sub(document.vatWithheldAmount ?? 0);
}
