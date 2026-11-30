import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useHasRole } from '../../hooks/useHasRole';
import { useI18n } from '../../i18n';
import { getTaxSettings, updateTaxSetting } from '../../services/apiE-commerce/apitaxes';
import { TaxKind, TaxSetting, UserRole } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';

/** Taxes proposées sur les nouveaux documents de la filiale active. */
const TaxSettingsPanel: React.FC = () => {
  const { t } = useI18n();
  const { subsidiary } = useAuth();
  const { hasRole } = useHasRole();
  const toast = useToast();
  const queryClient = useQueryClient();
  const queryKey = ['tax-settings', subsidiary?.id];
  const canEdit = hasRole([UserRole.ADMIN]);

  const { data: settings = [], isLoading, isError } = useQuery<TaxSetting[]>({
    queryKey,
    queryFn: getTaxSettings,
    enabled: !!subsidiary,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: ({ kind, isEnabled }: { kind: TaxKind; isEnabled: boolean }) => updateTaxSetting(kind, isEnabled),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      toast.success(t('taxConfig.saved'));
    },
    onError: (error) => toast.error(getApiErrorMessage(error, t('taxConfig.error'))),
  });

  return (
    <section className="bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{t('taxConfig.settingsTitle')}</h3>
        <p className="text-xs text-slate-500">
          {t('taxConfig.settingsHelp')} {subsidiary?.subsidiaryName}
        </p>
      </div>
      {isLoading && <p className="text-xs text-slate-500">{t('common.loading')}</p>}
      {isError && <p className="text-xs text-rose-700">{t('taxConfig.error')}</p>}
      <ul className="divide-y divide-[var(--border)]">
        {settings.map(({ kind, isEnabled, taxName, rate }) => (
          <li key={kind}>
            <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
              <span>
                <span className="block text-sm font-medium text-slate-900">{t(`taxConfig.kinds.${kind}`)}</span>
                <span className={`block text-xs ${rate === null ? 'text-amber-700' : 'text-slate-500'}`}>
                  {rate === null
                    ? t(kind === 'AIR' ? 'taxConfig.missingAir' : 'taxConfig.missingRate')
                    : `${taxName} (${(rate * 100).toFixed(2)} %)`}
                </span>
              </span>
              <input
                type="checkbox"
                checked={isEnabled}
                disabled={!canEdit || isPending}
                onChange={(event) => mutate({ kind, isEnabled: event.target.checked })}
                className="h-4 w-4 accent-[#84CC16]"
              />
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default TaxSettingsPanel;
