/**
 * Reprise : les bons de commande reçus avant que la réception ne passe
 * l'écriture d'achat (d1b6e70) n'ont ni charge, ni TVA, ni dette 401 en
 * comptabilité. On pose, pour chacun, l'événement PURCHASE_RECEIPT qu'une
 * réception aurait posé aujourd'hui ; le processeur outbox du backend le
 * journalise. Relançable sans risque : un BC déjà journalisé ou déjà en file
 * est ignoré.
 *
 * Usage : npm run backfill:purchase-receipts [-- --dry-run]
 */
import { PrismaClient, PurchaseOrderStatus } from '@prisma/client';
import { generateId } from './generate-id.util';
import { ID_PREFIXES } from './id-prefixes.const';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const RECEIVED_STATUSES: PurchaseOrderStatus[] = [
  PurchaseOrderStatus.PARTIALLY_RECEIVED,
  PurchaseOrderStatus.RECEIVED,
  PurchaseOrderStatus.CLOSED,
];
const RECEPTION_EVENT_MARKER = 'Réception';
const BACKFILL_SUFFIX = 'reprise';
const CENT = 100;
const round = (value: number) => Math.round(value * CENT) / CENT;

type ReceivedOrder = Awaited<ReturnType<typeof loadReceivedOrders>>[number];

function loadReceivedOrders() {
  return prisma.purchaseOrder.findMany({
    where: { status: { in: RECEIVED_STATUSES } },
    select: {
      id: true,
      subsidiaryId: true,
      supplierId: true,
      supplierName: true,
      applyTax: true,
      taxRate: true,
      vatDeductible: true,
      orderDate: true,
      purchaseOrderItems: {
        select: { quantityReceived: true, purchasePrice: true },
      },
      purchaseOrderHistory: {
        where: { eventName: { contains: RECEPTION_EVENT_MARKER } },
        select: { eventDate: true },
        orderBy: { eventDate: 'desc' },
        take: 1,
      },
    },
  });
}

async function isAlreadyBooked(orderId: string) {
  const [entries, queued] = await Promise.all([
    prisma.journalEntry.count({
      where: {
        sourceType: 'PURCHASE_RECEIPT',
        sourceId: { startsWith: orderId },
      },
    }),
    prisma.accountingOutboxEntry.count({
      where: {
        eventType: 'PURCHASE_RECEIPT',
        payload: { path: ['sourceId'], string_starts_with: orderId },
      },
    }),
  ]);
  return entries + queued > 0;
}

/** Même calcul que PurchaseOrdersService.bookReceipt : prix HT, TVA ajoutée. */
function receiptAmounts(order: ReceivedOrder) {
  const subtotal = order.purchaseOrderItems.reduce(
    (sum, item) => sum + Number(item.purchasePrice) * item.quantityReceived,
    0,
  );
  const rate = order.applyTax ? Number(order.taxRate ?? 0) : 0;
  const taxAmount = round(subtotal * rate);
  return { taxAmount, total: round(subtotal + taxAmount) };
}

async function enqueueReceipt(order: ReceivedOrder) {
  const { taxAmount, total } = receiptAmounts(order);
  const receivedAt =
    order.purchaseOrderHistory[0]?.eventDate ?? order.orderDate;
  await prisma.accountingOutboxEntry.create({
    data: {
      id: generateId(ID_PREFIXES.ACCOUNTINGOUTBOXENTRY),
      eventType: 'PURCHASE_RECEIPT',
      subsidiaryId: order.subsidiaryId,
      payload: {
        userId: 'system',
        operationDate: receivedAt.toISOString(),
        amount: total,
        taxAmount,
        vatDeductible: order.vatDeductible,
        description: `Réception BC ${order.id.slice(0, 8)} — ${order.supplierName} (reprise)`,
        sourceId: `${order.id}:${BACKFILL_SUFFIX}`,
        thirdParty: {
          type: 'SUPPLIER',
          id: order.supplierId,
          name: order.supplierName,
        },
      },
    },
  });
  return { total, receivedAt };
}

async function main() {
  const orders = await loadReceivedOrders();
  let queued = 0;
  for (const order of orders) {
    if (await isAlreadyBooked(order.id)) continue;
    if (receiptAmounts(order).total <= 0) continue;
    if (DRY_RUN) {
      const { total } = receiptAmounts(order);
      console.log(`[dry-run] ${order.id} ${order.supplierName} : ${total}`);
    } else {
      const { total, receivedAt } = await enqueueReceipt(order);
      console.log(
        `${order.id} ${order.supplierName} : ${total} au ${receivedAt.toISOString().slice(0, 10)}`,
      );
    }
    queued++;
  }
  console.log(
    `${queued} réception(s) ${DRY_RUN ? 'à reprendre' : 'mises en file'} sur ${orders.length} BC reçus.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
