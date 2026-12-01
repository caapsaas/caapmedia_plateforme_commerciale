import { getNetToPay } from '../../utils/netToPay';
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Eye,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Phone,
  UserCheck,
} from 'lucide-react';
import { Contact, ContactStatus, Contract, Order, PaymentStatus } from '../../types';
import { getOrders } from '../../services/apiE-commerce/apiOrders';
import { getContracts } from '../../services/apiCrm/apiCrm';
import { getProformasPaginated, Proforma } from '../../services/apiCrm/apiProformas';
import CreateProformaModal from './CreateProformaModal';
import ProformaTemplateModal from './ProformaTemplateModal';
import { useI18n } from '../../i18n';
import {
  DetailSplitLayout,
  MetadataGrid,
  SegmentedProgressBar,
  TabBar,
} from '../ui';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';

type DossierTab = 'orders' | 'invoices' | 'proformas' | 'contracts';

const PAYMENT_BADGE: Record<PaymentStatus, string> = {
  [PaymentStatus.PAID]: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  [PaymentStatus.PARTIALLY_PAID]: 'bg-amber-50 text-amber-700 border border-amber-200',
  [PaymentStatus.UNPAID]: 'bg-rose-50 text-rose-700 border border-rose-200',
};

export interface CustomerDossierPanelProps {
  contact: Contact;
  onClose: () => void;
  onEdit?: (contact: Contact) => void;
}

/**
 * Fiche Dossier Client 360° (inspirée du visuel Qatar Furniture) :
 * - Colonne gauche : identité, coordonnées icônées, adresse encadrée,
 * - Colonne droite haut : barre segmentée du chiffre d'affaires / règlements du client,
 * - Colonne droite bas : onglets Commandes / Factures / Proformas / Contrats avec pagination.
 */
