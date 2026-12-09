import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import ModalShell from '../ui/ModalShell';
import { Button } from '../ui';
import ProformaTermsEditor, { isScheduleComplete } from './ProformaTermsEditor';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/apiError';
import { Quote } from '../../services/apiCrm/apiQuotes';
import { ProformaTerms, createProformaFromQuotes } from '../../services/apiCrm/apiProformas';

interface QuotesToProformaModalProps {
    quotes: Quote[];
    onClose: () => void;
    onCreated: () => void;
}

const DEFAULT_VALIDITY_DAYS = 15;

/** Regroupe des devis validés d'un même client dans une proforma. */
const QuotesToProformaModal: React.FC<QuotesToProformaModalProps> = ({ quotes, onClose, onCreated }) => {
    const { t, formatCurrency } = useI18n();
    const toast = useToast();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [terms, setTerms] = useState<ProformaTerms>({ installments: [] });
    const [validityDays, setValidityDays] = useState(DEFAULT_VALIDITY_DAYS);
    const [notes, setNotes] = useState('');
    const totalTtc = quotes.reduce((sum, quote) => sum + Number(quote.totalTtc), 0);

    const create = useMutation({
        mutationFn: () =>
            createProformaFromQuotes({
                ...terms,
                quoteIds: quotes.map((quote) => quote.id),
                validityDays,
                notes: notes.trim() || undefined,
                deliveryTerms: terms.deliveryTerms?.trim() || undefined,
                paymentTerms: terms.paymentTerms?.trim() || undefined,
            }),
        onSuccess: (proforma) => {
            void queryClient.invalidateQueries({ queryKey: ['quotes'] });
            void queryClient.invalidateQueries({ queryKey: ['proformas'] });
            toast.success(t('quotesToProforma.created', { number: proforma.proformaNumber }), '');
            onCreated();
            void navigate({ to: '/dashboard/proforma' });
        },
        onError: (err: unknown) => toast.error(t('quotesToProforma.title'), getApiErrorMessage(err, t('quotesToProforma.error'))),
    });

    return (
        <ModalShell isOpen onClose={onClose} title={t('quotesToProforma.title')} subtitle={t('quotesToProforma.subtitle')} maxWidthClass="max-w-4xl">
            <div className="space-y-5">
                <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
                    {quotes.map((quote) => (
                        <li key={quote.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                            <span>
                                <span className="font-semibold text-slate-900">{quote.quoteNumber}</span>
                                <span className="ml-2 text-slate-600">
                                    {quote.serviceItem.name} × {quote.quantity}
                                </span>
                            </span>
                            <span className="tabular-nums font-medium">{formatCurrency(Number(quote.totalTtc))}</span>
                        </li>
                    ))}
                    <li className="flex justify-between px-3 py-2 text-sm font-bold">
                        <span>{quotes[0]?.clientCompany || quotes[0]?.clientName}</span>
                        <span className="tabular-nums">{formatCurrency(totalTtc)}</span>
                    </li>
                </ul>

                <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                    <label className="text-sm font-medium text-slate-700">
                        {t('quotesToProforma.validityDays')}
                        <input
                            type="number"
                            min={1}
                            value={validityDays}
                            onChange={(e) => setValidityDays(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                            className="mt-1 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-2 text-sm tabular-nums"
                        />
                    </label>
                    <label className="text-sm font-medium text-slate-700">
                        {t('quotes.notes')}
                        <input
                            value={notes}
                            maxLength={2000}
                            onChange={(e) => setNotes(e.target.value)}
                            className="mt-1 h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-2 text-sm"
                        />
                    </label>
                </div>

                <ProformaTermsEditor value={terms} onChange={setTerms} totalTtc={totalTtc} />

                <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                    <Button variant="outline" onClick={onClose}>
                        {t('common.cancel')}
                    </Button>
                    <Button onClick={() => create.mutate()} disabled={create.isPending || !isScheduleComplete(terms.installments)}>
                        {create.isPending ? t('common.saving') : t('quotesToProforma.submit')}
                    </Button>
                </div>
            </div>
        </ModalShell>
    );
};

export default QuotesToProformaModal;
