import React, { useState, useEffect, useMemo } from 'react';
import { FileText, X } from 'lucide-react';
import CreateProformaModal from './CreateProformaModal';
import { usePopup } from '../../context/PopupContext';
import { Opportunity, Contact, Product, OpportunityStage } from '../../types';
import { useI18n } from '../../i18n';
import { getContactsPaginated } from '../../services/apiCrm/apiCrm';
import { AsyncSelect } from '../ui/AsyncSelect';
import ErpSelect from '../ui/ErpSelect';

interface OpportunityFormModalProps {
    readOnly?: boolean;
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: Omit<Opportunity, 'id' | 'subsidiaryId' | 'userId' | 'products'> & {
        opportunityName: string;
        contactId: string;
        accountId: string;
        opportunityValue: number;
        stage: OpportunityStage;
        closeDate: string;
        productIds: string[];
    }) => void;
    opportunity: Opportunity | null;
    subsidiaryId: string;
    products: Product[];
}

const OpportunityFormModal: React.FC<OpportunityFormModalProps> = ({
    isOpen,
    onClose,
    readOnly = false,
    onSave,
    opportunity,
    subsidiaryId,
    products
}) => {
    const { t } = useI18n();
    const { showMessage } = usePopup();

    const initialFormState = {
        opportunityName: '',
        contactId: '',
        accountId: '',
        opportunityValue: 0,
        stage: OpportunityStage.QUALIFICATION,
        closeDate: new Date().toISOString().split('T')[0],
        productIds: [] as string[],
    };

    const [formData, setFormData] = useState(initialFormState);
    const [isProformaModalOpen, setIsProformaModalOpen] = useState(false);

    useEffect(() => {
        if (opportunity) {
            const { opportunityName, contactId, accountId, opportunityValue, stage, closeDate, products: oppProducts } = opportunity;
            setFormData({
                opportunityName,
                contactId,
                accountId,
                opportunityValue,
                stage,
                closeDate: closeDate ? closeDate.split('T')[0] : new Date().toISOString().split('T')[0],
                productIds: oppProducts?.map(p => p.id) || [],
            });
        } else {
            setFormData(initialFormState);
        }
    }, [opportunity, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement> | { target: { value: string; name?: string } }) => {
        const { name, value } = e.target;
        if (!name) return;
        const numValue = name === 'opportunityValue' ? parseFloat(value) : value;
        setFormData(prev => ({ ...prev, [name]: numValue }));
    };

    const handleContactChange = (value: string | undefined, option?: Contact) => {
        setFormData(prev => ({
            ...prev,
            contactId: value || '',
            accountId: option?.accountId || '',
        }));
    };

    const toggleProduct = (productId: string) => {
        if (readOnly) return;
        setFormData(prev => ({
            ...prev,
            productIds: prev.productIds.includes(productId)
                ? prev.productIds.filter(id => id !== productId)
                : [...prev.productIds, productId],
        }));
    };

    const selectedProducts = useMemo(
        () => products.filter(p => formData.productIds.includes(p.id)),
        [products, formData.productIds],
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        
        // Validation des champs requis
        if (!formData.contactId) {
            showMessage(t('popups.opportunityContact'));
            return;
        }
        
        if (!formData.opportunityName.trim()) {
            showMessage(t('popups.opportunityName'));
            return;
        }
        
        if (formData.opportunityValue <= 0) {
            showMessage(t('popups.opportunityValue'));
            return;
        }

        if (!formData.stage) {
            return;
        }
        
        // L'accountId est automatiquement récupéré depuis le contact sélectionné
        // La filtration des contacts garantit qu'un accountId existe
        
        onSave(formData);
    };

    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4"
            onClick={onClose}
        >
            <div
                className="bg-white rounded-lg shadow-xl w-full max-w-lg"
                onClick={e => e.stopPropagation()}
            >
                <form onSubmit={readOnly ? (event) => event.preventDefault() : handleSubmit}>
                    <div className="p-6">
                        <h3 className="text-lg font-bold text-slate-900">
                            {readOnly ? t('common.view') : opportunity
                                ? t('crm.opportunity.modal.editTitle')
                                : t('crm.opportunity.modal.addTitle')}
                        </h3>
                        <fieldset disabled={readOnly} className="mt-4 space-y-4 max-h-[70vh] overflow-y-auto pr-2">
                            <div>
                                <label htmlFor="opportunityName" className="block text-sm font-medium text-slate-700">
                                    {t('crm.opportunity.form.name')}
                                 <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input
                                    type="text"
                                    name="opportunityName"
                                    id="opportunityName"
                                    value={formData.opportunityName}
                                    onChange={handleChange}
                                    required
                                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                                />
                            </div>

                            <div>
                                <AsyncSelect<Contact>
                                    queryKey="opportunity-form-contacts"
                                    label={t('crm.opportunity.form.client')}
                                    placeholder={t('crm.opportunity.form.selectClient')}
                                    value={formData.contactId || undefined}
                                    onChange={handleContactChange}
                                    getOptionLabel={(c) => `${c.contactName} - ${c.company}`}
                                    getOptionValue={(c) => c.id}
                                    fetcher={async ({ page, limit, search }) => {
                                        const res = await getContactsPaginated({ page, limit, search, subsidiaryId });
                                        return { ...res, data: res.data.filter(c => c.accountId) };
                                    }}
                                />
                                <p className="text-xs text-slate-500 mt-1">
                                    Seuls les contacts avec un compte associé sont affichés
                                </p>
                            </div>

                            <div>
                                <label htmlFor="opportunityValue" className="block text-sm font-medium text-slate-700">
                                    {t('crm.opportunity.form.value')}
                                 <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input
                                    type="number"
                                    name="opportunityValue"
                                    id="opportunityValue"
                                     value={formData.opportunityValue}
                                    onChange={handleChange}
                                    required
                                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-slate-700">
                                    {t('crm.opportunity.form.stage')}
                                 <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <ErpSelect<OpportunityStage>
                                    value={formData.stage}
                                    onChange={(val) => setFormData(prev => ({ ...prev, stage: val }))}
                                    ariaLabel={t('crm.opportunity.form.stage')}
                                    disabled={readOnly}
                                    required
                                    className="mt-1 w-full"
                                    options={Object.values(OpportunityStage).map(s => ({
                                        value: s,
                                        label: t(`crm.opportunity.stages.${s}`),
                                    }))}
                                />
                            </div>

                            <div>
                                <div className="flex items-baseline justify-between gap-2">
                                    <span className="block text-sm font-medium text-slate-700">
                                        {t('crm.opportunity.form.products')}
                                    </span>
                                    {selectedProducts.length === 0 && (
                                        <span className="text-xs text-slate-400">
                                            {t('crm.opportunity.form.selectProducts')}
                                        </span>
                                    )}
                                </div>
                                {selectedProducts.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {selectedProducts.map(p => (
                                            <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-[#f2fac9] py-1 pl-2.5 pr-1.5 text-xs font-medium text-slate-700">
                                                {p.name}
                                                {!readOnly && (
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleProduct(p.id)}
                                                        aria-label={p.name}
                                                        className="rounded-full p-0.5 text-slate-500 hover:bg-white hover:text-slate-800"
                                                    >
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                )}
                                <div
                                    role="group"
                                    aria-label={t('crm.opportunity.form.products')}
                                    className="mt-2 max-h-32 overflow-y-auto rounded-md border border-slate-300 divide-y divide-slate-100"
                                >
                                    {products.length === 0 ? (
                                        <p className="px-3 py-4 text-center text-xs text-slate-400">
                                            {t('crm.opportunity.form.selectProducts')}
                                        </p>
                                    ) : (
                                        products.map(p => {
                                            const isSelected = formData.productIds.includes(p.id);
                                            return (
                                                <label
                                                    key={p.id}
                                                    className={`flex items-center gap-3 px-3 py-2 text-sm transition-colors ${readOnly ? 'cursor-not-allowed opacity-75' : 'cursor-pointer hover:bg-slate-50'} ${isSelected ? 'bg-[#f8fde8]' : ''}`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        disabled={readOnly}
                                                        checked={isSelected}
                                                        onChange={() => toggleProduct(p.id)}
                                                        className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#c6e911] focus:ring-1 focus:ring-[#c6e911]"
                                                    />
                                                    <span className="min-w-0 flex-1 truncate text-slate-700">{p.name}</span>
                                                </label>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            <div>
                                <label htmlFor="closeDate" className="block text-sm font-medium text-slate-700">
                                    {t('crm.opportunity.form.closeDate')}
                                 <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input
                                    type="date"
                                    name="closeDate"
                                    id="closeDate"
                                    value={formData.closeDate}
                                    onChange={handleChange}
                                    required
                                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                                />
                            </div>
                        </fieldset>
                    </div>

                    <div className="px-6 py-4 bg-slate-50 flex flex-wrap items-center justify-between gap-3 rounded-b-lg">
                        <div>
                            {!readOnly && opportunity && (
                                <button
                                    type="button"
                                    onClick={() => setIsProformaModalOpen(true)}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-800 text-sm font-semibold rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                    <FileText className="h-4 w-4 text-slate-600" />
                                    <span>{t('proforma.create')}</span>
                                </button>
                            )}
                        </div>
                        <div className="flex justify-end space-x-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors"
                            >
                                {t('common.cancel')}
                            </button>
                            {!readOnly && <button
                                type="submit"
                                className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors"
                            >
                                {t('common.save')}
                            </button>}
                        </div>
                    </div>
                </form>
            </div>
            {isProformaModalOpen && opportunity && (
                <CreateProformaModal
                    isOpen={isProformaModalOpen}
                    onClose={() => setIsProformaModalOpen(false)}
                    initialOriginType="opportunity"
                    initialOpportunity={opportunity}
                />
            )}
        </div>
    );
};

export default OpportunityFormModal;
