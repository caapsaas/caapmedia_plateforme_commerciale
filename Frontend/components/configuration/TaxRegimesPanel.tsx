import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../context/ToastContext';
import { useHasRole } from '../../hooks/useHasRole';
import { useI18n } from '../../i18n';
import {
  createTaxRegime,
  getTaxRegimes,
  TaxRegimeInput,
  updateTaxRegime,
} from '../../services/apiE-commerce/apitaxes';
import { TaxRate, TaxRegime, UserRole } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { Badge, Button, DataTable, DataTableColumn, ErpSelect } from '../ui';

const EMPTY_REGIME: TaxRegimeInput = { code: '', name: '', airTaxRateId: null, isActive: true };
const CODE_PATTERN = '[A-Z0-9_]{2,30}';
const inputClass =
  'mt-1 w-full h-9 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 text-sm disabled:bg-slate-100';

/** Régimes fiscaux et taux d'AIR que chacun applique. */
const TaxRegimesPanel: React.FC<{ taxRates: TaxRate[] }> = ({ taxRates }) => {
  const { t } = useI18n();
  const { hasRole } = useHasRole();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<TaxRegimeInput | null>(null);
  const [isNew, setIsNew] = useState(false);
  const canEdit = hasRole([UserRole.ADMIN]);

  const { data: regimes = [], isLoading } = useQuery<TaxRegime[]>({
    queryKey: ['tax-regimes'],
    queryFn: getTaxRegimes,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (regime: TaxRegimeInput) => (isNew ? createTaxRegime(regime) : updateTaxRegime(regime)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tax-regimes'] });
      void queryClient.invalidateQueries({ queryKey: ['tax-settings'] });
      toast.success(t('taxConfig.saved'));
      setForm(null);
    },
    onError: (error) => toast.error(getApiErrorMessage(error, t('taxConfig.error'))),
  });

  const openForm = (regime: TaxRegimeInput, creating: boolean) => {
    setIsNew(creating);
    setForm({
      code: regime.code,
      name: regime.name,
      airTaxRateId: regime.airTaxRateId,
      isActive: regime.isActive,
    });
  };

  const columns: DataTableColumn<TaxRegime>[] = [
    { key: 'name', header: t('taxConfig.regime'), render: (regime) => <span className="font-medium">{regime.name}</span> },
    { key: 'code', header: t('taxConfig.code'), render: (regime) => regime.code },
    {
      key: 'air',
      header: t('taxConfig.airRate'),
      numeric: true,
      render: (regime) =>
        regime.airTaxRate ? `${(Number(regime.airTaxRate.rate) * 100).toFixed(2)} %` : t('taxConfig.undefined'),
    },
    {
      key: 'status',
      header: t('taxConfig.status'),
      render: (regime) => (
        <Badge variant={regime.isActive ? 'success' : 'neutral'}>
          {t(regime.isActive ? 'taxConfig.active' : 'taxConfig.inactive')}
        </Badge>
      ),
    },
    ...(canEdit
      ? [{
          key: 'actions',
          header: t('common.actions'),
          align: 'right' as const,
          render: (regime: TaxRegime) => (
            <Button size="sm" variant="ghost" onClick={() => openForm(regime, false)}>{t('common.edit')}</Button>
          ),
        }]
      : []),
  ];

  return (
    <section className="bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t('taxConfig.regimesTitle')}</h3>
          <p className="text-xs text-slate-500">{t('taxConfig.regimesHelp')}</p>
        </div>
        {canEdit && !form && (
          <Button size="sm" onClick={() => openForm(EMPTY_REGIME, true)}>{t('taxConfig.addRegime')}</Button>
        )}
      </div>

      {form && (
        <form
          className="grid gap-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-slate-50 p-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            mutate(form);
          }}
        >
          <label className="text-xs font-semibold text-slate-600">
            {t('taxConfig.regime')}
            <input
              required
              maxLength={255}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t('taxConfig.code')}
            <input
              required
              disabled={!isNew}
              pattern={CODE_PATTERN}
              title={t('taxConfig.codeHelp')}
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
              className={inputClass}
            />
          </label>
          <ErpSelect
            label={t('taxConfig.airRate')}
            ariaLabel={t('taxConfig.airRate')}
            value={form.airTaxRateId ?? ''}
            onChange={(id) => setForm({ ...form, airTaxRateId: id || null })}
            options={[
              { value: '', label: t('taxConfig.undefined') },
              ...taxRates
                .filter((tax) => tax.kind === 'AIR')
                .map((tax) => ({ value: tax.id, label: `${tax.taxRatesName} (${(tax.rate * 100).toFixed(2)} %)` })),
            ]}
          />
          <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-3">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              className="h-4 w-4 accent-[#84CC16]"
            />
            {t('taxConfig.active')}
          </label>
          <div className="flex justify-end gap-2 sm:col-span-3">
            <Button type="button" size="sm" variant="outline" onClick={() => setForm(null)}>{t('common.cancel')}</Button>
            <Button type="submit" size="sm" disabled={isPending}>{t('common.save')}</Button>
          </div>
        </form>
      )}

      <DataTable
        data={regimes}
        columns={columns}
        keyExtractor={(regime) => regime.code}
        isLoading={isLoading}
        emptyTitle={t('taxConfig.noRegime')}
      />
    </section>
  );
};

export default TaxRegimesPanel;
