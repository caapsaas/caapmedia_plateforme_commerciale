import React from 'react';
import { Order, Subsidiary } from '../types';
import { useI18n } from '../i18n';
import DocumentPreviewModalShell from '../components/common/DocumentPreviewModalShell';
import DocumentHeader from '../components/common/DocumentHeader';
import DocumentTable from '../components/common/DocumentTable';
import DocumentFooter from '../components/common/DocumentFooter';
import DocumentWatermark from '../components/common/DocumentWatermark';
import { printElementAsPdf, exportElementToPdf } from '../utils/pdfExporter';
import { amountToWordsFcfa } from '../utils/amountToWords';
import { getOrderDocumentData, getOrderPaymentLabelKey } from '../utils/orderDocuments';


interface BonDeCommandeProps {
    order: Order;
    subsidiary: Subsidiary;
    onClose: () => void;
}

const BonDeCommande: React.FC<BonDeCommandeProps> = ({ order, subsidiary, onClose }) => {
    const { t, formatCurrency, language } = useI18n();
    const bcContentRef = React.useRef<HTMLDivElement>(null);
    const [isBusy, setIsBusy] = React.useState(false);

    const documentData = getOrderDocumentData(order);

    const handlePrint = async () => {
        if (!bcContentRef.current || isBusy) return;
        setIsBusy(true);
        try { await printElementAsPdf(bcContentRef.current); }
        finally { setIsBusy(false); }
    };

    const handleExportPdf = async () => {
        if (!bcContentRef.current) return;
        await exportElementToPdf(bcContentRef.current, `bon_de_commande_${order.id}.pdf`);
    };

    const formatDate = (dateString: string | undefined) => {
        if (!dateString) return 'N/A';
        try {
            const date = new Date(dateString);
            if (isNaN(date.getTime())) {
                return 'N/A';
            }
            return date.toLocaleDateString(language, {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            });
        } catch (e) {
            return 'N/A';
        }
    };

    // Contenu du document réutilisable — largeur/padding A4 fixes (w-[210mm]
    // p-8), identiques sur les 6 documents imprimables, pour un rendu
    // cohérent aperçu/PDF/impression (voir DocumentFooter.tsx qui compense
    // ce p-8 précis pour la bande légale en bord à bord).
    const DocumentContent = () => (
        <div className="relative w-[210mm] p-8 bg-white mx-auto">
            <DocumentWatermark />
            {/* Header */}
            <DocumentHeader subsidiary={subsidiary} />
            <div className="flex justify-between items-center gap-6 mb-8 pb-4 border-b border-slate-200">
                <div>
                    <h2 className="font-bold text-2xl text-slate-900 uppercase tracking-tight">{t('bonDeCommande.title')}</h2>
                </div>
                <div className="text-right">
                    <div className="space-y-1.5 text-sm">
                        <div>
                            <p className="text-slate-500 text-[10px] font-medium uppercase tracking-wide">{t('bonDeCommande.orderNum')}</p>
                            <p className="font-semibold font-mono text-xs text-slate-900">{order.id}</p>
                        </div>
                        <p className="text-slate-600">{t('bonDeCommande.date')}: <span className="font-semibold text-slate-900">{formatDate(documentData.date)}</span></p>
                    </div>
                </div>
            </div>

            {/* Customer Info */}
            <div className="grid grid-cols-2 gap-12 mb-10">
                <div>
                    <h5 className="font-semibold text-slate-600 uppercase text-xs tracking-wide mb-3 border-b pb-2">{t('bonDeCommande.billedTo')}</h5>
                    <p className="font-bold text-lg text-slate-900">{order.customerName}</p>
                </div>
                <div>
                    <h5 className="font-semibold text-slate-600 uppercase text-xs tracking-wide mb-3 border-b pb-2">{t('bonDeCommande.paymentMethod')}</h5>
                    <p className="font-semibold text-slate-800">{t(getOrderPaymentLabelKey(order.paymentMethod))}</p>
                </div>
            </div>

            {/* Table */}
            <DocumentTable
                title={t('bonDeCommande.items')}
                columns={[
                    { label: t('bonDeCommande.item'), key: 'productName', align: 'left' },
                    { label: t('bonDeCommande.quantity'), key: 'quantity', align: 'center' },
                    { label: t('bonDeCommande.unitPrice'), key: 'unitPrice', align: 'right', formatter: (v) => formatCurrency(v) },
                    { label: t('bonDeCommande.totalPrice'), key: 'total', align: 'right', formatter: (v) => formatCurrency(v) }
                ]}
                data={documentData.items}
                totalRow={{
                    label: t('bonDeCommande.total'),
                    value: formatCurrency(documentData.totalAmount),
                    isHighlighted: true
                }}
                emptyMessage={t('bonDeCommande.noData')}
            />

            <p className="text-sm text-slate-600 italic mb-8">
                {t('bonDeCommande.amountInWords', { amount: amountToWordsFcfa(documentData.totalAmount) })}
            </p>

            {/* Footer */}
            <DocumentFooter showSignature={true} subsidiary={subsidiary} />
        </div>
    );

    return (
        <DocumentPreviewModalShell
            onClose={onClose}
            title={t('bonDeCommande.title')}
            titleId="bc-title"
            offscreenContent={
                <div ref={bcContentRef}>
                    <DocumentContent />
                </div>
            }
            onExportPdf={handleExportPdf}
            exportLabel={t('bonDeCommande.exportPdf')}
            onPrint={handlePrint}
            printLabel={t('bonDeCommande.print')}
            isPrinting={isBusy}
        >
            <DocumentContent />
        </DocumentPreviewModalShell>
    );
};

export default BonDeCommande;
