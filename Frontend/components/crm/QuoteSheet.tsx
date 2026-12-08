import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileDown, FileSpreadsheet } from 'lucide-react';
import ModalShell from '../ui/ModalShell';
import { Button } from '../ui';
import { AsyncSelect } from '../ui/AsyncSelect';
import FormRenderer from '../common/FormRenderer';
import CostLinesEditor from './CostLinesEditor';
import { useI18n } from '../../i18n';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/apiError';
import { Contact, Product } from '../../types';
import { getContactsPaginated } from '../../services/apiCrm/apiCrm';
import { getProductsPaginated } from '../../services/apiE-commerce/apiProducts';
import { getFormDefinition } from '../../services/apiE-commerce/apiProductSpecs';
import { getCommercialParams } from '../../services/apiProduction/apiProduction';
import {
    Quote,
    QuoteInput,
    QuotePreview,
    createQuote,
    downloadQuoteFile,
    getQuote,
    previewQuote,
    updateQuote,
    validateQuote,
} from '../../services/apiCrm/apiQuotes';

/** Saisies initiales d'un nouveau devis (ex. demande de devis boutique). */
export interface QuotePrefill {
    input: Partial<QuoteInput>;
    service?: { id: string; name: string };
}

interface QuoteSheetProps {
    quoteId: string | null;
    prefill?: QuotePrefill;
    onClose: () => void;
}

const PREVIEW_DELAY_MS = 400;
const DEFAULT_MARGIN = 15;
const MARGIN_SLIDER_MAX = 100;

const EMPTY: QuoteInput = { clientName: '', serviceItemId: '', quantity: 1, marginPercent: DEFAULT_MARGIN, costLines: [] };

const optional = <T,>(value: T | null) => value ?? undefined;
const toNumber = (value: string | null) => (value === null ? undefined : Number(value));

/** Saisies d'un devis enregistré, pour le rééditer. */
const toInput = (quote: Quote): QuoteInput => ({
    contactId: optional(quote.contactId),
    leadId: optional(quote.leadId),
    opportunityId: optional(quote.opportunityId),
    quoteRequestId: optional(quote.quoteRequestId),
    clientName: quote.clientName,
    clientCompany: optional(quote.clientCompany),
    clientEmail: optional(quote.clientEmail),
    clientPhone: optional(quote.clientPhone),
    serviceItemId: quote.serviceItemId,
    specValues: quote.specValues ?? undefined,
    quantity: quote.quantity,
    marginPercent: Number(quote.marginPercent),
    applyTax: quote.applyTax,
    notes: optional(quote.notes),
    costLines: (quote.costLines ?? []).map((line) => ({
        costPostId: optional(line.costPostId),
        label: line.label,
        kind: line.kind,
        unitLabel: optional(line.unitLabel),
        materialItemId: optional(line.materialItemId),
        packagingUnitId: optional(line.packagingUnitId),
        piecesPerSheet: toNumber(line.piecesPerSheet),
        wastePercent: toNumber(line.wastePercent),
        equipmentId: optional(line.equipmentId),
        hours: toNumber(line.hours),
        quantity: Number(line.quantity),
        multiplier: Number(line.multiplier),
        rate: Number(line.rate),
    })),
});

/** Retire les champs vides : le serveur refuse un e-mail vide, par exemple. */
const cleanInput = (input: QuoteInput): QuoteInput => ({
    ...input,
    clientCompany: input.clientCompany || undefined,
    clientEmail: input.clientEmail || undefined,
    clientPhone: input.clientPhone || undefined,
    notes: input.notes || undefined,
    costLines: input.costLines.map((line) => ({ ...line, rate: line.rate ?? 0 })),
});

