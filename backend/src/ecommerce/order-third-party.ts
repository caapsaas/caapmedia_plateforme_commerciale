import { Prisma } from '@prisma/client';
import type { ThirdPartyRef } from 'src/accounting/outbox/accounting-outbox.service';

/** Client d'une commande, pour rattacher l'encaissement à son compte 411. */
export async function orderCustomerRef(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<ThirdPartyRef> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { customerId: true, customerName: true },
  });
  return { type: 'CUSTOMER', id: order.customerId, name: order.customerName };
}
