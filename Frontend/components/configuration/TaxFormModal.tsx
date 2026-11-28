import React, { useState, useEffect } from 'react';
import { TaxRate } from '../../types';
import { useI18n } from '../../i18n';

interface TaxFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (taxData: Omit<TaxRate, 'id'> & { id?: string }) => void;
  taxRate: TaxRate | null;
}

const TAX_PRESET_RATES = [0, 5.5, 11, 19.25, 20];

const TaxFormModal: React.FC<TaxFormModalProps> = ({ isOpen, onClose, onSave, taxRate }) => {
  const { t } = useI18n();
  const initialFormState = {
    taxRatesName: '',
    rate: 0.1925,
    isDefault: false,
    description: '',
  };
  const [formData, setFormData] = useState(initialFormState);

  useEffect(() => {
    if (taxRate) {
      setFormData({
        taxRatesName: taxRate.taxRatesName,
        rate: taxRate.rate,
        isDefault: taxRate.isDefault,
        description: taxRate.description || '',
      });
    } else {
      setFormData(initialFormState);
    }
  }, [taxRate, isOpen]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox') {
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else if (name === 'rate') {
      setFormData((prev) => ({ ...prev, [name]: (parseFloat(value) || 0) / 100 }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ id: taxRate?.id, ...formData });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xl w-full max-w-lg animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {taxRate ? t('configuration.modal.editTaxTitle') : t('configuration.modal.addTaxTitle')}
            </h3>

            <div>
              <label htmlFor="taxRatesName" className="block text-xs font-semibold text-slate-600 mb-1.5">
                {t('configuration.form.name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="taxRatesName"
                id="taxRatesName"
                value={formData.taxRatesName}
                onChange={handleChange}
                required
                placeholder="Ex : TVA Cameroun"
                className="w-full h-9 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="rate" className="block text-xs font-semibold text-slate-600">
                {t('configuration.form.rate')} (%) <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TAX_PRESET_RATES.map((preset) => {
                  const active = Math.abs(formData.rate * 100 - preset) < 0.01;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, rate: preset / 100 }))}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium tabular-nums cursor-pointer ${
                        active
                          ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold ring-1 ring-[#84CC16]'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {preset === 0 ? '0% (Exonéré)' : `${preset}%`}
                    </button>
                  );
                })}
              </div>
              <input
                type="number"
                step="0.01"
                name="rate"
                id="rate"
                value={Number((formData.rate * 100).toFixed(2))}
                onChange={handleChange}
                required
                className="w-full h-9 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
              />
            </div>

            <div>
              <label htmlFor="description" className="block text-xs font-semibold text-slate-600 mb-1.5">
                {t('configuration.form.description')}
              </label>
              <input
                type="text"
                name="description"
                id="description"
                value={formData.description}
                onChange={handleChange}
                className="w-full h-9 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
              />
            </div>

            <div className="flex items-center">
              <input
                id="isDefault"
                name="isDefault"
                type="checkbox"
                checked={formData.isDefault}
                onChange={handleChange}
                disabled={taxRate?.isDefault}
                className="h-4 w-4 accent-[#84CC16] border-slate-300 rounded disabled:opacity-50"
              />
              <label htmlFor="isDefault" className="ml-2 block text-xs font-medium text-slate-700">
                {t('configuration.form.isDefault')}
              </label>
            </div>
          </div>

          <div className="px-6 py-4 bg-slate-50/70 border-t border-[var(--border)] flex justify-end gap-2.5 rounded-b-[var(--radius-lg)]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 bg-white border border-[var(--border-strong)] text-slate-700 text-xs font-medium rounded-[var(--radius-sm)] hover:bg-slate-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="h-9 px-4 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] cursor-pointer"
            >
              {t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TaxFormModal;
