import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, Quote, QuoteStatus } from '@prisma/client';
import { ProformaItemDto } from './dto/create-proforma.dto';

// Bornes de la colonne Decimal(5, 2) ProformaItem.marginPercent.
const MAX_STORED_MARGIN = 999.99;

type ConvertibleQuote = Pick<
  Quote,
  'status' | 'contactId' | 'leadId' | 'applyTax'
>;

/** Client commun aux devis : le contact s'il existe, sinon le prospect. */
const clientKey = (quote: ConvertibleQuote) =>
  quote.contactId ?? quote.leadId ?? null;

/**
 * Devis regroupables dans une proforma : tous trouvés dans la filiale,
 * validés, rattachés au même client et au même régime de TVA.
 */
export function assertQuotesConvertible(
  quotes: ConvertibleQuote[],
  requested: number,
) {
  if (quotes.length !== requested) {
    throw new NotFoundException('Un ou plusieurs devis sont introuvables.');
  }
  if (quotes.some((quote) => quote.status !== QuoteStatus.VALIDATED)) {
    throw new BadRequestException(
      'Seuls les devis validés peuvent devenir une proforma.',
    );
  }
  const key = clientKey(quotes[0]);
  if (!key) {
    throw new BadRequestException(
      'Rattachez le devis à un client ou à un prospect avant de créer la proforma.',
    );
  }
  if (quotes.some((quote) => clientKey(quote) !== key)) {
    throw new BadRequestException(
      'Les devis regroupés doivent concerner le même client.',
    );
  }
  if (quotes.some((quote) => quote.applyTax !== quotes[0].applyTax)) {
    throw new BadRequestException(
      'Les devis regroupés doivent avoir le même régime de TVA.',
    );
  }
}

/** Ligne de proforma reprenant le prix unitaire TTC du devis, sans recalcul. */
export function quoteToProformaItem(
  quote: Pick<
    Quote,
    | 'quoteNumber'
    | 'serviceItemId'
    | 'quantity'
    | 'unitPriceTtc'
    | 'specValues'
    | 'marginPercent'
  >,
): ProformaItemDto {
  return {
    productId: quote.serviceItemId,
    quantity: quote.quantity,
    unitPrice: new Prisma.Decimal(quote.unitPriceTtc).toNumber(),
    specValues:
      (quote.specValues as Record<string, unknown> | null) ?? undefined,
    marginPercent: Math.min(
      new Prisma.Decimal(quote.marginPercent).toNumber(),
      MAX_STORED_MARGIN,
    ),
    description: `Devis ${quote.quoteNumber}`,
  };
}
