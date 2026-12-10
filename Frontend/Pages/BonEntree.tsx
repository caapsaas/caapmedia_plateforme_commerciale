import React from 'react';
import { PurchaseOrder, Subsidiary } from '../types';
import { useI18n } from '../i18n';
import DocumentPreviewModalShell from '../components/common/DocumentPreviewModalShell';
import DocumentHeader from '../components/common/DocumentHeader';
import DocumentTable from '../components/common/DocumentTable';
import DocumentFooter from '../components/common/DocumentFooter';
import DocumentWatermark from '../components/common/DocumentWatermark';
import { printElementAsPdf, exportElementToPdf } from '../utils/pdfExporter';

interface BonEntreeProps {
    purchaseOrder: PurchaseOrder;
    subsidiary: Subsidiary;
    onClose: () => void;
}

// Bon d'entrée (réception marchandises) — calqué sur
// Frontend_GMO/components/purchasing/GoodsReceiptNoteModal.tsx, simplifié :
// pas d'entité GoodsReceipt séparée ni de capture de signature électronique
// côté caapmedia (choix assumé, hors périmètre actuel) — le document reflète
// l'état cumulé de réception du bon de commande (quantityReceived par
// ligne), avec des blocs signature à remplir à la main comme sur un
// formulaire papier.
const BonEntree: React.FC<BonEntreeProps> = ({ purchaseOrder, subsidiary, onClose }) => {
    const { t, language, formatNumber } = useI18n();
    const contentRef = React.useRef<HTMLDivElement>(null);
    const [isBusy, setIsBusy] = React.useState(false);

    const handlePrint = async () => {
        if (!contentRef.current || isBusy) return;
        setIsBusy(true);
        try { await printElementAsPdf(contentRef.current); }
        finally { setIsBusy(false); }
    };

    const handleExportPdf = async () => {
        if (!contentRef.current) return;
        await exportElementToPdf(contentRef.current, `bon_entree_${purchaseOrder.id}.pdf`);
    };

    const receivedItems = purchaseOrder.items.filter((item) => item.quantityReceived > 0);
    const isFullyReceived = purchaseOrder.items.every((item) => item.quantityReceived >= item.quantity);

    // Largeur/padding A4 fixes (w-[210mm] p-8), identiques sur les 6 documents.
    const DocumentContent = () => (
        <div className="relative w-[210mm] p-8 bg-white mx-auto">
            <DocumentWatermark />

            <DocumentHeader subsidiary={subsidiary} />

            <div className="flex justify-between items-center gap-6 mb-8 mt-4 pb-4 border-b border-slate-200">
                <div>
                    <h4 className="text-2xl font-bold tracking-tight text-slate-900">{t('purchasing.goodsReceipt.title')}</h4>
                    {/* purchaseOrder.id est un UUID réel — même troncature que Purchasing.tsx/PurchaseOrderDetailsModal.tsx. */}
                    <p className="text-slate-600 mt-1">
                        {t('purchasing.poNumber')} : <span className="font-semibold font-mono">#{purchaseOrder.id.slice(-8).toUpperCase()}</span>
                    </p>
                    <p className="text-slate-600">
                        {t('purchasing.orderDate')} : {new Date(purchaseOrder.orderDate).toLocaleDateString(language)}
                    </p>
                    <p className="text-slate-600">
                        {t('purchasing.goodsReceipt.receiptDate')} : {new Date().toLocaleDateString(language)}
                    </p>
                </div>
                <div className="text-right">
                    <h5 className="uppercase text-xs text-slate-500">{t('purchasing.supplier')}</h5>
                    <p className="font-bold text-lg text-slate-800">{purchaseOrder.supplierName}</p>
                    <span className={`inline-block mt-2 px-2.5 py-0.5 rounded-full text-xs font-semibold ${isFullyReceived ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                        {isFullyReceived ? t('purchasing.status_RECEIVED') : t('purchasing.status_PARTIALLY_RECEIVED')}
                    </span>
                </div>
            </div>

            <DocumentTable
                title={t('purchasing.goodsReceipt.itemsTitle')}
                columns={[
                    { label: t('purchasing.form.product'), key: 'productName', align: 'left' },
                    { label: t('purchasing.receiveItemsModal.ordered'), key: 'quantity', align: 'center' },
                    { label: t('purchasing.goodsReceipt.quantityReceived'), key: 'quantityReceived', align: 'center' },
                ]}
                data={purchaseOrder.items.map((item) => ({
                    productName: item.productName,
                    quantity: item.quantity,
                    quantityReceived: formatNumber(item.quantityReceived),
                }))}
                emptyMessage={t('common.notAvailable')}
            />
            <p className="text-xs italic text-slate-400 -mt-6 mb-8">
                {t('purchasing.goodsReceipt.disclaimer')}
            </p>

            {/* Blocs signature — remplis à la main, pas de capture électronique (hors périmètre actuel). */}
            <div className="grid grid-cols-2 gap-12 mt-10">
                <div className="px-2">
                    <p className="text-[10px] text-slate-500 uppercase font-semibold mb-12">{t('purchasing.goodsReceipt.warehouseKeeper')}</p>
                    <div className="border-t border-slate-300 pt-2 text-center text-[10px] text-slate-400">
                        {t('purchasing.goodsReceipt.signature')}
                    </div>
                </div>
                <div className="px-2">
                    <p className="text-[10px] text-slate-500 uppercase font-semibold mb-12">{t('purchasing.goodsReceipt.supplierOrCarrier')}</p>
                    <div className="border-t border-slate-300 pt-2 text-center text-[10px] text-slate-400">
                        {t('purchasing.goodsReceipt.signature')}
                    </div>
                </div>
            </div>

            <DocumentFooter showSignature={false} subsidiary={subsidiary} />
        </div>
    );

    return (
        <DocumentPreviewModalShell
            onClose={onClose}
            title={t('purchasing.goodsReceipt.title')}
            offscreenContent={
                <div ref={contentRef}>
                    <DocumentContent />
                </div>
            }
            onExportPdf={handleExportPdf}
            exportLabel={t('common.exportPdf')}
            onPrint={handlePrint}
            printLabel={t('common.print')}
            isPrinting={isBusy}
            actionsDisabled={receivedItems.length === 0}
        >
            {receivedItems.length === 0 ? (
                <p className="text-sm text-slate-400 italic text-center py-8">{t('purchasing.goodsReceipt.noneReceivedYet')}</p>
            ) : (
                <DocumentContent />
            )}
        </DocumentPreviewModalShell>
    );
};

export default BonEntree;
