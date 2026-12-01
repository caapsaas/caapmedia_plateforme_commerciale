import React, { useState, useEffect } from 'react';
import { Contract, ContractStatus, Contact } from '../../types';
import { useI18n } from '../../i18n';
import ErpSelect from '../ui/ErpSelect';

interface ContractFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: Omit<Contract, 'id' | 'subsidiaryId'>) => void;
    contract: Contract | null;
    contacts: Contact[];
}

const ContractFormModal: React.FC<ContractFormModalProps> = ({ isOpen, onClose, onSave, contract, contacts }) => {
    const { t } = useI18n();
    const initialFormState: Omit<Contract, 'id' | 'subsidiaryId'> = {
        title: '',
        clientId: '',
        startDate: new Date().toISOString().split('T')[0],
        endDate: '',
        amount: 0,
        status: ContractStatus.DRAFT,
    };
    
    const [formData, setFormData] = useState(initialFormState);
    const [clientError, setClientError] = useState('');

    useEffect(() => {
        setClientError('');
        if (contract) {
            const { id, subsidiaryId, ...editableData } = contract;
            
            // Convertir les dates du format ISO au format YYYY-MM-DD pour les inputs de type date
            const formattedData = {
                ...editableData,
                startDate: contract.startDate ? contract.startDate.split('T')[0] : new Date().toISOString().split('T')[0],
                endDate: contract.endDate ? contract.endDate.split('T')[0] : '',
            };
            
            setFormData(formattedData);
        } else {
            setFormData(initialFormState);
        }
    }, [contract, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement> | { target: { value: string; name?: string } }) => {
        const { name, value } = e.target;
        if (!name) return;
        const numValue = name === 'amount' ? parseFloat(value) : value;
        setFormData(prev => ({ ...prev, [name]: numValue }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.clientId) {
            setClientError('Select a client');
            return;
        }
        if (!formData.status) return;
        onSave(formData);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
                <form onSubmit={handleSubmit}>
                    <div className="p-6">
                        <h3 className="text-lg font-bold text-slate-900">
                            {contract ? t('crm.contracts.modal.editTitle') : t('crm.contracts.modal.addTitle')}
                        </h3>
                        <div className="mt-4 space-y-4 max-h-[70vh] overflow-y-auto pr-2">
                            <div>
                                <label htmlFor="title" className="block text-sm font-medium text-slate-700">{t('crm.contracts.table.title')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input type="text" name="title" id="title" value={formData.title} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                            </div>
                             <div>
                                <label className="block text-sm font-medium text-slate-700">{t('crm.contracts.table.client')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <ErpSelect
                                    value={formData.clientId}
                                    onChange={(val) => {
                                        setClientError('');
                                        setFormData(prev => ({ ...prev, clientId: val }));
                                    }}
                                    ariaLabel={t('crm.contracts.table.client')}
                                    placeholder="Select a client"
                                    required
                                    error={clientError}
                                    className="mt-1 w-full"
                                    options={[
                                        { value: '', label: 'Select a client', disabled: true },
                                        ...contacts.map(c => ({
                                            value: c.id,
                                            label: [c.contactName, c.account?.accountName || c.company].filter(Boolean).join(' — '),
                                        })),
                                    ]}
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="startDate" className="block text-sm font-medium text-slate-700">{t('crm.contracts.table.startDate')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <input type="date" name="startDate" id="startDate" value={formData.startDate} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                </div>
                                <div>
                                    <label htmlFor="endDate" className="block text-sm font-medium text-slate-700">{t('crm.contracts.table.endDate')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <input type="date" name="endDate" id="endDate" value={formData.endDate} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="amount" className="block text-sm font-medium text-slate-700">{t('crm.contracts.table.amount')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input type="number" name="amount" id="amount" value={formData.amount} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700">{t('crm.contracts.table.status')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <ErpSelect<ContractStatus>
                                    value={formData.status}
                                    onChange={(val) => setFormData(prev => ({ ...prev, status: val }))}
                                    ariaLabel={t('crm.contracts.table.status')}
                                    required
                                    className="mt-1 w-full"
                                    options={Object.values(ContractStatus).map(s => ({
                                        value: s,
                                        label: t(`crm.contracts.status_${s}`),
                                    }))}
                                />
                            </div>
                        </div>
                    </div>
                    <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
                        <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors">{t('common.cancel')}</button>
                        <button type="submit" className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">{t('common.save')}</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default ContractFormModal;