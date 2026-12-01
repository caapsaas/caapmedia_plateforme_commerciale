import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Minus, Plus, Sliders } from 'lucide-react';
import {
  getCommercialParams,
  upsertCommercialParams,
  CommercialParams,
} from '../../services/apiProduction/apiProduction';
import { useI18n } from '../../i18n';

const MARGIN_PRESETS = [
  { label: 'Volume / Prudent', min: 10, max: 25 },
  { label: 'Équilibré', min: 15, max: 45 },
  { label: 'Standard Print', min: 20, max: 55 },
  { label: 'Premium', min: 30, max: 70 },
];

const SIM_COSTS = [50000, 100000, 250000, 1000000];

const CommercialParamsManagement: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const queryClient = useQueryClient();
  const [min, setMin] = useState<number>(15);
  const [max, setMax] = useState<number>(45);
  const [depositEnabled, setDepositEnabled] = useState<boolean>(false);
  const [defaultDepositPercent, setDefaultDepositPercent] = useState<number>(50);
  const [proformaDefaultValidityDays, setProformaDefaultValidityDays] = useState<number>(15);
  const [productionSlaHours, setProductionSlaHours] = useState<number>(72);
  const [enforceMarginBlock, setEnforceMarginBlock] = useState<boolean>(true);
  const [simCost, setSimCost] = useState<number>(100000);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState(false);

  const { data: params, isLoading } = useQuery<CommercialParams | null>({
    queryKey: ['commercial-params'],
    queryFn: getCommercialParams,
    retry: false,
  });

  useEffect(() => {
    if (params) {
      setMin(Number(params.minMarginPercent));
      setMax(Number(params.maxMarginPercent));
      if (params.depositEnabled !== undefined) setDepositEnabled(params.depositEnabled);
      if (params.defaultDepositPercent !== undefined) setDefaultDepositPercent(Number(params.defaultDepositPercent));
      if (params.proformaDefaultValidityDays !== undefined) setProformaDefaultValidityDays(Number(params.proformaDefaultValidityDays));
      if (params.productionSlaHours !== undefined) setProductionSlaHours(Number(params.productionSlaHours));
      if (params.enforceMarginBlock !== undefined) setEnforceMarginBlock(params.enforceMarginBlock);
    }
  }, [params]);

  const { mutate: save, isPending } = useMutation({
    mutationFn: upsertCommercialParams,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['commercial-params'] });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    },
    onError: () => setError(t('production.commercialParams.saveError')),
  });

  const rangeValid = min >= 0 && max <= 100 && min < max;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess(false);
    if (!rangeValid) {
      setError(t('production.commercialParams.minGtMax'));
      return;
    }
    save({
      minMarginPercent: min,
      maxMarginPercent: max,
      depositEnabled,
      defaultDepositPercent,
      proformaDefaultValidityDays,
      productionSlaHours,
      enforceMarginBlock,
    });
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 h-72 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] animate-pulse" />
        <div className="lg:col-span-5 h-72 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] animate-pulse" />
      </div>
    );
  }

  const floorPrice = Math.round(simCost * (1 + min / 100));
  const midPrice = Math.round(simCost * (1 + ((min + max) / 2) / 100));
  const ceilPrice = Math.round(simCost * (1 + max / 100));

  return (
    <div className="space-y-5 w-full">
      {!params && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-[var(--radius-md)] text-xs font-medium text-amber-800">
          <Sliders className="h-4 w-4 text-amber-600 shrink-0" />
          <span>{t('production.commercialParams.notConfigured')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Gauche : Sélecteur visuel sans saisie */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-[var(--border)] rounded-[var(--radius-lg)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
        >
          <div className="p-5 sm:p-6 space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                Profils de marge prédéfinis
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MARGIN_PRESETS.map((preset) => {
                  const active = min === preset.min && max === preset.max;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setMin(preset.min);
                        setMax(preset.max);
                        setError('');
                      }}
                      className={`p-2.5 rounded-[var(--radius-md)] border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-[#F4FCE3] border-[#84CC16] text-[#2F3E00]'
                          : 'bg-slate-50/70 border-[var(--border)] text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <p className="text-xs font-semibold truncate">{preset.label}</p>
                      <p className="text-[11px] opacity-75 tabular-nums mt-0.5">
                        {preset.min} % → {preset.max} %
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Curseurs Min / Max */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-[var(--radius-md)] bg-slate-50/70 border border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    {t('production.commercialParams.minMargin')}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-slate-900">{min} %</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMin((v) => Math.max(0, v - 1))}
                    className="h-7 w-7 flex items-center justify-center rounded bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    value={min}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setMin(next);
                      if (next >= max) setMax(Math.min(100, next + 5));
                      setError('');
                    }}
                    className="flex-1 accent-[#84CC16] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setMin((v) => Math.min(max - 1, v + 1))}
                    className="h-7 w-7 flex items-center justify-center rounded bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-[var(--radius-md)] bg-slate-50/70 border border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    {t('production.commercialParams.maxMargin')}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-slate-900">{max} %</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMax((v) => Math.max(min + 1, v - 1))}
                    className="h-7 w-7 flex items-center justify-center rounded bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={max}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setMax(next);
                      if (next <= min) setMin(Math.max(0, next - 5));
                      setError('');
                    }}
                    className="flex-1 accent-[#84CC16] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setMax((v) => Math.min(100, v + 1))}
                    className="h-7 w-7 flex items-center justify-center rounded bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Piste visuelle de plage autorisée */}
            {rangeValid && (
              <div className="space-y-1.5 pt-1">
                <div className="relative h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="absolute h-full bg-[#84CC16] rounded-full transition-all duration-300"
                    style={{ left: `${min}%`, width: `${max - min}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>0 %</span>
                  <span className="text-slate-700 font-semibold">
                    Plage commerciale autorisée : {min} % → {max} %
                  </span>
                  <span>100 %</span>
                </div>
              </div>
            )}

            {/* Règles Acompte, Marge & Délais Lot 3 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div className="p-3.5 rounded-[var(--radius-md)] bg-slate-50/70 border border-[var(--border)] space-y-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-700">
                    Exiger acompte avant production
                  </span>
                  <input
                    type="checkbox"
                    checked={depositEnabled}
                    onChange={(e) => setDepositEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#84CC16] focus:ring-[#c6e911]"
                  />
                </label>
                {depositEnabled && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">Acompte minimum :</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={defaultDepositPercent}
                      onChange={(e) => setDefaultDepositPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                      className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                    />
                    <span className="text-xs font-semibold text-slate-600">%</span>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-[var(--radius-md)] bg-slate-50/70 border border-[var(--border)] space-y-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-700">
                    Bloquer si marge &lt; minimum
                  </span>
                  <input
                    type="checkbox"
                    checked={enforceMarginBlock}
                    onChange={(e) => setEnforceMarginBlock(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#84CC16] focus:ring-[#c6e911]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="block text-[10.5px] text-slate-500">Validité devis (j)</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={proformaDefaultValidityDays}
                      onChange={(e) => setProformaDefaultValidityDays(Math.max(1, Number(e.target.value) || 15))}
                      className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-500">SLA atelier (h)</span>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={productionSlaHours}
                      onChange={(e) => setProductionSlaHours(Math.max(1, Number(e.target.value) || 72))}
                      className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>
              </div>
            </div>

            {error && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-[var(--radius-sm)] text-xs text-red-700 font-medium">
                {error}
              </div>
            )}
            {success && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-[var(--radius-sm)] text-xs text-emerald-700 font-medium">
                {t('production.commercialParams.success')}
              </div>
            )}
          </div>

          <div className="px-6 py-3.5 bg-slate-50/70 border-t border-[var(--border)] flex items-center justify-between gap-3">
            {params ? (
              <p className="text-[11px] text-slate-400">
                {t('production.commercialParams.lastModified', {
                  date: new Date(params.updatedAt).toLocaleDateString('fr-FR', { dateStyle: 'medium' }),
                })}
              </p>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={isPending}
              className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-slate-900 bg-[#c6e911] rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              {isPending
                ? t('common.saving')
                : params
                  ? t('production.commercialParams.update')
                  : t('production.commercialParams.create')}
            </button>
          </div>
        </form>

        {/* Droite : Simulateur devis instantané */}
        <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-[var(--radius-lg)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-900">Simulateur d&apos;impact devis</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sélectionnez un coût de revient pour prévisualiser les prix de vente autorisés.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SIM_COSTS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSimCost(c)}
                className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium tabular-nums cursor-pointer transition-colors ${
                  simCost === c
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {formatCurrency(c)}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-slate-50 border border-[var(--border)]">
              <div>
                <p className="text-[11px] text-slate-500">Prix plancher ({min} %)</p>
                <p className="text-xs font-medium text-slate-400">Seuil minimum commercial</p>
              </div>
              <span className="text-sm font-bold tabular-nums text-slate-900">{formatCurrency(floorPrice)}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-[#F4FCE3]/60 border border-[#D9F19C]">
              <div>
                <p className="text-[11px] font-semibold text-[#3F5300]">
                  Prix cible médian ({((min + max) / 2).toFixed(1)} %)
                </p>
                <p className="text-[11px] text-[#4D6100]/80">Marge recommandée</p>
              </div>
              <span className="text-base font-bold tabular-nums text-[#2F3E00]">{formatCurrency(midPrice)}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-slate-50 border border-[var(--border)]">
              <div>
                <p className="text-[11px] text-slate-500">Prix plafond ({max} %)</p>
                <p className="text-xs font-medium text-slate-400">Plafond catalogue</p>
              </div>
              <span className="text-sm font-bold tabular-nums text-slate-900">{formatCurrency(ceilPrice)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CommercialParamsManagement;
