import { ConflictException } from '@nestjs/common';
import { Prisma, TaxKind } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Sans réglage explicite, seule la TVA est proposée (comportement historique).
export const isEnabledByDefault = (kind: TaxKind) => kind === TaxKind.VAT;

/** Ne peut jamais renvoyer un taux d'AIR ou de TVA retenue. */
export const DEFAULT_VAT_WHERE = {
  kind: TaxKind.VAT,
  isDefault: true,
} satisfies Prisma.TaxRateWhereInput;

type TaxClient = Pick<
  Prisma.TransactionClient,
  'taxRate' | 'subsidiaryTaxSetting'
>;

/**
 * Règle unique d'application de la TVA : taux configuré et activation de la
 * filiale. Une demande explicite est refusée si la TVA est désactivée, pour ne
 * pas changer en silence le total affiché à l'utilisateur.
 */
export async function resolveVat(
  client: TaxClient,
  subsidiaryId: string,
  requested?: boolean,
) {
  const [tax, setting] = await Promise.all([
    client.taxRate.findFirstOrThrow({ where: DEFAULT_VAT_WHERE }),
    client.subsidiaryTaxSetting.findUnique({
      where: { subsidiaryId_kind: { subsidiaryId, kind: TaxKind.VAT } },
    }),
  ]);
  const isEnabled = setting?.isEnabled ?? isEnabledByDefault(TaxKind.VAT);
  if (requested && !isEnabled) {
    throw new ConflictException(
      'La TVA est désactivée pour cette filiale. Actualisez la page.',
    );
  }
  const applyTax = requested ?? isEnabled;
  return {
    taxRateId: tax.id,
    applyTax,
    rate: applyTax ? tax.rate : new Decimal(0),
  };
}
