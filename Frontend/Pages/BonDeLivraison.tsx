import React from 'react';
import { Order, Subsidiary } from '../types';
import { useI18n } from '../i18n';
import DocumentPreviewModalShell from '../components/common/DocumentPreviewModalShell';
import DocumentHeader from '../components/common/DocumentHeader';
import DocumentTable from '../components/common/DocumentTable';
import DocumentFooter from '../components/common/DocumentFooter';
import DocumentWatermark from '../components/common/DocumentWatermark';
import { printElementAsPdf, exportElementToPdf } from '../utils/pdfExporter';
import ErpSelect from '../components/ui/ErpSelect';


interface BonDeLivraisonProps {
    order: Order;
    subsidiary: Subsidiary;
    initialDeliveryId?: string;
    onClose: () => void;
}

const BonDeLivraison: React.FC<BonDeLivraisonProps> = ({ order, subsidiary, initialDeliveryId, onClose }) => {
    const { t, language } = useI18n();
    const blContentRef = React.useRef<HTMLDivElement>(null);
    const [isBusy, setIsBusy] = React.useState(false);
    const deliveries = order.deliveries ?? [];
    const [selectedDeliveryId, setSelectedDeliveryId] = React.useState(() => initialDeliveryId ?? deliveries.at(-1)?.id ?? '');
    const deliveryIndex = deliveries.findIndex(record => record.id === selectedDeliveryId);
    const delivery = deliveries[deliveryIndex];

    const items = order.orderItems?.length ? order.orderItems : (order.items ?? []);

    const handlePrint = async () => {
        if (!blContentRef.current || isBusy) return;
        setIsBusy(true);
        try { await printElementAsPdf(blContentRef.current); }
        finally { setIsBusy(false); }
    };

    const handleExportPdf = async () => {
        if (!blContentRef.current) return;
        const reference = delivery ? `${order.id}-${deliveryIndex + 1}` : order.id;
        await exportElementToPdf(blContentRef.current, `bon_de_livraison_${reference}.pdf`);
    };

    const formatDate = (dateString: string | undefined) => {
        if (!dateString) return '—';
        try {
            const date = new Date(dateString);
            if (isNaN(date.getTime())) {
                return '—';
            }
            return date.toLocaleDateString(language, {
                timeZone: 'UTC',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            });
        } catch (e) {
            return '—';
        }
    };

    // Contenu du document réutilisable — rendu deux fois (capture PDF/impression
    // cachée + aperçu visible dans la modale), jamais cloné via innerHTML :
    // évite qu'un contenu caché diverge silencieusement de l'aperçu (bug corrigé
    // ici — l'ancien bloc caché codé en dur référençait un LogoComponent
    // jamais défini et plantait à l'impression/export PDF).
    // Largeur/padding A4 fixes (w-[210mm] p-8), identiques sur les 6
    // documents imprimables — voir BonDeCommande.tsx pour la même remarque.
    const DocumentContent = () => (
        <div className="relative w-[210mm] p-8 bg-white mx-auto">
            <DocumentWatermark />

            {/* Header */}
            <DocumentHeader subsidiary={subsidiary} />
            <div className="flex justify-between items-center gap-6 mb-8 pb-4 border-b border-slate-200">
                <div>
                    <h2 className="font-bold text-2xl text-slate-900 uppercase tracking-tight">{t('bonDeLivraison.documentTitle')}</h2>
                </div>
                <div className="text-right">
                    <div className="space-y-1.5 text-sm">
                        <div>
                            <p className="text-slate-500 text-[10px] font-medium uppercase tracking-wide">{t('bonDeLivraison.orderNum')}</p>
                            <p className="font-semibold font-mono text-xs text-slate-900">{order.id}</p>
                        </div>
                        {delivery && <p className="text-slate-600">{t('bonDeLivraison.deliveryNumber', { number: deliveryIndex + 1 })}</p>}
                        <p className="text-slate-600">
                            {t(delivery ? 'bonDeLivraison.deliveryDate' : 'bonDeLivraison.date')}: <span className="font-semibold text-slate-900">
                                {formatDate(delivery ? delivery.deliveredOn : order.orderDate ?? order.date)}
                            </span>
                        </p>
                    </div>
                </div>
            </div>

            {/* Customer Info */}
            <div className="mb-8">
                <h5 className="font-medium text-slate-500 uppercase text-[10px] tracking-wide mb-1">{t('bonDeLivraison.recipient')}</h5>
                <p className="font-semibold text-base text-slate-900">{order.customerName}</p>
            </div>

            {/* Table */}
            <DocumentTable
                title={t('bonDeLivraison.items')}
                columns={[
                    { label: t('bonDeLivraison.designation'), key: 'productName', align: 'left' },
                    { label: t('bonDeLivraison.orderedQuantity'), key: 'quantity', align: 'center', formatter: String },
                    { label: t('bonDeLivraison.packageCount'), key: 'packageCount', align: 'center' },
                    { label: t('bonDeLivraison.deliveredQuantity'), key: 'deliveredQuantity', align: 'center' }
                ]}
                data={delivery ? delivery.lines.map(line => ({
                    productName: line.productName,
                    quantity: line.orderedQuantity,
                    packageCount: String(line.packageCount),
                    deliveredQuantity: String(line.deliveredQuantity)
                })) : items.map(item => ({
                    productName: item.productName || item.product?.name || '—',
                    quantity: item.quantity ?? '—',
                    packageCount: '—',
                    deliveredQuantity: '—'
                }))}
                emptyMessage={t('bonDeLivraison.noData')}
            />

            
            <DocumentFooter
                message={t('bonDeLivraison.footer')}
                showSignature={true}
                subsidiary={subsidiary}
            />
        </div>
    );

    return (
        <DocumentPreviewModalShell
            onClose={onClose}
            title={t('bonDeLivraison.title')}
            titleId="bl-title"
            topBar={deliveries.length > 1 ? (
                <div className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm font-medium text-slate-700">
                    <span>{t('bonDeLivraison.chooseDelivery')}</span>
                    <ErpSelect
                        value={selectedDeliveryId}
                        onChange={setSelectedDeliveryId}
                        options={deliveries.map((record, index) => ({
                            value: record.id,
                            label: `${t('bonDeLivraison.deliveryNumber', { number: index + 1 })} · ${formatDate(record.deliveredOn)}`,
                        }))}
                        ariaLabel={t('bonDeLivraison.chooseDelivery')}
                        size="md"
                        className="min-w-[220px]"
                    />
                </div>
            ) : undefined}
            offscreenContent={
                <div ref={blContentRef}>
                    <DocumentContent />
                </div>
            }
            onExportPdf={handleExportPdf}
            exportLabel={t('bonDeLivraison.exportPdf')}
            onPrint={handlePrint}
            printLabel={t('bonDeLivraison.print')}
            isPrinting={isBusy}
        >
            <DocumentContent />
        </DocumentPreviewModalShell>
    );
};

export default BonDeLivraison;