const CustomerDossierPanel: React.FC<CustomerDossierPanelProps> = ({
  contact,
  onClose,
  onEdit,
}) => {
  const { t, formatCurrency, language } = useI18n();
  const [activeTab, setActiveTab] = useState<DossierTab>('orders');
  const [isCreateProformaOpen, setIsCreateProformaOpen] = useState(false);
  const [viewingProforma, setViewingProforma] = useState<Proforma | null>(null);

  const { data: orders = [], isLoading: isLoadingOrders } = useQuery<Order[]>({
    queryKey: ['customer-dossier-orders', contact.id],
    queryFn: () => getOrders({ customerId: contact.id }),
  });

  const { data: allContracts = [], isLoading: isLoadingContracts } = useQuery<Contract[]>({
    queryKey: ['customer-dossier-contracts', contact.subsidiaryId],
    queryFn: () => getContracts(contact.subsidiaryId),
    enabled: !!contact.subsidiaryId,
  });

  const { data: proformasRes, isLoading: isLoadingProformas } = useQuery({
    queryKey: ['customer-dossier-proformas', contact.id],
    queryFn: () => getProformasPaginated({ page: 1, limit: 50, contactId: contact.id }),
    enabled: !!contact.id,
  });

  const clientProformas = proformasRes?.data || [];

  const clientContracts = useMemo(
    () => allContracts.filter((c) => c.clientId === contact.id),
    [allContracts, contact.id],
  );

  const invoiceOrders = useMemo(
    () => orders.filter((o) => Number(o.amountPaid || 0) > 0 || o.paymentStatus === PaymentStatus.PAID),
    [orders],
  );

  const billingSummary = useMemo(() => {
    let paidAmount = 0;
    let partialAmount = 0;
    let unpaidAmount = 0;
    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;

    for (const o of orders) {
      const total = getNetToPay(o);
      const paid = Number(o.amountPaid || 0);
      if (o.paymentStatus === PaymentStatus.PAID || paid >= total) {
        paidAmount += total;
        paidCount += 1;
      } else if (paid > 0 || o.paymentStatus === PaymentStatus.PARTIALLY_PAID) {
        paidAmount += paid;
        partialAmount += Math.max(0, total - paid);
        partialCount += 1;
      } else {
        unpaidAmount += total;
        unpaidCount += 1;
      }
    }

    const totalBilled = paidAmount + partialAmount + unpaidAmount;
    return { paidAmount, partialAmount, unpaidAmount, totalBilled, paidCount, partialCount, unpaidCount };
  }, [orders]);

  const { pageItems: pageOrders, meta: ordersMeta, setPage: setOrdersPage } = useClientPagination(orders, 8);
  const { pageItems: pageInvoices, meta: invoicesMeta, setPage: setInvoicesPage } = useClientPagination(invoiceOrders, 8);
  const { pageItems: pageProformas, meta: proformasMeta, setPage: setProformasPage } = useClientPagination(clientProformas, 8);

  const initials = (contact.contactName || 'C')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'C';

  const statusLabel =
    contact.status === ContactStatus.ACTIVE
      ? 'Actif'
      : contact.status === ContactStatus.PROSPECT
        ? 'Prospect'
        : 'Inactif';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] bg-white border border-[var(--border)] text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Retour à la liste clients</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCreateProformaOpen(true)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[var(--radius-sm)] bg-white border border-[var(--border)] hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{t('proforma.create')}</span>
          </button>

          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(contact)}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[var(--radius-sm)] bg-[#c6e911] hover:bg-[#b4d60e] text-slate-900 text-xs font-semibold cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Modifier la fiche</span>
            </button>
          )}
        </div>
      </div>

      <DetailSplitLayout
        aside={
          <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
            {/* Identité */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-11 w-11 rounded-[var(--radius-md)] bg-[#F4FCE3] border border-[#DCF29D] text-[#3F5300] font-bold text-sm flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{contact.contactName}</h3>
                  <p className="text-xs text-slate-500 truncate">{contact.company || 'Client individuel'}</p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  contact.status === ContactStatus.ACTIVE
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : contact.status === ContactStatus.PROSPECT
                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                {statusLabel}
              </span>
            </div>

            {/* Grille métadonnées icônée */}
            <div className="pt-3 border-t border-[var(--border)]">
              <MetadataGrid
                columns={2}
                items={[
                  {
                    label: 'Type',
                    value: contact.company ? 'Entreprise' : 'Particulier',
                    icon: <Building2 className="h-3.5 w-3.5" />,
                  },
                  {
                    label: 'Client depuis',
                    value: contact.since ? new Date(contact.since).toLocaleDateString('fr-FR') : '—',
                    icon: <Calendar className="h-3.5 w-3.5" />,
                  },
                  {
                    label: 'Email',
                    value: contact.email || '—',
                    icon: <Mail className="h-3.5 w-3.5" />,
                  },
                  {
                    label: 'Téléphone',
                    value: contact.phone || '—',
                    icon: <Phone className="h-3.5 w-3.5" />,
                  },
                  {
                    label: 'Compte CRM',
                    value: contact.account?.accountName || 'Direct',
                    icon: <UserCheck className="h-3.5 w-3.5" />,
                  },
                  {
                    label: 'Commandes',
                    value: `${orders.length}`,
                    icon: <FileText className="h-3.5 w-3.5" />,
                  },
                ]}
              />
            </div>

            {/* Carte Adresse encadrée */}
            <div className="pt-3 border-t border-[var(--border)] space-y-2">
              <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                Adresse enregistrée
              </p>
              <div className="p-3 rounded-[var(--radius-md)] bg-sky-50/50 border border-sky-200/70 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-slate-900">{contact.company || contact.contactName}</p>
                <p className="text-slate-600">{contact.address || 'Adresse non renseignée'}</p>
                {contact.phone && <p className="text-slate-500">{contact.phone}</p>}
              </div>
            </div>
          </div>
        }
        main={
          <div className="space-y-5">
            {/* Barre segmentée Règlements & Encours */}
            <SegmentedProgressBar
              title="Situation financière des commandes"
              totalLabel={`${orders.length} commande(s)`}
              totalValue={formatCurrency(billingSummary.totalBilled)}
              segments={[
                {
                  key: 'paid',
                  label: 'Payées',
                  countLabel: `${billingSummary.paidCount}`,
                  value: billingSummary.paidAmount,
                  formattedValue: formatCurrency(billingSummary.paidAmount),
                  barClass: 'bg-emerald-500',
                  dotClass: 'bg-emerald-500',
                },
                {
                  key: 'partial',
                  label: 'Reste sur partielles',
                  countLabel: `${billingSummary.partialCount}`,
                  value: billingSummary.partialAmount,
                  formattedValue: formatCurrency(billingSummary.partialAmount),
                  barClass: 'bg-amber-400',
                  dotClass: 'bg-amber-400',
                },
                {
                  key: 'unpaid',
                  label: 'À encaisser',
                  countLabel: `${billingSummary.unpaidCount}`,
                  value: billingSummary.unpaidAmount,
                  formattedValue: formatCurrency(billingSummary.unpaidAmount),
                  barClass: 'bg-rose-500',
                  dotClass: 'bg-rose-500',
                },
              ]}
            />

            {/* Onglets Commandes / Factures / Proformas / Contrats */}
            <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
              <div className="px-5 pt-3 border-b border-[var(--border)]">
                <TabBar<DossierTab>
                  variant="underline"
                  active={activeTab}
                  onChange={setActiveTab}
                  tabs={[
                    { value: 'orders', label: `Commandes (${orders.length})` },
                    { value: 'invoices', label: `Factures (${invoiceOrders.length})` },
                    { value: 'proformas', label: `Proformas (${clientProformas.length})` },
                    { value: 'contracts', label: `Contrats (${clientContracts.length})` },
                  ]}
                />
              </div>

              {activeTab === 'orders' && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide border-b border-[var(--border)]">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Référence</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Payé</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Paiement</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {isLoadingOrders ? (
                          Array.from({ length: 4 }).map((_, i) => (
                            <tr key={i}>
                              <td colSpan={5} className="px-4 py-3">
                                <div className="h-4 bg-slate-100 rounded animate-pulse" />
                              </td>
                            </tr>
                          ))
                        ) : pageOrders.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-12 text-center text-slate-400">
                              Aucune commande pour ce client.
                            </td>
                          </tr>
                        ) : (
                          pageOrders.map((o) => (
                            <tr key={o.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                                {`CMD-${o.id.slice(0, 8)}`}
                              </td>
                              <td className="px-4 py-3 text-slate-500">
                                {new Date(o.orderDate || o.date).toLocaleDateString('fr-FR')}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                                {formatCurrency(Number(o.totalAmount || 0))}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                {formatCurrency(Number(o.amountPaid || 0))}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    PAYMENT_BADGE[o.paymentStatus] ?? 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {t(`order.paymentStatus_${o.paymentStatus}`)}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pagination meta={ordersMeta} onPageChange={setOrdersPage} />
                </>
              )}

              {activeTab === 'invoices' && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide border-b border-[var(--border)]">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">N° Facture</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Montant</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {pageInvoices.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-12 text-center text-slate-400">
                              Aucune facture émise pour ce client.
                            </td>
                          </tr>
                        ) : (
                          pageInvoices.map((inv) => (
                            <tr key={inv.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 font-bold text-[10px]">
                                  PDF
                                </span>
                                <span className="font-mono">{`INV-${inv.id.slice(0, 8)}`}</span>
                              </td>
                              <td className="px-4 py-3 text-slate-500">
                                {new Date(inv.orderDate || inv.date).toLocaleDateString('fr-FR')}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                                {formatCurrency(Number(inv.totalAmount || 0))}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    PAYMENT_BADGE[inv.paymentStatus] ?? 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {t(`order.paymentStatus_${inv.paymentStatus}`)}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pagination meta={invoicesMeta} onPageChange={setInvoicesPage} />
                </>
              )}

              {activeTab === 'proformas' && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide border-b border-[var(--border)]">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Numéro</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Statut</th>
                          <th className="px-4 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {isLoadingProformas ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              {t('common.loading')}
                            </td>
                          </tr>
                        ) : pageProformas.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-12 text-center text-slate-400">
                              {t('proforma.empty')}
                            </td>
                          </tr>
                        ) : (
                          pageProformas.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                                {p.proformaNumber} · V{p.versionNumber ?? 1}
                              </td>
                              <td className="px-4 py-3 text-slate-500">
                                {new Date(p.createdAt).toLocaleDateString(language)}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                                {formatCurrency(Number(p.totalAmount || 0))}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {t(`proforma.statuses.${p.status}`)}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => setViewingProforma(p)}
                                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  {t('proforma.actions.view')}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pagination meta={proformasMeta} onPageChange={setProformasPage} />
                </>
              )}

              {activeTab === 'contracts' && (
                <div className="p-4 space-y-2.5">
                  {isLoadingContracts ? (
                    <div className="h-24 bg-slate-50 rounded animate-pulse" />
                  ) : clientContracts.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-400">
                      Aucun contrat associé à ce client.
                    </p>
                  ) : (
                    clientContracts.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between p-3.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-slate-50/50"
                      >
                        <div>
                          <p className="text-xs font-semibold text-slate-900">{c.title}</p>
                          <p className="text-[11px] text-slate-400">
                            Du {new Date(c.startDate).toLocaleDateString('fr-FR')} au{' '}
                            {new Date(c.endDate).toLocaleDateString('fr-FR')}
                          </p>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-slate-900">
                          {formatCurrency(Number(c.amount || 0))}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        }
      />

      {isCreateProformaOpen && (
        <CreateProformaModal
          isOpen={isCreateProformaOpen}
          onClose={() => setIsCreateProformaOpen(false)}
          initialOriginType="contact"
          initialContact={contact}
        />
      )}
      <ProformaTemplateModal
        isOpen={!!viewingProforma}
        onClose={() => setViewingProforma(null)}
        proforma={viewingProforma}
      />
    </div>
  );
};

export default CustomerDossierPanel;
