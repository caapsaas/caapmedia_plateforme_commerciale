import { Calculator, Check, FileText, Layers, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../i18n';
import { Contact, DiscountType, Lead, Opportunity, Product, ProductPricingTier, TaxRate } from '../../types';
import {
  createProforma,
  updateProforma,
  CreateProformaData,
  ProformaItem,
  Proforma,
  ProformaTerms,
} from '../../services/apiCrm/apiProformas';
import ProformaTermsEditor from './ProformaTermsEditor';
import {
  getContactsPaginated,
  getLeadsPaginated,
  getOpportunitiesPaginated,
  updateQuoteRequestStatus,
} from '../../services/apiCrm/apiCrm';
import { getProductPricingTiers, getProductsPaginated } from '../../services/apiE-commerce/apiProducts';
import { useVat } from '../../hooks/useVat';
import { useWithholdings } from '../../hooks/useWithholdings';
import WithholdingFields from '../common/WithholdingFields';
import {
  getCommercialParams,
  getProductionEquipments,
  resolveWorkflow,
  CommercialParams,
  EquipmentWithCost,
  ResolvedWorkflow,
} from '../../services/apiProduction/apiProduction';
import { api } from '../../services/api';
import IconPlus from '../icons/IconPlus';
import IconDelete from '../icons/IconDelete';
import IconCheckCircle from '../icons/IconCheckCircle';
import { AsyncSelect } from '../ui/AsyncSelect';
import DiscountControl, { computeDiscountAmount } from '../common/DiscountControl';
import ProductionCostModal, { ProductionCostResult } from '../ecommerce/ProductionCostModal';

const steps = ['client', 'items', 'terms', 'review'] as const;

export type ProformaOriginType = 'lead' | 'opportunity' | 'contact';

interface CreateProformaModalProps {
  isOpen: boolean;
  onClose: () => void;
  proformaToEdit?: Proforma | null;
  initialOriginType?: ProformaOriginType;
  initialLead?: Lead | null;
  initialOpportunity?: Opportunity | null;
  initialContact?: Contact | null;
  initialItems?: ProformaItem[];
  initialItemLabels?: Record<string, string>;
  initialQuoteRequestId?: string | null;
}

/** Modification d'une proforma issue de devis : ses lignes restent celles des devis. */
const withoutItems = ({ items: _items, ...rest }: CreateProformaData): Partial<CreateProformaData> => rest;

const CreateProformaModal: React.FC<CreateProformaModalProps> = ({
  isOpen,
  onClose,
  proformaToEdit = null,
  initialOriginType,
  initialLead = null,
  initialOpportunity = null,
  initialContact = null,
  initialItems,
  initialItemLabels,
  initialQuoteRequestId = null,
}) => {
  const { t, formatCurrency, language } = useI18n();
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const isEditMode = !!proformaToEdit;

  const [originType, setOriginType] = useState<ProformaOriginType>(
    initialOriginType ?? (initialOpportunity ? 'opportunity' : initialContact ? 'contact' : 'lead'),
  );
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<string>('');
  const [selectedOpportunity, setSelectedOpportunity] = useState<Opportunity | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCompany, setClientCompany] = useState('');

  const [vatRequested, setVatRequested] = useState(true);
  const vat = useVat();
  const applyTax = vat.isAvailable && vatRequested;
  const taxRate = Number((vat.rate * 100).toFixed(2));
  const [validityDays, setValidityDays] = useState(30);
  const [validityDateInput, setValidityDateInput] = useState('');
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [globalDiscountType, setGlobalDiscountType] = useState<DiscountType>('AMOUNT');
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState<ProformaTerms>({ installments: [] });
  // Lignes reprises de devis : le serveur refuse de les remplacer.
  const fromQuotes = !!proformaToEdit?.items?.some((item: { quoteId?: string | null }) => item.quoteId);

  const [items, setItems] = useState<ProformaItem[]>([]);
  const [productLabels, setProductLabels] = useState<Record<string, string>>({});
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [lineDescription, setLineDescription] = useState('');
  const [pendingProdSteps, setPendingProdSteps] = useState<unknown>(undefined);
  const [pendingMarginPercent, setPendingMarginPercent] = useState<number | undefined>(undefined);
  const [costModalWorkflow, setCostModalWorkflow] = useState<ResolvedWorkflow | null>(null);
  const [isCostModalOpen, setIsCostModalOpen] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const { data: commercialParams = null } = useQuery<CommercialParams | null>({
    queryKey: ['commercial-params'],
    queryFn: getCommercialParams,
    retry: false,
  });

  const { data: configuredEquipments = [] } = useQuery<EquipmentWithCost[]>({
    queryKey: ['equipment-configured'],
    queryFn: () => getProductionEquipments(),
    enabled: isOpen,
  });

  const { data: pricingTiers = [] } = useQuery<ProductPricingTier[]>({
    queryKey: ['product-pricing-tiers', selectedProductId],
    queryFn: () => getProductPricingTiers(selectedProductId),
    enabled: isOpen && !!selectedProductId,
  });

  // Applique la durée de validité par défaut issue des paramètres commerciaux
  useEffect(() => {
    if (isEditMode || !commercialParams?.proformaDefaultValidityDays) return;
    setValidityDays(commercialParams.proformaDefaultValidityDays);
  }, [commercialParams?.proformaDefaultValidityDays, isEditMode]);

  // Pré-remplissage depuis un raccourci CRM (Prospect / Opportunité / Client)
  useEffect(() => {
    if (!isOpen || isEditMode) return;
    setStep(0);
    setStepError(null);
    setIsSuccess(false);

    if (initialOpportunity) {
      setOriginType('opportunity');
      setSelectedOpportunityId(initialOpportunity.id);
      setSelectedOpportunity(initialOpportunity);
      const linkedContact = (initialOpportunity as Opportunity & { contact?: Contact }).contact;
      if (linkedContact) {
        setClientName(linkedContact.contactName || initialOpportunity.opportunityName);
        setClientEmail(linkedContact.email ?? '');
        setClientPhone(linkedContact.phone ?? '');
        setClientCompany(linkedContact.company ?? '');
      } else if (initialOpportunity.contactId) {
        void api
          .get<Contact>(`/crm/contacts/${initialOpportunity.contactId}`)
          .then(({ data }) => {
            setClientName(data.contactName || '');
            setClientEmail(data.email ?? '');
            setClientPhone(data.phone ?? '');
            setClientCompany(data.company ?? '');
          })
          .catch(() => {});
      }
    } else if (initialContact) {
      setOriginType('contact');
      setSelectedContactId(initialContact.id);
      setSelectedContact(initialContact);
      setClientName(initialContact.contactName);
      setClientEmail(initialContact.email ?? '');
      setClientPhone(initialContact.phone ?? '');
      setClientCompany(initialContact.company ?? '');
    } else if (initialLead) {
      setOriginType('lead');
      setSelectedLeadId(initialLead.id);
      setSelectedLead(initialLead);
      setClientName(initialLead.leadName);
      setClientEmail(initialLead.email ?? '');
      setClientPhone(initialLead.phone ?? '');
      setClientCompany(initialLead.company ?? '');
    }
    if (initialItems && initialItems.length > 0) {
      setItems(initialItems);
      if (initialItemLabels) {
        setProductLabels((prev) => ({ ...prev, ...initialItemLabels }));
      }
    }
  }, [isOpen, isEditMode, initialLead, initialOpportunity, initialContact, initialItems, initialItemLabels]);

  // Pré-remplissage en mode édition
  useEffect(() => {
    if (!isOpen || !proformaToEdit) return;

    setStep(0);
    setStepError(null);
    setIsSuccess(false);
    setOriginType(
      proformaToEdit.opportunityId
        ? 'opportunity'
        : proformaToEdit.contactId
          ? 'contact'
          : 'lead',
    );
    setSelectedLeadId(proformaToEdit.leadId || '');
    setSelectedOpportunityId(proformaToEdit.opportunityId || '');
    setSelectedContactId(proformaToEdit.contactId || '');
    setClientName(proformaToEdit.clientName);
    setClientEmail(proformaToEdit.clientEmail);
    setClientPhone(proformaToEdit.clientPhone);
    setClientCompany(proformaToEdit.clientCompany || '');
    setVatRequested(proformaToEdit.applyTax ?? Number(proformaToEdit.taxRate) > 0);
    setGlobalDiscount(Number(proformaToEdit.globalDiscount ?? 0));
    setGlobalDiscountType(proformaToEdit.globalDiscountType ?? 'AMOUNT');
    setValidityDateInput(proformaToEdit.validityDate ? proformaToEdit.validityDate.slice(0, 10) : '');
    setNotes(proformaToEdit.notes || '');
    setTerms({
      deliveryTerms: proformaToEdit.deliveryTerms ?? '',
      paymentTerms: proformaToEdit.paymentTerms ?? '',
      installments: (proformaToEdit.installments ?? []).map((row) => ({
        label: row.label,
        trigger: row.trigger,
        days: row.days ?? undefined,
        dueDate: row.dueDate ?? undefined,
        percent: Number(row.percent),
      })),
    });
    setItems(
      (proformaToEdit.items || []).map((item: any) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discount ?? 0),
        discountType: item.discountType ?? 'AMOUNT',
        assemblyPrice: item.assemblyPrice != null ? Number(item.assemblyPrice) : undefined,
        productionStepsJson: item.productionStepsJson ?? undefined,
        marginPercent: item.marginPercent != null ? Number(item.marginPercent) : undefined,
        description: item.description || '',
      })),
    );
    setProductLabels((prev) => {
      const next = { ...prev };
      for (const item of proformaToEdit.items || []) {
        if (item.product) next[item.productId] = `${item.product.name} (${item.product.category})`;
      }
      return next;
    });
  }, [isOpen, proformaToEdit]);

  // Suggestion automatique de palier dégressif quand la quantité change
  const matchingTier = useMemo(() => {
    if (!pricingTiers.length || quantity <= 0) return null;
    const eligible = pricingTiers
      .filter((tier) => tier.isActive !== false && quantity >= tier.minQuantity)
      .sort((a, b) => b.minQuantity - a.minQuantity);
    return eligible[0] ?? null;
  }, [pricingTiers, quantity]);

  const mutation = useMutation({
    mutationFn: (data: CreateProformaData) =>
      isEditMode ? updateProforma(proformaToEdit!.id, fromQuotes ? withoutItems(data) : data) : createProforma(data),
    onSuccess: async () => {
      if (!isEditMode && initialQuoteRequestId) {
        await updateQuoteRequestStatus(initialQuoteRequestId, 'QUOTED').catch(() => {});
        queryClient.invalidateQueries({ queryKey: ['quote-requests'] });
      }
      queryClient.invalidateQueries({ queryKey: ['proformas'] });
      setIsSuccess(true);
    },
  });

  const handleOriginChange = (next: ProformaOriginType) => {
    setOriginType(next);
    setStepError(null);
    if (next !== 'lead') {
      setSelectedLeadId('');
      setSelectedLead(null);
    }
    if (next !== 'opportunity') {
      setSelectedOpportunityId('');
      setSelectedOpportunity(null);
    }
    if (next !== 'contact') {
      setSelectedContactId('');
      setSelectedContact(null);
    }
  };

  const handleSelectLead = (leadId: string | undefined, lead?: Lead) => {
    setSelectedLeadId(leadId ?? '');
    setSelectedLead(lead ?? null);
    if (lead) {
      setClientName(lead.leadName);
      setClientEmail(lead.email ?? '');
      setClientPhone(lead.phone ?? '');
      setClientCompany(lead.company);
    }
  };

  const handleSelectOpportunity = async (oppId: string | undefined, opp?: Opportunity) => {
    setSelectedOpportunityId(oppId ?? '');
    setSelectedOpportunity(opp ?? null);
    if (!opp) return;
    const linked = (opp as Opportunity & { contact?: Contact }).contact;
    if (linked) {
      setClientName(linked.contactName);
      setClientEmail(linked.email ?? '');
      setClientPhone(linked.phone ?? '');
      setClientCompany(linked.company ?? '');
      return;
    }
    if (opp.contactId) {
      try {
        const { data } = await api.get<Contact>(`/crm/contacts/${opp.contactId}`);
        setClientName(data.contactName);
        setClientEmail(data.email ?? '');
        setClientPhone(data.phone ?? '');
        setClientCompany(data.company ?? '');
      } catch {
        setClientName(opp.opportunityName);
      }
    }
  };

  const handleSelectContact = (contactId: string | undefined, contact?: Contact) => {
    setSelectedContactId(contactId ?? '');
    setSelectedContact(contact ?? null);
    if (contact) {
      setClientName(contact.contactName);
      setClientEmail(contact.email ?? '');
      setClientPhone(contact.phone ?? '');
      setClientCompany(contact.company ?? '');
    }
  };

  const handleSelectProduct = (productId: string | undefined, product?: Product) => {
    setSelectedProductId(productId ?? '');
    setSelectedProduct(product ?? null);
    setPendingProdSteps(undefined);
    setPendingMarginPercent(undefined);
    if (product) {
      setProductLabels((prev) => ({ ...prev, [product.id]: `${product.name} (${product.category})` }));
    }
  };

  const handleOpenCostEstimator = async () => {
    if (!selectedProductId) return;
    try {
      const resolved = await resolveWorkflow(selectedProductId);
      setCostModalWorkflow(resolved);
    } catch {
      setCostModalWorkflow(null);
    }
    setIsCostModalOpen(true);
  };

  const handleCostConfirm = (result: ProductionCostResult) => {
    const computedUnit =
      quantity > 0
        ? Math.round((result.summary.finalPrice / quantity) * 100) / 100
        : result.summary.finalPrice;
    setUnitPrice(computedUnit);
    setPendingProdSteps(result.steps);
    setPendingMarginPercent(result.summary.marginPercent);
    setIsCostModalOpen(false);
  };

  const handleAddProduct = () => {
    if (!selectedProductId || quantity <= 0 || unitPrice <= 0) return;

    const newItem: ProformaItem = {
      productId: selectedProductId,
      quantity,
      unitPrice,
      discount: 0,
      discountType: 'AMOUNT',
      assemblyPrice: 0,
      productionStepsJson: pendingProdSteps,
      marginPercent: pendingMarginPercent,
      description: lineDescription.trim(),
    };

    setItems([...items, newItem]);
    setSelectedProductId('');
    setSelectedProduct(null);
    setQuantity(1);
    setUnitPrice(0);
    setLineDescription('');
    setPendingProdSteps(undefined);
    setPendingMarginPercent(undefined);
  };

  const handleUpdateLine = (index: number, patch: Partial<ProformaItem>) => {
    setItems((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const getLineNet = (item: ProformaItem) => {
    const gross = item.quantity * item.unitPrice;
    const disc = computeDiscountAmount(gross, item.discount ?? 0, item.discountType ?? 'AMOUNT');
    return Math.max(0, Math.round((gross - disc + (item.assemblyPrice ?? 0)) * 100) / 100);
  };

  const { linesSum, globalDiscountAmount, subtotal, taxAmount, total } = useMemo(() => {
    const sumLines =
      Math.round(items.reduce((sum, item) => sum + getLineNet(item), 0) * 100) / 100;
    const gDisc = computeDiscountAmount(sumLines, globalDiscount, globalDiscountType);
    const totalAmt = Math.max(0, Math.round((sumLines - gDisc) * 100) / 100);
    const effectiveRate = applyTax ? Math.max(0, taxRate) : 0;
    const tAmt =
      effectiveRate > 0
        ? Math.round(((totalAmt * effectiveRate) / (100 + effectiveRate)) * 100) / 100
        : 0;
    const subAmt = Math.round((totalAmt - tAmt) * 100) / 100;
    return {
      linesSum: sumLines,
      globalDiscountAmount: gDisc,
      subtotal: subAmt,
      taxAmount: tAmt,
      total: totalAmt,
    };
  }, [items, globalDiscount, globalDiscountType, applyTax, taxRate]);
  const withholdings = useWithholdings(subtotal, taxAmount, applyTax);

  useEffect(() => {
    withholdings.load(proformaToEdit ?? undefined);
    // Uniquement au changement de document : les choix saisis sont conservés.
  }, [proformaToEdit?.id, isOpen]);

  const hasSelectedOrigin =
    (originType === 'lead' && !!selectedLeadId) ||
    (originType === 'opportunity' && !!selectedOpportunityId) ||
    (originType === 'contact' && !!selectedContactId) ||
    isEditMode;

  const handleNext = () => {
    if (
      step === 0 &&
      (!hasSelectedOrigin ||
        !clientName.trim() ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim()) ||
        !clientPhone.trim())
    ) {
      setStepError(t('proforma.form.clientRequired'));
      return;
    }
    if (step === 1 && items.length === 0) {
      setStepError(t('proforma.form.itemsRequired'));
      return;
    }
    if (
      step === 2 &&
      (!isEditMode && validityDays < 1)
    ) {
      setStepError(t('proforma.form.termsInvalid'));
      return;
    }
    setStepError(null);
    setStep(step + 1);
  };

  const handleSubmit = () => {
    mutation.mutate({
      ...(originType === 'lead' && selectedLeadId ? { leadId: selectedLeadId } : {}),
      ...(originType === 'opportunity' && selectedOpportunityId
        ? { opportunityId: selectedOpportunityId }
        : {}),
      ...(originType === 'contact' && selectedContactId ? { contactId: selectedContactId } : {}),
      clientName: clientName.trim(),
      clientEmail: clientEmail.trim(),
      clientPhone: clientPhone.trim(),
      clientCompany,
      items,
      applyTax,
      ...withholdings.choices,
      globalDiscount,
      globalDiscountType,
      ...(isEditMode && validityDateInput
        ? { validityDate: new Date(`${validityDateInput}T23:59:59`).toISOString() }
        : !isEditMode
          ? { validityDays }
          : {}),
      notes,
      ...terms,
      deliveryTerms: terms.deliveryTerms?.trim() || undefined,
      paymentTerms: terms.paymentTerms?.trim() || undefined,
    });
  };

  if (!isOpen) return null;

  const close = () => {
    if (!mutation.isPending) onClose();
  };

  return (
    <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proforma-form-title"
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#c6e911]/25 text-slate-900">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 id="proforma-form-title" className="mr-auto text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            {t(
              isSuccess
                ? isEditMode
                  ? 'proforma.form.updated'
                  : 'proforma.form.created'
                : isEditMode
                  ? 'proforma.form.edit'
                  : 'proforma.form.create',
            )}
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={mutation.isPending}
            aria-label={t('common.close')}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {!isSuccess && (
          <ol className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:gap-2 sm:px-6">
            {steps.map((name, index) => (
              <li
                key={name}
                aria-current={step === index ? 'step' : undefined}
                className={`flex min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-1.5 text-center text-[11px] font-semibold sm:flex-row sm:gap-2 sm:px-2 sm:text-left sm:text-xs ${step === index ? 'bg-white ring-1 ring-slate-200' : ''}`}
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${step === index ? 'bg-[var(--brand)] text-[var(--brand-foreground)]' : index < step ? 'bg-[#c6e911]/35 text-slate-900' : 'bg-slate-200 text-slate-600'}`}
                >
                  {index < step ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
                </span>
                <span className={step === index ? 'text-slate-900' : 'text-slate-600'}>
                  {t(`proforma.form.steps.${name}`)}
                </span>
              </li>
            ))}
          </ol>
        )}

        {isSuccess ? (
          <div className="p-8 text-center">
            <IconCheckCircle className="h-16 w-16 mx-auto text-green-500 mb-4" />
            <button
              type="button"
              onClick={close}
              className="rounded-md bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-foreground)] hover:brightness-95"
            >
              {t('common.close')}
            </button>
          </div>
        ) : (
          <div key={step} className="min-h-0 overflow-y-auto p-4 space-y-5 sm:p-6">
            {step === 0 && (
              <>
                {!isEditMode && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Origine du devis *
                    </label>
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
                      {(
                        [
                          { id: 'lead', label: 'Prospect (Lead)' },
                          { id: 'opportunity', label: 'Opportunité' },
                          { id: 'contact', label: 'Client existant' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleOriginChange(opt.id)}
                          className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                            originType === opt.id
                              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  {isEditMode ? (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.clientName')}
                      </label>
                      <p className="px-4 py-2 bg-slate-100 rounded-md text-slate-700 text-sm">
                        {clientName} ({clientCompany || '—'})
                      </p>
                    </div>
                  ) : originType === 'lead' ? (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.lead')} *
                      </label>
                      <AsyncSelect<Lead>
                        queryKey="proforma-leads"
                        placeholder={t('proforma.form.leadPlaceholder')}
                        value={selectedLeadId || undefined}
                        defaultOptions={selectedLead ? [selectedLead] : []}
                        onChange={handleSelectLead}
                        getOptionLabel={(l) => `${l.leadName} (${l.company})`}
                        getOptionValue={(l) => l.id}
                        fetcher={({ page, limit, search }) => getLeadsPaginated({ page, limit, search })}
                      />
                    </div>
                  ) : originType === 'opportunity' ? (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        Opportunité CRM *
                      </label>
                      <AsyncSelect<Opportunity>
                        queryKey="proforma-opportunities"
                        placeholder="Sélectionner une opportunité"
                        value={selectedOpportunityId || undefined}
                        defaultOptions={selectedOpportunity ? [selectedOpportunity] : []}
                        onChange={handleSelectOpportunity}
                        getOptionLabel={(o) => `${o.opportunityName} (${formatCurrency(o.opportunityValue)})`}
                        getOptionValue={(o) => o.id}
                        fetcher={({ page, limit, search }) => getOpportunitiesPaginated({ page, limit, search })}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        Client enregistré *
                      </label>
                      <AsyncSelect<Contact>
                        queryKey="proforma-contacts"
                        placeholder="Sélectionner un client"
                        value={selectedContactId || undefined}
                        defaultOptions={selectedContact ? [selectedContact] : []}
                        onChange={handleSelectContact}
                        getOptionLabel={(c) => `${c.contactName}${c.company ? ` (${c.company})` : ''}`}
                        getOptionValue={(c) => c.id}
                        fetcher={({ page, limit, search }) => getContactsPaginated({ page, limit, search })}
                      />
                    </div>
                  )}
                </div>

                {hasSelectedOrigin && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="proforma-clientName" className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.clientName')} *
                      </label>
                      <input
                        id="proforma-clientName"
                        type="text"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                    <div>
                      <label htmlFor="proforma-email" className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.email')} *
                      </label>
                      <input
                        id="proforma-email"
                        type="email"
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                    <div>
                      <label htmlFor="proforma-phone" className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.phone')} *
                      </label>
                      <input
                        id="proforma-phone"
                        type="tel"
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                    <div>
                      <label htmlFor="proforma-company" className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.company')}
                      </label>
                      <input
                        id="proforma-company"
                        type="text"
                        value={clientCompany}
                        onChange={(e) => setClientCompany(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {step === 1 && (
              <div className="space-y-4">
                {fromQuotes && (
                  <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    {t('proformaTerms.linesFromQuotes')}
                  </p>
                )}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      {t('proforma.form.product')}
                    </label>
                    <AsyncSelect<Product>
                      queryKey="proforma-products"
                      placeholder={t('proforma.form.productPlaceholder')}
                      value={selectedProductId || undefined}
                      onChange={handleSelectProduct}
                      defaultOptions={selectedProduct ? [selectedProduct] : []}
                      getOptionLabel={(p) => `${p.name} (${p.category})`}
                      getOptionValue={(p) => p.id}
                      fetcher={({ page, limit, search }) => getProductsPaginated({ page, limit, search })}
                    />
                  </div>

                  {/* Paliers tarifaires dégressifs configurés sur le service */}
                  {selectedProductId && pricingTiers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 mr-1">
                        <Layers className="h-3.5 w-3.5 text-slate-400" />
                        Paliers :
                      </span>
                      {pricingTiers.map((tier) => {
                        const isBest = matchingTier?.id === tier.id;
                        return (
                          <button
                            key={tier.id}
                            type="button"
                            onClick={() => {
                              if (quantity < tier.minQuantity) setQuantity(tier.minQuantity);
                              setUnitPrice(Number(tier.unitPrice));
                            }}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                              isBest
                                ? 'bg-[#c6e911]/30 border-[#adc40f] text-slate-900'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {tier.minQuantity}+ → {formatCurrency(Number(tier.unitPrice))}
                            {tier.label ? ` (${tier.label})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <label htmlFor="proforma-quantity" className="block text-xs font-medium text-slate-700 mb-1">
                        {t('proforma.form.quantity')}
                      </label>
                      <input
                        id="proforma-quantity"
                        type="number"
                        min="1"
                        value={quantity}
                        onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 1)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="proforma-unitPrice" className="block text-xs font-medium text-slate-700">
                          {t('proforma.form.unitPrice')} (FCFA)
                        </label>
                        {selectedProductId && (
                          <button
                            type="button"
                            onClick={handleOpenCostEstimator}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline decoration-[#c6e911] underline-offset-2 cursor-pointer"
                          >
                            <Calculator className="h-3 w-3" />
                            Calculer coût
                          </button>
                        )}
                      </div>
                      <input
                        id="proforma-unitPrice"
                        type="number"
                        min="0"
                        value={unitPrice}
                        onChange={(e) => setUnitPrice(parseFloat(e.target.value) || 0)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="proforma-lineDesc" className="block text-xs font-medium text-slate-700 mb-1">
                        Précision (optionnel)
                      </label>
                      <input
                        id="proforma-lineDesc"
                        type="text"
                        value={lineDescription}
                        onChange={(e) => setLineDescription(e.target.value)}
                        placeholder="Format, finition..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-end">
                      <button
                        type="button"
                        onClick={handleAddProduct}
                        disabled={!selectedProductId || quantity <= 0 || unitPrice <= 0}
                        className="w-full px-3 py-2 bg-[#c6e911] text-slate-900 text-sm font-semibold rounded-lg hover:bg-[#adc40f] disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <IconPlus className="h-4 w-4" />
                        {t('proforma.form.addItem')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Liste des articles + remises par ligne */}
                {items.length > 0 && (
                  <div className="space-y-3">
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                      {items.map((item, idx) => {
                        const gross = item.quantity * item.unitPrice;
                        const net = getLineNet(item);
                        return (
                          <div key={idx} className="p-3 space-y-2">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-slate-900">
                                  {productLabels[item.productId] || item.productId}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {item.quantity} × {formatCurrency(item.unitPrice, 2)}
                                  {item.marginPercent != null && (
                                    <span className="ml-2 text-emerald-700 font-medium">
                                      · Marge {item.marginPercent}%
                                    </span>
                                  )}
                                  {item.description && ` · ${item.description}`}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-sm font-bold text-slate-900 tabular-nums">
                                  {formatCurrency(net, 2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(idx)}
                                  aria-label={t('proforma.form.removeItem')}
                                  className="rounded p-1 text-red-600 hover:bg-red-50 hover:text-red-800 cursor-pointer"
                                >
                                  <IconDelete className="h-4 w-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-12 items-start">
                              <div className="sm:col-span-9">
                                <DiscountControl
                                  compact
                                  label="Remise ligne"
                                  grossAmount={gross}
                                  discount={item.discount ?? 0}
                                  discountType={item.discountType ?? 'AMOUNT'}
                                  onChange={(discount, discountType) =>
                                    handleUpdateLine(idx, { discount, discountType })
                                  }
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Finition / Assemblage
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.assemblyPrice || ''}
                                  onChange={(e) =>
                                    handleUpdateLine(idx, {
                                      assemblyPrice: Math.max(0, parseFloat(e.target.value) || 0),
                                    })
                                  }
                                  placeholder="0 FCFA"
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#c6e911] focus:outline-none focus:ring-1 focus:ring-[#c6e911]"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <DiscountControl
                      allowTargetPrice
                      label="Remise globale sur le devis"
                      grossAmount={linesSum}
                      discount={globalDiscount}
                      discountType={globalDiscountType}
                      onChange={(disc, discType) => {
                        setGlobalDiscount(disc);
                        setGlobalDiscountType(discType);
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                {vat.isAvailable && (
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold text-slate-900">
                      Appliquer la TVA sur ce devis
                    </span>
                    <span className="block text-xs text-slate-500">
                      Décochez pour établir une proforma nette sans TVA (exonérée / hors taxe client).
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={applyTax}
                    onChange={(e) => setVatRequested(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#c6e911] focus:ring-[#c6e911]"
                  />
                </label>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  {!isEditMode ? (
                    <div>
                      <label htmlFor="proforma-validity" className="block text-sm font-medium text-slate-700 mb-2">
                        {t('proforma.form.validity')}
                      </label>
                      <input
                        id="proforma-validity"
                        type="number"
                        min="1"
                        value={validityDays}
                        onChange={(e) => setValidityDays(parseInt(e.target.value, 10) || 30)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="proforma-validityDate" className="block text-sm font-medium text-slate-700 mb-2">
                        Date limite de validité
                      </label>
                      <input
                        id="proforma-validityDate"
                        type="date"
                        value={validityDateInput}
                        onChange={(e) => setValidityDateInput(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="proforma-notes" className="block text-sm font-medium text-slate-700 mb-2">
                    {t('proforma.form.notes')}
                  </label>
                  <textarea
                    id="proforma-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                    placeholder={t('proforma.form.notesPlaceholder')}
                  />
                </div>

                <ProformaTermsEditor value={terms} onChange={setTerms} totalTtc={total} />
              </div>
            )}

            {step === 3 && (
              <>
                <div className="space-y-1 text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">{clientName}</p>
                  {clientCompany && <p>{clientCompany}</p>}
                  <p className="break-words">{clientEmail}</p>
                  <p>{clientPhone}</p>
                  {notes && <p className="whitespace-pre-wrap break-words pt-2">{notes}</p>}
                </div>
                <ul className="divide-y divide-slate-200 text-sm">
                  {items.map((item, index) => (
                    <li key={index} className="flex justify-between gap-4 py-2">
                      <div>
                        <span>
                          {item.quantity} × {productLabels[item.productId] || item.productId}
                        </span>
                        {(Number(item.discount || 0) > 0 || Number(item.assemblyPrice || 0) > 0) && (
                          <p className="text-xs text-slate-500">
                            {Number(item.discount || 0) > 0 &&
                              `Remise : -${item.discount}${item.discountType === 'PERCENT' ? '%' : ' FCFA'}`}
                            {Number(item.discount || 0) > 0 && Number(item.assemblyPrice || 0) > 0 && ' · '}
                            {Number(item.assemblyPrice || 0) > 0 &&
                              `Assemblage : +${formatCurrency(Number(item.assemblyPrice))}`}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 font-semibold">{formatCurrency(getLineNet(item), 2)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-slate-600">
                  {isEditMode
                    ? t('proforma.form.validUntil', {
                        date: new Date(
                          validityDateInput ? `${validityDateInput}T12:00:00` : proformaToEdit!.validityDate,
                        ).toLocaleDateString(language),
                      })
                    : t('proforma.form.validitySummary', { days: validityDays })}
                </p>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  {globalDiscountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Remise globale</span>
                      <span className="font-semibold">-{formatCurrency(globalDiscountAmount, 2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{t('proforma.form.subtotal')}</span>
                    <span className="font-semibold">{formatCurrency(subtotal, 2)}</span>
                  </div>
                  {applyTax && (
                    <div className="flex justify-between">
                      <span>{t('proforma.form.taxAmount', { rate: taxRate })}</span>
                      <span className="font-semibold">{formatCurrency(taxAmount, 2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 border-t border-slate-200 pt-3 text-base text-slate-900">
                    <span className="font-bold">{t('proforma.form.lineTotal')}</span>
                    <span className="font-bold text-slate-900">{formatCurrency(total, 2)}</span>
                  </div>
                  <WithholdingFields withholdings={withholdings} totalAmount={total} />
                </div>
              </>
            )}
            {(stepError || mutation.isError) && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                {stepError || t('proforma.form.saveError')}
              </p>
            )}
          </div>
        )}

        {!isSuccess && (
          <div className="flex justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={
                step === 0
                  ? close
                  : () => {
                      setStepError(null);
                      mutation.reset();
                      setStep(step - 1);
                    }
              }
              disabled={mutation.isPending}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              {t(step === 0 ? 'common.cancel' : 'proforma.form.previous')}
            </button>
            <button
              type="button"
              onClick={step === steps.length - 1 ? handleSubmit : handleNext}
              disabled={mutation.isPending}
              className="rounded-md bg-[#c6e911] px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-[#adc40f] disabled:opacity-50"
            >
              {t(
                mutation.isPending
                  ? 'common.loading'
                  : step < steps.length - 1
                    ? 'proforma.form.next'
                    : isEditMode
                      ? 'proforma.form.save'
                      : 'proforma.form.create',
              )}
            </button>
          </div>
        )}
      </div>

      {isCostModalOpen && selectedProduct && (
        <ProductionCostModal
          productName={selectedProduct.name}
          configuredEquipments={configuredEquipments}
          commercialParams={commercialParams}
          resolvedWorkflow={costModalWorkflow}
          onConfirm={handleCostConfirm}
          onClose={() => setIsCostModalOpen(false)}
        />
      )}
    </div>
  );
};

export default CreateProformaModal;
