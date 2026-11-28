import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, Minus, Percent, Plus, Search, Sparkles } from 'lucide-react';
import { TaxRate, UserRole } from '../../types';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useHasRole } from '../../hooks/useHasRole';
import { useToast } from '../../context/ToastContext';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import ConfirmationModal from '../common/ConfirmationModal';
import TaxFormModal from './TaxFormModal';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getTaxes, createTax, updateTax, deleteTax } from '../../services/apiE-commerce/apitaxes';
import { updateSubsidiary } from '../../services/apiCommon/apiSubsidiaries';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';

const IS_PRESETS = [
  { label: 'Exonéré (0%)', value: 0 },
  { label: 'PME (15%)', value: 15 },
  { label: 'Simplifié (28%)', value: 28 },
  { label: 'Réel (30%)', value: 30 },
  { label: 'Standard (33%)', value: 33 },
];

const SIM_BASES = [50000, 100000, 500000, 1000000];

const TaxManagement: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const queryClient = useQueryClient();
  const { subsidiary } = useAuth();
  const { hasRole } = useHasRole();
  const toast = useToast();
  const canEditIsRate = hasRole([UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<TaxRate | null>(null);
  const [deletingTax, setDeletingTax] = useState<TaxRate | null>(null);
  const [isRateValue, setIsRateValue] = useState(0);
  const [search, setSearch] = useState('');
  const [simBase, setSimBase] = useState(100000);
  const [simTaxId, setSimTaxId] = useState<string>('');

  useEffect(() => {
    if (subsidiary) setIsRateValue(Number(((subsidiary.taxRate ?? 0) * 100).toFixed(2)));
  }, [subsidiary?.id, subsidiary?.taxRate]);

  const { mutate: saveIsRateMutate, isPending: isSavingIsRate } = useMutation({
    mutationFn: (taxRate: number) => updateSubsidiary(subsidiary!.id, { taxRate }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subsidiaries'] });
      toast.success(t('configuration.isRateSaved'));
    },
  });

  const { data: taxRates = [], isLoading, isError } = useQuery<TaxRate[]>({
    queryKey: ['taxes'],
    queryFn: getTaxes,
  });

  useEffect(() => {
    if (!simTaxId && taxRates.length > 0) {
      const def = taxRates.find((r) => r.isDefault) ?? taxRates[0];
      if (def) setSimTaxId(def.id);
    }
  }, [taxRates, simTaxId]);

  const filteredTaxRates = useMemo(
    () =>
      taxRates.filter((tax) =>
        [tax.taxRatesName, tax.rate].some((value) =>
          String(value ?? '').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
        ),
      ),
    [taxRates, search],
  );

  const { pageItems: pageTaxRates, meta: taxMeta, setPage } = useClientPagination(filteredTaxRates, 8);

  const { mutate: saveTaxMutate } = useMutation({
    mutationFn: (taxData: Omit<TaxRate, 'id'> & { id?: string }) =>
      taxData.id ? updateTax(taxData.id, taxData) : createTax(taxData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['taxes'] });
      handleCloseModals();
    },
  });

  const { mutate: deleteTaxMutate } = useMutation({
    mutationFn: deleteTax,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['taxes'] });
      handleCloseModals();
    },
  });

  const handleCloseModals = () => {
    setIsModalOpen(false);
    setDeletingTax(null);
    setEditingTax(null);
  };

  const activeSimTax = taxRates.find((r) => r.id === simTaxId) ?? taxRates[0] ?? null;
  const simTaxAmount = activeSimTax ? Math.round(simBase * activeSimTax.rate) : 0;
  const simTtc = simBase + simTaxAmount;

  if (isError) {
    return (
      <div className="p-6 bg-rose-50 border border-rose-200 rounded-[var(--radius-lg)] text-xs text-rose-700">
        {t('common.error.load', { item: 'taxes' })}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Ligne 1 : Sélecteur IS sans frappe + Simulateur HT/TVA/TTC */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {subsidiary && (
          <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t('configuration.isRate')}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{t('configuration.isRateDescription')}</p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#F4FCE3] border border-[#D9F19C] text-[#2F3E00] text-sm font-bold tabular-nums shrink-0">
                {isRateValue.toFixed(2)} %
              </span>
            </div>

            {/* Pilules régimes fiscaux */}
            <div className="flex flex-wrap gap-1.5">
              {IS_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={!canEditIsRate}
                  onClick={() => setIsRateValue(preset.value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    Math.abs(isRateValue - preset.value) < 0.01
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Curseur + stepper + Enregistrer */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={!canEditIsRate}
                onClick={() => setIsRateValue((v) => Math.max(0, Number((v - 0.5).toFixed(2))))}
                className="h-8 w-8 flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-50"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={50}
                step={0.5}
                disabled={!canEditIsRate}
                value={Math.min(50, isRateValue)}
                onChange={(e) => setIsRateValue(parseFloat(e.target.value) || 0)}
                className="flex-1 min-w-[140px] accent-[#84CC16] cursor-pointer"
              />
              <button
                type="button"
                disabled={!canEditIsRate}
                onClick={() => setIsRateValue((v) => Math.min(100, Number((v + 0.5).toFixed(2))))}
                className="h-8 w-8 flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>

              {canEditIsRate && (
                <button
                  type="button"
                  onClick={() => saveIsRateMutate(isRateValue / 100)}
                  disabled={isSavingIsRate}
                  className="h-8 inline-flex items-center gap-1.5 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t('common.save')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Simulateur live HT → TVA → TTC */}
        <div className={`${subsidiary ? 'lg:col-span-5' : 'lg:col-span-12'} bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4`}>
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#65A30D]" />
            <h3 className="text-sm font-semibold text-slate-900">Simulateur fiscal en direct</h3>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SIM_BASES.map((base) => (
              <button
                key={base}
                type="button"
                onClick={() => setSimBase(base)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums cursor-pointer transition-colors ${
                  simBase === base ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {formatCurrency(base)}
              </button>
            ))}
          </div>

          <div className="p-3.5 rounded-[var(--radius-md)] bg-slate-50 border border-[var(--border)] space-y-2 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Montant HT</span>
              <span className="font-semibold text-slate-800 tabular-nums">{formatCurrency(simBase)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>
                {activeSimTax ? `${activeSimTax.taxRatesName} (${(activeSimTax.rate * 100).toFixed(2)}%)` : 'Aucune taxe'}
              </span>
              <span className="font-semibold text-amber-700 tabular-nums">+ {formatCurrency(simTaxAmount)}</span>
            </div>
            <div className="pt-2 border-t border-[var(--border)] flex justify-between items-baseline">
              <span className="font-semibold text-slate-900">Total TTC</span>
              <span className="text-base font-bold text-[#3F5300] tabular-nums">{formatCurrency(simTtc)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Catalogue de Taxes sous forme de cartes tactiles */}
      <div className="bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{t('configuration.taxManagement')}</h3>
            <p className="text-xs text-slate-500">Cliquez sur une règle fiscale pour la tester dans le simulateur.</p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('common.search')}
                aria-label={t('common.search')}
                className="h-9 pl-8 pr-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-slate-50/60 focus:bg-white text-xs w-48"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingTax(null);
                setIsModalOpen(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('configuration.addTax')}</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 bg-slate-50 rounded-[var(--radius-md)] animate-pulse" />
            ))}
          </div>
        ) : filteredTaxRates.length === 0 ? (
          <EmptyState icon="inbox" title={t('configuration.taxManagement')} description={t('common.notAvailable')} />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {pageTaxRates.map((tax) => {
                const isSelected = activeSimTax?.id === tax.id;
                return (
                  <div
                    key={tax.id}
                    onClick={() => setSimTaxId(tax.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSimTaxId(tax.id);
                      }
                    }}
                    className={`p-4 rounded-[var(--radius-md)] border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#F4FCE3]/50 border-[#84CC16] ring-1 ring-[#84CC16]/30'
                        : 'bg-white border-[var(--border)] hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-8 w-8 rounded-[var(--radius-sm)] bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          <Percent className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{tax.taxRatesName}</p>
                          {tax.isDefault && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#4D6100]">
                              <Sparkles className="h-2.5 w-2.5" /> Par défaut
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-lg font-bold tabular-nums text-slate-900 shrink-0">
                        {(tax.rate * 100).toFixed(2)}%
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                      <span className="text-[11px] text-slate-400 truncate max-w-[160px]">
                        {tax.description || 'Règle fiscale active'}
                      </span>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTax(tax);
                            setIsModalOpen(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-[var(--radius-sm)] cursor-pointer"
                          title={t('common.edit')}
                        >
                          <IconEdit className="h-3.5 w-3.5" />
                        </button>
                        {!tax.isDefault && (
                          <button
                            type="button"
                            onClick={() => setDeletingTax(tax)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-[var(--radius-sm)] cursor-pointer"
                            title={t('common.delete')}
                          >
                            <IconDelete className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <Pagination meta={taxMeta} onPageChange={setPage} />
          </>
        )}
      </div>

      {isModalOpen && (
        <TaxFormModal
          isOpen={isModalOpen}
          onClose={handleCloseModals}
          onSave={(taxData) => saveTaxMutate(taxData)}
          taxRate={editingTax}
        />
      )}
      {deletingTax && (
        <ConfirmationModal
          isOpen={!!deletingTax}
          onClose={handleCloseModals}
          onConfirm={() => deletingTax && deleteTaxMutate(deletingTax.id)}
          title={t('configuration.modal.deleteTaxTitle')}
          message={t('configuration.modal.deleteConfirmMessage', { itemName: deletingTax.taxRatesName })}
        />
      )}
    </div>
  );
};

export default TaxManagement;
