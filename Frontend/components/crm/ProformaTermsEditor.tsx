import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ErpSelect } from '../ui';
import { useI18n } from '../../i18n';
import {
    INSTALLMENT_TRIGGERS,
    InstallmentTrigger,
    ProformaInstallmentInput,
    ProformaTerms,
} from '../../services/apiCrm/apiProformas';

interface ProformaTermsEditorProps {
    value: ProformaTerms;
    onChange: (value: ProformaTerms) => void;
    /** Total TTC pour afficher le montant indicatif de chaque échéance. */
    totalTtc: number;
    disabled?: boolean;
}

const FULL_PERCENT = 100;
const MAX_INSTALLMENTS = 12;
const PERCENT_EPSILON = 0.001;
const fieldClass =
    'h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 disabled:bg-slate-50';

/** Somme des pourcentages : l'envoi exige exactement 100 %. */
export const installmentsTotal = (rows: ProformaInstallmentInput[] = []) =>
    rows.reduce((sum, row) => sum + (Number(row.percent) || 0), 0);

export const isScheduleComplete = (rows: ProformaInstallmentInput[] = []) =>
    rows.length === 0 || Math.abs(installmentsTotal(rows) - FULL_PERCENT) < PERCENT_EPSILON;

/** Conditions commerciales imprimées et échéancier de paiement d'une proforma. */
const ProformaTermsEditor: React.FC<ProformaTermsEditorProps> = ({ value, onChange, totalTtc, disabled = false }) => {
    const { t, formatCurrency } = useI18n();
    const rows = value.installments ?? [];
    const setRows = (installments: ProformaInstallmentInput[]) => onChange({ ...value, installments });
    const update = (index: number, patch: Partial<ProformaInstallmentInput>) =>
        setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    const add = () =>
        setRows([
            ...rows,
            {
                label: rows.length ? t('proformaTerms.balance') : t('proformaTerms.deposit'),
                trigger: rows.length ? 'ON_DELIVERY' : 'ON_ORDER',
                percent: Math.max(0, Math.round((FULL_PERCENT - installmentsTotal(rows)) * 100) / 100),
            },
        ]);
    const total = installmentsTotal(rows);
    const complete = isScheduleComplete(rows);

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700">
                    {t('proformaTerms.deliveryTerms')}
                    <input
                        className={`${fieldClass} mt-1`}
                        maxLength={255}
                        disabled={disabled}
                        placeholder={t('proformaTerms.deliveryPlaceholder')}
                        value={value.deliveryTerms ?? ''}
                        onChange={(e) => onChange({ ...value, deliveryTerms: e.target.value })}
                    />
                </label>
                <label className="text-sm font-medium text-slate-700">
                    {t('proformaTerms.paymentTerms')}
                    <input
                        className={`${fieldClass} mt-1`}
                        maxLength={255}
                        disabled={disabled}
                        placeholder={t('proformaTerms.paymentPlaceholder')}
                        value={value.paymentTerms ?? ''}
                        onChange={(e) => onChange({ ...value, paymentTerms: e.target.value })}
                    />
                </label>
            </div>

            <div>
                <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-800">{t('proformaTerms.schedule')}</h4>
                    {rows.length > 0 && (
                        <span className={`text-xs font-semibold tabular-nums ${complete ? 'text-green-700' : 'text-amber-700'}`} role="status">
                            {t('proformaTerms.totalPercent', { total: Math.round(total * 100) / 100 })}
                        </span>
                    )}
                </div>
                {rows.length === 0 && <p className="rounded-[var(--radius-md)] bg-slate-50 p-3 text-sm text-slate-500">{t('proformaTerms.noSchedule')}</p>}
                <div className="space-y-2">
                    {rows.map((row, index) => (
                        <div key={index} className="grid grid-cols-2 items-end gap-2 rounded-[var(--radius-md)] border border-[var(--border)] p-2 sm:grid-cols-[1fr_170px_110px_80px_110px_32px]">
                            <label className="text-[11px] font-medium text-slate-500">
                                {t('proformaTerms.label')}
                                <input className={fieldClass} maxLength={120} disabled={disabled} value={row.label} onChange={(e) => update(index, { label: e.target.value })} />
                            </label>
                            <div className="text-[11px] font-medium text-slate-500">
                                {t('proformaTerms.when')}
                                <ErpSelect
                                    ariaLabel={t('proformaTerms.when')}
                                    value={row.trigger}
                                    disabled={disabled}
                                    onChange={(trigger) => update(index, { trigger: trigger as InstallmentTrigger })}
                                    options={INSTALLMENT_TRIGGERS.map((trigger) => ({ value: trigger, label: t(`proformaTerms.triggers.${trigger}`) }))}
                                />
                            </div>
                            <TriggerDetail row={row} disabled={disabled} onChange={(patch) => update(index, patch)} />
                            <label className="text-[11px] font-medium text-slate-500">
                                %
                                <input
                                    type="number"
                                    min={0.01}
                                    max={100}
                                    step={0.01}
                                    className={`${fieldClass} tabular-nums`}
                                    disabled={disabled}
                                    value={row.percent}
                                    onChange={(e) => update(index, { percent: Number(e.target.value) })}
                                />
                            </label>
                            <span className="pb-2 text-right text-sm tabular-nums text-slate-700">
                                {formatCurrency((totalTtc * (Number(row.percent) || 0)) / FULL_PERCENT, 2)}
                            </span>
                            {!disabled && (
                                <button
                                    type="button"
                                    aria-label={t('proformaTerms.remove')}
                                    onClick={() => setRows(rows.filter((_, i) => i !== index))}
                                    className="mb-0.5 inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-slate-400 hover:bg-red-50 hover:text-red-600"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    ))}
                </div>
                {!disabled && rows.length < MAX_INSTALLMENTS && (
                    <button type="button" onClick={add} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-slate-700 hover:underline">
                        <Plus className="h-4 w-4" />
                        {t('proformaTerms.add')}
                    </button>
                )}
                {!complete && <p className="mt-2 text-xs text-amber-700">{t('proformaTerms.incomplete')}</p>}
            </div>
        </div>
    );
};

/** Champ propre au déclencheur : nombre de jours ou date d'échéance. */
const TriggerDetail: React.FC<{
    row: ProformaInstallmentInput;
    disabled: boolean;
    onChange: (patch: Partial<ProformaInstallmentInput>) => void;
}> = ({ row, disabled, onChange }) => {
    const { t } = useI18n();
    if (row.trigger === 'DAYS_AFTER_DELIVERY') {
        return (
            <label className="text-[11px] font-medium text-slate-500">
                {t('proformaTerms.days')}
                <input
                    type="number"
                    min={1}
                    max={365}
                    className={`${fieldClass} tabular-nums`}
                    disabled={disabled}
                    value={row.days ?? ''}
                    onChange={(e) => onChange({ days: e.target.value === '' ? undefined : Math.floor(Number(e.target.value)) })}
                />
            </label>
        );
    }
    if (row.trigger === 'ON_DATE') {
        return (
            <label className="text-[11px] font-medium text-slate-500">
                {t('proformaTerms.dueDate')}
                <input
                    type="date"
                    className={fieldClass}
                    disabled={disabled}
                    value={row.dueDate?.slice(0, 10) ?? ''}
                    onChange={(e) => onChange({ dueDate: e.target.value || undefined })}
                />
            </label>
        );
    }
    return <span aria-hidden />;
};

export default ProformaTermsEditor;
