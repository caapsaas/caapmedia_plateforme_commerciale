import React from 'react';
import { PurchaseOrder, Subsidiary } from '../../types';
import { useI18n } from '../../i18n';
import DocumentPreviewModalShell from '../common/DocumentPreviewModalShell';
import DocumentHeader from '../common/DocumentHeader';
import DocumentTable from '../common/DocumentTable';
import DocumentFooter from '../common/DocumentFooter';
import DocumentWatermark from '../common/DocumentWatermark';
import { printElementAsPdf, exportElementToPdf } from '../../utils/pdfExporter';
import { amountToWordsFcfa } from '../../utils/amountToWords';

interface PurchaseOrderDetailsModalProps {
    isOpen: boolean;
    onClose: () => void;
    purchaseOrder: PurchaseOrder;
    subsidiary: Subsidiary;
}

const PurchaseOrderDetailsModal: React.FC<PurchaseOrderDetailsModalProps> = ({ isOpen, onClose, purchaseOrder, subsidiary }) => {
    const { t, formatCurrency, language } = useI18n();
    const contentRef = React.useRef<HTMLDivElement>(null);
    const [isBusy, setIsBusy] = React.useState(false);

    if (!isOpen) return null;

    const handlePrint = async () => {
        if (!contentRef.current || isBusy) return;
        setIsBusy(true);
        try { await printElementAsPdf(contentRef.current); }
        finally { setIsBusy(false); }
    };

    const handleExportPdf = async () => {
        if (!contentRef.current) return;
        await exportElementToPdf(contentRef.current, `bon_de_commande_${purchaseOrder.id}.pdf`);
    };

    // Rendu deux fois (capture cachée + aperçu visible) — jamais cloné via
    // innerHTML, voir le même correctif sur BonDeLivraison.tsx/InvoiceModal.tsx.
    // Largeur/padding A4 fixes (w-[210mm] p-8), identiques sur les 6 documents.
    const POContent = () => (
        <div className="relative w-[210mm] p-8 bg-white mx-auto">
            <DocumentWatermark />

            <DocumentHeader subsidiary={subsidiary} />

            <div className="flex justify-between items-start mb-8 mt-4">
                <div>
                    <h5 className="font-semibold text-slate-500 uppercase text-sm mb-2">{t('purchasing.supplier')}</h5>
                    <p className="font-bold text-lg text-slate-800">{purchaseOrder.supplierName}</p>
                </div>
                <div className="text-right">
                    <h4 className="font-bold text-2xl uppercase text-slate-800">{t('purchasing.newOrder')}</h4>
                    {/* purchaseOrder.id est un UUID réel (contrairement à Order.id
                        qui est préfixé "ORD-..."), inexploitable tel quel comme
                        référence lisible — même troncature que Purchasing.tsx. */}
                    <p className="text-slate-700">{t('purchasing.poNumber')}: <span className="font-semibold font-mono">#{purchaseOrder.id.slice(-8).toUpperCase()}</span></p>
                    <p className="text-slate-600">{t('purchasing.orderDate')}: {new Date(purchaseOrder.orderDate).toLocaleDateString(language)}</p>
                </div>
            </div>

            <DocumentTable
                columns={[
                    { label: t('bonDeLivraison.item'), key: 'productName', align: 'left' },
                    { label: t('bonDeLivraison.quantity'), key: 'quantity', align: 'center' },
                    { label: t('purchasing.quantityReceived'), key: 'quantityReceived', align: 'center' },
                    { label: t('purchasing.form.purchasePrice'), key: 'purchasePrice', align: 'right', formatter: (v) => formatCurrency(v) },
                    { label: t('bonDeLivraison.totalPrice'), key: 'total', align: 'right', formatter: (v) => formatCurrency(v) },
                ]}
                data={purchaseOrder.items.map((item) => ({
                    productName: item.productName,
                    quantity: item.quantity,
                    quantityReceived: item.quantityReceived,
                    purchasePrice: item.purchasePrice,
                    total: item.purchasePrice * item.quantity,
                }))}
                totalRow={{
                    label: t('bonDeLivraison.total'),
                    value: formatCurrency(purchaseOrder.totalAmount),
                    isHighlighted: true,
                }}
                emptyMessage={t('common.notAvailable')}
            />

            <p className="text-sm text-slate-600 italic mb-8">
                {t('bonDeCommande.amountInWords', { amount: amountToWordsFcfa(purchaseOrder.totalAmount) })}
            </p>

            {purchaseOrder.history.length > 0 && (
                <div className="mb-8">
                    <h4 className="font-semibold text-slate-700 mb-2">{t('purchasing.history.title')}</h4>
                    <div className="border border-slate-200 rounded-lg p-4 max-h-40 overflow-y-auto">
                        <ul className="space-y-2">
                            {purchaseOrder.history.map((entry, index) => (
                                <li key={index} className="text-xs text-slate-600">
                                    <span className="font-semibold">{new Date(entry.date).toLocaleDateString(language)}:</span> {entry.event}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}

            <DocumentFooter showSignature={false} subsidiary={subsidiary} />
        </div>
    );

    return (
        <DocumentPreviewModalShell
            isOpen={isOpen}
            onClose={onClose}
            title={t('purchasing.modal.detailsTitle')}
            offscreenContent={
                <div ref={contentRef}>
                    <POContent />
                </div>
            }
            onExportPdf={handleExportPdf}
            exportLabel={t('common.exportPdf')}
            onPrint={handlePrint}
            printLabel={t('common.print')}
            isPrinting={isBusy}
        >
            <POContent />
        </DocumentPreviewModalShell>
    );
};

export default PurchaseOrderDetailsModal;