/** Fiche de devis : client, service, quantité, postes de coût, marge et prix. */
const QuoteSheet: React.FC<QuoteSheetProps> = ({ quoteId, prefill, onClose }) => {
    const { t } = useI18n();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [currentId, setCurrentId] = useState(quoteId);
    const [form, setForm] = useState<QuoteInput>({ ...EMPTY, ...prefill?.input });
    const [contact, setContact] = useState<Contact | null>(null);
    const [service, setService] = useState<Product | null>(null);
    const set = (patch: Partial<QuoteInput>) => setForm((prev) => ({ ...prev, ...patch }));

    const saved = useQuery({ queryKey: ['quotes', currentId], queryFn: () => getQuote(currentId!), enabled: !!currentId });
    useEffect(() => {
        if (saved.data) setForm(toInput(saved.data));
    }, [saved.data]);
    const readOnly = !!saved.data && saved.data.status !== 'DRAFT';

    const { data: schema } = useQuery({
        queryKey: ['form-definition', form.serviceItemId],
        queryFn: () => getFormDefinition(form.serviceItemId),
        enabled: !!form.serviceItemId,
    });
    const { data: params } = useQuery({ queryKey: ['commercial-params'], queryFn: getCommercialParams });

    const debounced = useDebouncedValue(form, PREVIEW_DELAY_MS);
    const preview = useQuery({
        queryKey: ['quotes', 'preview', debounced],
        queryFn: ({ signal }) => previewQuote(cleanInput({ ...debounced, clientName: debounced.clientName || '-' }), signal),
        enabled: !!debounced.serviceItemId && debounced.quantity > 0,
        retry: false,
    });

    const onError = (err: unknown) => toast.error(t('quotes.title'), getApiErrorMessage(err, t('quotes.saveError')));
    const afterSave = (quote: Quote) => {
        setCurrentId(quote.id);
        queryClient.setQueryData(['quotes', quote.id], quote);
        void queryClient.invalidateQueries({ queryKey: ['quotes', 'list'] });
    };
    const save = useMutation({
        mutationFn: () => (currentId ? updateQuote(currentId, cleanInput(form)) : createQuote(cleanInput(form))),
        onSuccess: (quote) => {
            afterSave(quote);
            toast.success(t('quotes.saved', { number: quote.quoteNumber }), '');
        },
        onError,
    });
    const validate = useMutation({ mutationFn: () => validateQuote(currentId!), onSuccess: afterSave, onError });
    const download = (format: 'pdf' | 'csv') => saved.data && downloadQuoteFile(saved.data, format).catch(onError);

    const title = saved.data ? `${t('quotes.sheetTitle')} ${saved.data.quoteNumber}` : t('quotes.newTitle');
    return (
        <ModalShell isOpen onClose={onClose} title={title} subtitle={t('quotes.sheetSubtitle')} maxWidthClass="max-w-6xl">
            <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
                <div className="space-y-5">
                    <section className="grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <AsyncSelect<Contact>
                                queryKey="quote-contacts"
                                label={t('quotes.contact')}
                                placeholder={t('quotes.contactPlaceholder')}
                                disabled={readOnly}
                                isClearable
                                value={form.contactId}
                                defaultOptions={contact ? [contact] : []}
                                getOptionLabel={(c) => `${c.contactName}${c.company ? ` (${c.company})` : ''}`}
                                getOptionValue={(c) => c.id}
                                fetcher={(p) => getContactsPaginated(p)}
                                onChange={(id, picked) => {
                                    setContact(picked ?? null);
                                    set({
                                        contactId: id,
                                        clientName: picked?.contactName ?? form.clientName,
                                        clientCompany: picked?.company ?? form.clientCompany,
                                        clientEmail: picked?.email ?? form.clientEmail,
                                        clientPhone: picked?.phone ?? form.clientPhone,
                                    });
                                }}
                            />
                        </div>
                        <TextField label={`${t('quotes.clientName')} *`} value={form.clientName} disabled={readOnly} onChange={(v) => set({ clientName: v })} />
                        <TextField label={t('quotes.clientCompany')} value={form.clientCompany} disabled={readOnly} onChange={(v) => set({ clientCompany: v })} />
                        <TextField label={t('quotes.clientEmail')} type="email" value={form.clientEmail} disabled={readOnly} onChange={(v) => set({ clientEmail: v })} />
                        <TextField label={t('quotes.clientPhone')} value={form.clientPhone} disabled={readOnly} onChange={(v) => set({ clientPhone: v })} />
                    </section>

                    <section className="grid gap-3 sm:grid-cols-[1fr_160px]">
                        <AsyncSelect<Product>
                            queryKey="quote-services"
                            label={`${t('quotes.service')} *`}
                            placeholder={t('quotes.servicePlaceholder')}
                            disabled={readOnly}
                            value={form.serviceItemId || undefined}
                            defaultOptions={service ? [service] : saved.data ? [{ ...saved.data.serviceItem } as Product] : prefill?.service ? [prefill.service as Product] : []}
                            getOptionLabel={(p) => p.name}
                            getOptionValue={(p) => p.id}
                            fetcher={(p) => getProductsPaginated(p)}
                            onChange={(id, picked) => {
                                setService(picked ?? null);
                                set({ serviceItemId: id ?? '', specValues: undefined });
                            }}
                        />
                        <label className="text-sm font-medium text-slate-700">
                            {t('quotes.quantity')} *
                            <input
                                type="number"
                                min={1}
                                step={1}
                                value={form.quantity}
                                disabled={readOnly}
                                onChange={(e) => set({ quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                                className="mt-1 h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-3 text-sm tabular-nums"
                            />
                        </label>
                    </section>

                    {schema && (schema.ungroupedSpecifications.length > 0 || schema.groups.length > 0) && (
                        <section className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                            <h4 className="mb-2 text-sm font-semibold text-slate-800">{t('quotes.options')}</h4>
                            <FormRenderer
                                schema={schema}
                                values={form.specValues ?? {}}
                                readOnly={readOnly}
                                onChange={(key, value) => set({ specValues: { ...(form.specValues ?? {}), [key]: value } })}
                            />
                        </section>
                    )}

                    <section>
                        <h4 className="mb-2 text-sm font-semibold text-slate-800">{t('quotes.lines.title')}</h4>
                        <CostLinesEditor
                            lines={form.costLines}
                            onChange={(costLines) => set({ costLines })}
                            preview={preview.data?.lines}
                            readOnly={readOnly}
                        />
                    </section>

                    <label className="block text-sm font-medium text-slate-700">
                        {t('quotes.notes')}
                        <textarea
                            value={form.notes ?? ''}
                            maxLength={2000}
                            disabled={readOnly}
                            onChange={(e) => set({ notes: e.target.value })}
                            className="mt-1 min-h-[70px] w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-3 py-2 text-sm"
                        />
                    </label>
                </div>

                <aside className="space-y-4 lg:sticky lg:top-0 lg:self-start">
                    <MarginControl
                        value={form.marginPercent}
                        min={params ? Number(params.minMarginPercent) : 0}
                        max={params ? Number(params.maxMarginPercent) : MARGIN_SLIDER_MAX}
                        disabled={readOnly}
                        onChange={(marginPercent) => set({ marginPercent })}
                    />
                    <QuoteRecap preview={preview.data} isLoading={preview.isFetching} error={preview.error} />
                    <div className="flex flex-col gap-2">
                        {!readOnly && (
                            <Button onClick={() => save.mutate()} disabled={save.isPending || !form.clientName || !form.serviceItemId}>
                                {save.isPending ? t('common.saving') : t('common.save')}
                            </Button>
                        )}
                        {saved.data?.status === 'DRAFT' && (
                            <Button variant="outline" leftIcon={<CheckCircle2 className="h-4 w-4" />} onClick={() => validate.mutate()} disabled={validate.isPending}>
                                {t('quotes.validate')}
                            </Button>
                        )}
                        {saved.data && (
                            <div className="grid grid-cols-2 gap-2">
                                <Button variant="outline" size="sm" leftIcon={<FileDown className="h-4 w-4" />} onClick={() => download('pdf')}>
                                    PDF
                                </Button>
                                <Button variant="outline" size="sm" leftIcon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => download('csv')}>
                                    {t('quotes.spreadsheet')}
                                </Button>
                            </div>
                        )}
                    </div>
                </aside>
            </div>
        </ModalShell>
    );
};

const TextField: React.FC<{ label: string; value?: string; type?: string; disabled?: boolean; onChange: (value: string) => void }> = ({
    label,
    value,
    type = 'text',
    disabled,
    onChange,
}) => (
    <label className="text-sm font-medium text-slate-700">
        {label}
        <input
            type={type}
            value={value ?? ''}
            maxLength={255}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-3 text-sm disabled:bg-slate-50"
        />
    </label>
);

/** Curseur de marge borné par les paramètres commerciaux, avec saisie directe. */
const MarginControl: React.FC<{ value: number; min: number; max: number; disabled: boolean; onChange: (value: number) => void }> = ({
    value,
    min,
    max,
    disabled,
    onChange,
}) => {
    const { t } = useI18n();
    return (
        <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-white p-3">
            <div className="flex items-center justify-between text-sm font-semibold text-slate-800">
                <span>{t('quotes.margin')}</span>
                <span className="inline-flex items-center gap-1">
                    <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={value}
                        disabled={disabled}
                        aria-label={t('quotes.margin')}
                        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
                        className="h-8 w-20 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-2 text-right tabular-nums"
                    />
                    %
                </span>
            </div>
            <input
                type="range"
                min={min}
                max={max}
                step={0.5}
                value={Math.min(max, Math.max(min, value))}
                disabled={disabled}
                aria-label={t('quotes.margin')}
                onChange={(e) => onChange(Number(e.target.value))}
                className="mt-2 w-full accent-[#84CC16]"
            />
            <p className="text-[11px] text-slate-500">{t('quotes.marginBounds', { min, max })}</p>
        </div>
    );
};

const QuoteRecap: React.FC<{ preview?: QuotePreview; isLoading: boolean; error: unknown }> = ({ preview, isLoading, error }) => {
    const { t, formatCurrency } = useI18n();
    if (error) {
        return <p role="alert" className="rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{getApiErrorMessage(error, t('quotes.previewError'))}</p>;
    }
    if (!preview) return <p className="rounded-[var(--radius-md)] bg-slate-50 p-3 text-sm text-slate-500">{t('quotes.recapEmpty')}</p>;
    const { totals } = preview;
    const rows: [string, string, boolean?][] = [
        [t('quotes.recap.totalCost'), formatCurrency(Number(totals.totalCost))],
        [t('quotes.recap.unitCost'), formatCurrency(Number(totals.unitCost), 2)],
        [t('quotes.recap.unitHt'), formatCurrency(Number(totals.unitPriceHt), 2)],
        [t('quotes.recap.unitTtc'), formatCurrency(Number(totals.unitPriceTtc)), true],
        [t('quotes.recap.totalHt'), formatCurrency(Number(totals.totalHt), 2)],
        [t('quotes.recap.tax', { rate: Number(preview.taxRate) }), formatCurrency(Number(totals.taxAmount), 2)],
        [t('quotes.recap.totalTtc'), formatCurrency(Number(totals.totalTtc)), true],
        [t('quotes.recap.realMargin'), `${Number(totals.realMarginPercent)} %`],
    ];
    return (
        <div className={`rounded-[var(--radius-md)] border border-[var(--border)] bg-white p-3 ${isLoading ? 'opacity-60' : ''}`} aria-busy={isLoading}>
            <dl className="space-y-1.5 text-sm">
                {rows.map(([label, value, strong]) => (
                    <div key={label} className="flex justify-between gap-2">
                        <dt className={strong ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</dt>
                        <dd className={`tabular-nums ${strong ? 'font-bold text-slate-900' : 'text-slate-800'}`}>{value}</dd>
                    </div>
                ))}
            </dl>
            {preview.marginCheck !== 'OK' && (
                <p role="alert" className="mt-3 flex gap-1.5 rounded bg-amber-50 p-2 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {t(preview.marginCheck === 'BLOCK' ? 'quotes.marginBlocked' : 'quotes.marginWarning')}
                </p>
            )}
        </div>
    );
};

export default QuoteSheet;
