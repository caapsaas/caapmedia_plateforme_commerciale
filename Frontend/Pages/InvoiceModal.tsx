import WithholdingSummary from '../components/common/WithholdingSummary';
import { getNetToPay } from '../utils/netToPay';
import React from 'react';
import { Order, Subsidiary, Contact } from '../types';
import { useI18n } from '../i18n';
import DocumentPreviewModalShell from '../components/common/DocumentPreviewModalShell';
import DocumentHeader from '../components/common/DocumentHeader';
import DocumentTable from '../components/common/DocumentTable';
import DocumentFooter from '../components/common/DocumentFooter';
import DocumentWatermark from '../components/common/DocumentWatermark';
import { printElementAsPdf, exportElementToPdf } from '../utils/pdfExporter';
import { amountToWordsFcfa } from '../utils/amountToWords';
import SpecValuesSummary from '../components/common/SpecValuesSummary';

interface InvoiceModalProps {
    isOpen: boolean;
    order: Order;
    subsidiary: Subsidiary;
    client: Contact | null;
    onClose: () => void;
}

const InvoiceModal: React.FC<InvoiceModalProps> = ({ isOpen, order, subsidiary, client, onClose }) => {
    const { t, formatCurrency, language } = useI18n();
    const invoiceContentRef = React.useRef<HTMLDivElement>(null);
    const [isBusy, setIsBusy] = React.useState(false);

    if (!isOpen || !client) return null;

    const handlePrint = async () => {
        if (!invoiceContentRef.current || isBusy) return;
        setIsBusy(true);
        try { await printElementAsPdf(invoiceContentRef.current); }
        finally { setIsBusy(false); }
    };

    const handleExportPdf = async () => {
        if (!invoiceContentRef.current) return;
        await exportElementToPdf(invoiceContentRef.current, `apercu_${order.id}.pdf`);
    };

    // Rendu une seule fois (ref caché pour la capture PDF/impression) puis
    // réutilisé tel quel — pas de clone via innerHTML (perd les event
    // handlers/état) ni de duplicata codé en dur qui risque de diverger de
    // l'aperçu visible (voir le bug corrigé sur BonDeLivraison.tsx).
    // Largeur/padding A4 fixes (w-[210mm] p-8), identiques sur les 6
    // documents imprimables — voir BonDeCommande.tsx.
    const InvoiceContent = () => (
        <div className="relative w-[210mm] p-8 bg-white text-sm mx-auto">
            <DocumentWatermark />

            <DocumentHeader subsidiary={subsidiary} showFiscalInfo />

            <div className="flex justify-between items-stretch gap-8 mb-9 mt-4">
                <div className="max-w-sm flex-1">
                    <h3 className="font-medium text-slate-500 uppercase text-[10px] tracking-[0.1em] mb-2">{t('invoice.billedTo')}</h3>
                    <p className="font-bold text-slate-800">{client.contactName}</p>
                    <p className="text-slate-600">{client.company}</p>
                    <p className="text-slate-600">{client.address}</p>
                    <p className="text-slate-600">{client.phone}</p>
                </div>
                <div className="text-right min-w-[16rem]">
                    <h2 className="text-2xl font-bold uppercase tracking-tight text-slate-900">{t('fiscalInvoice.previewTitle')}</h2>
                    <p className="font-semibold text-red-700">{t('fiscalInvoice.previewNotice')}</p>
                    <p className="text-slate-600 mt-2">{t('fiscalInvoice.order')} <span className="font-semibold font-mono text-xs">{order.id}</span></p>
                    <p className="text-slate-600">{t('invoice.date')}: {new Date(order.date).toLocaleDateString(language)}</p>
                    <p className="text-slate-600">{t('invoice.paymentDueDate')}: <span className="font-semibold">{new Date(order.paymentDueDate).toLocaleDateString(language)}</span></p>
                </div>
            </div>

            <DocumentTable
                columns={[
                    {
                        label: t('invoice.item'), key: 'productName', align: 'left',
                        render: (row) => (
                            <>
                                <span className="font-medium text-slate-900">{row.productName}</span>
                                <SpecValuesSummary schema={row.specSnapshot} values={row.specValues} audience="client" />
                            </>
                        ),
                    },
                    { label: t('invoice.quantity'), key: 'quantity', align: 'center' },
                    { label: t('invoice.unitPrice'), key: 'unitPrice', align: 'right', formatter: (v) => formatCurrency(v) },
                    { label: t('invoice.totalPrice'), key: 'total', align: 'right', formatter: (v) => formatCurrency(v) },
                ]}
                data={(order.orderItems ?? []).map((item) => ({
                    productName: item.product?.name ?? t('common.notAvailable'),
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    total: item.total ?? item.unitPrice * item.quantity - (item.discount ?? 0) + (item.assemblyPrice ?? 0),
                    specSnapshot: item.specSnapshot,
                    specValues: item.specValues,
                }))}
                emptyMessage={t('common.notAvailable')}
            />

            <div className="flex justify-end mt-4 mb-8">
                <div className="w-full max-w-xs">
                    <div className="flex justify-between py-1">
                        <span className="text-slate-600">{t('invoice.subtotal')}:</span>
                        <span className="font-medium text-slate-800">{formatCurrency(order.subtotal)}</span>
                    </div>
                    {order.applyTax !== false && (
                        <div className="flex justify-between py-1">
                            <span className="text-slate-600">{t('invoice.tax')} ({(order.taxRateValue * 100).toFixed(2)}%):</span>
                            <span className="font-medium text-slate-800">{formatCurrency(order.taxAmount)}</span>
                        </div>
                    )}
                    <div className="flex justify-between py-2 border-t-2 border-slate-300 mt-2">
                        <span className="font-bold text-lg text-slate-900">{t('invoice.totalTTC')}:</span>
                        <span className="font-bold text-lg text-slate-900">{formatCurrency(order.totalAmount)}</span>
                    </div>
                    <WithholdingSummary document={order} />
                </div>
            </div>

            <p className="text-sm text-slate-600 italic mb-8">
                {t('invoice.amountInWords', { amount: amountToWordsFcfa(getNetToPay(order)) })}
            </p>

            {subsidiary.bankDetails && (
                <div className="mb-8 pt-4 border-t border-slate-200 text-slate-600">
                    <h4 className="font-semibold mb-2">{t('invoice.paymentInfo')}</h4>
                    <p>Banque: {subsidiary.bankDetails.bankName}</p>
                    <p>N° de compte: {subsidiary.bankDetails.accountNumber}</p>
                    <p>Code SWIFT: {subsidiary.bankDetails.swift}</p>
                </div>
            )}

            <DocumentFooter subsidiary={subsidiary} />
        </div>
    );

    return (
        <DocumentPreviewModalShell
            isOpen={isOpen}
            onClose={onClose}
            title={t('fiscalInvoice.previewTitle')}
            titleId="invoice-title"
            offscreenContent={
                <div ref={invoiceContentRef}>
                    <InvoiceContent />
                </div>
            }
            onExportPdf={handleExportPdf}
            exportLabel={t('invoice.exportPdf')}
            onPrint={handlePrint}
            printLabel={t('common.print')}
            isPrinting={isBusy}
        >
            <InvoiceContent />
        </DocumentPreviewModalShell>
    );
};

export default InvoiceModal;
