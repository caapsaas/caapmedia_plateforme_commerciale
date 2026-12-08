import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { FormDefinition } from '../../types';
import { SpecFieldType } from '../../types/models';
import { useQuery } from '@tanstack/react-query';
import { CommercialParams, ResolvedWorkflow } from '../../services/apiProduction/apiProduction';
import { ProductionCostResult } from './ProductionCostModal';
import { QuoteCostLineInput, previewQuote } from '../../services/apiCrm/apiQuotes';
import CostLinesEditor from '../crm/CostLinesEditor';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getApiErrorMessage } from '../../utils/apiError';
import FormRenderer, { SpecValues } from '../common/FormRenderer';
import { useI18n } from '../../i18n';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Props {
    productId: string;
    productName: string;
    quantity: number;
    commercialParams: CommercialParams | null;
    resolvedWorkflow: ResolvedWorkflow | null;
    schema: FormDefinition | null;
    onConfirm: (result: ProductionCostResult, specValues?: SpecValues) => void;
    onClose: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hasSpecContent(schema: FormDefinition | null): boolean {
    if (!schema) return false;
    return schema.ungroupedSpecifications.length > 0 || schema.groups.some(g => g.specifications.length > 0);
}

function getRequiredKeys(schema: FormDefinition): string[] {
    return [
        ...schema.ungroupedSpecifications,
        ...schema.groups.flatMap(g => g.specifications),
    ].filter(s => s.required && s.type !== SpecFieldType.UPLOAD).map(s => s.technicalKey);
}

// ─── Panel 1 — Coût de production ─────────────────────────────────────────────
// Toujours monté → état (postes, marge) préservé lors du retour depuis étape 2.
// Même éditeur et même moteur que le devis : le serveur recalcule à la commande.

interface CostPanelProps {
    productId: string;
    productName: string;
    quantity: number;
    commercialParams: CommercialParams | null;
    resolvedWorkflow: ResolvedWorkflow | null;
    hasSpecs: boolean;
    onNext: (result: ProductionCostResult) => void;
    onClose: () => void;
}

const PREVIEW_DELAY_MS = 400;

const workflowLines = (workflow: ResolvedWorkflow | null): QuoteCostLineInput[] =>
    (workflow?.steps ?? []).map((step) => ({
        label: step.equipmentName,
        kind: 'MACHINE',
        equipmentId: step.equipmentId,
        hours: undefined,
        rate: step.hourlyRate ?? 0,
    }));

const ProductionCostPanel: React.FC<CostPanelProps> = ({
    productId, productName, quantity, commercialParams,
    resolvedWorkflow, hasSpecs, onNext, onClose,
}) => {
    const { t, formatCurrency } = useI18n();
    const [lines, setLines] = useState<QuoteCostLineInput[]>([]);
    const [marginPercent, setMarginPercent] = useState('');
    const [error, setError] = useState('');

    useEffect(() => { setLines(workflowLines(resolvedWorkflow)); }, [resolvedWorkflow]);

    const marginVal = parseFloat(marginPercent);
    // Mémoïsé : une nouvelle référence à chaque rendu relancerait le délai sans fin.
    const current = useMemo(() => ({
        clientName: '-',
        serviceItemId: productId,
        quantity,
        marginPercent: isNaN(marginVal) ? 0 : marginVal,
        costLines: lines.map((line) => ({ ...line, rate: line.rate ?? 0 })),
    }), [productId, quantity, marginVal, lines]);
    const input = useDebouncedValue(current, PREVIEW_DELAY_MS);
    const preview = useQuery({
        queryKey: ['quotes', 'preview', 'order-line', input],
        queryFn: ({ signal }) => previewQuote(input, signal),
        enabled: input.costLines.length > 0,
        retry: false,
    });
    const stale = current !== input || preview.isFetching;
    const totals = preview.data?.totals;
    const totalCost = totals ? Number(totals.totalCost) : 0;
    const finalPrice = totals ? Number(totals.totalHt) : 0;
    const unitPrice = totals ? Number(totals.unitPriceHt) : 0;

    const minMargin = commercialParams ? Number(commercialParams.minMarginPercent) : null;
    const maxMargin = commercialParams ? Number(commercialParams.maxMarginPercent) : null;
    const margeColor = isNaN(marginVal) ? 'text-slate-400'
        : marginVal < (minMargin ?? 10) ? 'text-orange-500'
        : 'text-green-600';

    const handleNext = () => {
        setError('');
        if (!lines.length) { setError(t('orderCosting.noLines')); return; }
        if (isNaN(marginVal) || marginVal < 0) { setError(t('orderCosting.noMargin')); return; }
        if (!totals || stale) {
            setError(t('orderCosting.pending')); return;
        }
        onNext({
            steps: [],
            summary: { totalProductionCost: totalCost, marginPercent: marginVal, finalPrice },
            costLines: current.costLines,
            marginPercent: marginVal,
        });
    };

    return (
        <div className="flex flex-col">
            <div className="p-6 space-y-5" style={{ maxHeight: 'calc(90vh - 230px)', overflowY: 'auto' }}>
                <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                        <p className="text-xs text-slate-500">{t('orderCosting.batch')}</p>
                        <p className="text-sm font-semibold text-slate-800">
                            <span className="text-[#6b8a00] font-bold">{quantity}</span> × {productName}
                        </p>
                    </div>
                    {resolvedWorkflow && (
                        <span className="ml-auto text-[10px] px-2 py-1 bg-blue-50 text-blue-600 rounded-full font-medium shrink-0">
                            {t('orderCosting.workflowPrefilled')}
                        </span>
                    )}
                </div>

                <CostLinesEditor lines={lines} onChange={setLines} preview={preview.data?.lines} />

                <div className="rounded-xl border border-slate-200 overflow-hidden" aria-busy={preview.isFetching}>
                    <div className="flex justify-between items-center px-4 py-3 bg-white border-b border-slate-100">
                        <span className="text-sm text-slate-600">{t('orderCosting.totalCost')}</span>
                        <span className="font-semibold text-slate-800 tabular-nums">{totals ? formatCurrency(totalCost) : '—'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-4 py-3 bg-white border-b border-slate-100">
                        <label htmlFor="order-line-margin" className="text-sm text-slate-600 shrink-0">{t('quotes.margin')}</label>
                        <div className="flex items-center gap-2">
                            {commercialParams && <span className="text-xs text-slate-400">{minMargin} – {maxMargin} %</span>}
                            <div className="relative">
                                <input id="order-line-margin" type="number" step="0.5" min="0"
                                    value={marginPercent} onChange={e => setMarginPercent(e.target.value)}
                                    placeholder="40"
                                    className="w-24 px-3 py-1.5 pr-7 border border-slate-200 rounded-lg text-sm text-center focus:outline-none focus:ring-2 focus:ring-[#c6e911]" />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">%</span>
                            </div>
                            <span className={`text-base font-bold w-20 text-right ${margeColor}`}>
                                {totals ? `${Number(totals.realMarginPercent)} %` : '—'}
                            </span>
                        </div>
                    </div>
                    <div className="flex justify-between items-center px-4 py-3 bg-slate-50 border-b border-slate-200">
                        <div>
                            <p className="text-sm font-semibold text-slate-700">{t('orderCosting.totalHt')}</p>
                            <p className="text-xs text-slate-400">{t('orderCosting.forUnits', { count: quantity })}</p>
                        </div>
                        <span className="text-lg font-bold text-slate-900 tabular-nums">{totals ? formatCurrency(finalPrice) : '—'}</span>
                    </div>
                    <div className="flex justify-between items-center px-4 py-3 bg-slate-800">
                        <p className="text-sm text-slate-300">{t('orderCosting.unitPrice')}</p>
                        <span className="text-lg font-bold text-[#c6e911] tabular-nums">{totals ? formatCurrency(unitPrice, 2) : '—'}</span>
                    </div>
                </div>

                {(error || preview.error) && (
                    <p role="alert" className="text-sm text-red-600 bg-red-50 px-4 py-2.5 rounded-lg border border-red-200">
                        {error || getApiErrorMessage(preview.error, t('quotes.previewError'))}
                    </p>
                )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">
                    {t('common.cancel')}
                </button>
                <button type="button" onClick={handleNext}
                    disabled={!lines.length || !totals || stale || !marginPercent}
                    className="px-6 py-2.5 bg-[#c6e911] text-slate-800 font-semibold rounded-lg hover:bg-[#adc40f] text-sm transition-colors disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed">
                    {hasSpecs ? t('orderCosting.next') : t('orderCosting.addToCart')}
                </button>
            </div>
        </div>
    );
};

// ─── Panel 2 — Spécifications techniques ──────────────────────────────────────

interface SpecPanelProps {
    productName: string;
    quantity: number;
    schema: FormDefinition;
    onBack: () => void;
    onConfirm: (values: SpecValues) => void;
}

const SpecsPanel: React.FC<SpecPanelProps> = ({ productName, quantity, schema, onBack, onConfirm }) => {
    const [values, setValues] = useState<SpecValues>({});

    const missingRequired = getRequiredKeys(schema).some(k => {
        const v = values[k];
        return v === undefined || v === null || v === '';
    });

    return (
        <div className="flex flex-col">
            <div className="p-6" style={{ maxHeight: 'calc(90vh - 230px)', overflowY: 'auto' }}>
                <div className="flex items-center gap-3 mb-5 p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center shrink-0">
                        <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                    </div>
                    <div>
                        <p className="text-xs text-slate-500">Spécifications techniques</p>
                        <p className="text-sm font-semibold text-slate-800">
                            <span className="text-[#6b8a00] font-bold">{quantity}</span> × {productName}
                        </p>
                    </div>
                </div>
                <FormRenderer
                    schema={schema}
                    values={values}
                    onChange={(key, value) => setValues(prev => ({ ...prev, [key]: value }))}
                />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                <button type="button" onClick={onBack}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    Retour
                </button>
                <button type="button" onClick={() => onConfirm(values)} disabled={missingRequired}
                    className="px-6 py-2.5 bg-[#c6e911] text-slate-800 font-semibold rounded-lg hover:bg-[#adc40f] text-sm transition-colors disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed">
                    Ajouter au panier
                </button>
            </div>
        </div>
    );
};

// ─── Modale principale ─────────────────────────────────────────────────────────

const AddItemMultiStepModal: React.FC<Props> = ({
    productId, productName, quantity, commercialParams,
    resolvedWorkflow, schema, onConfirm, onClose,
}) => {
    const [step, setStep] = useState<1 | 2>(1);
    const [savedResult, setSavedResult] = useState<ProductionCostResult | null>(null);

    // Refs sur chaque panel pour mesurer leur hauteur réelle
    const panel1Ref = useRef<HTMLDivElement>(null);
    const panel2Ref = useRef<HTMLDivElement>(null);
    // Hauteur du wrapper glissant — undefined = auto (premier rendu)
    const [wrapperH, setWrapperH] = useState<number | undefined>(undefined);

    const hasSpecs = hasSpecContent(schema);

    // Mesure la hauteur du panel actif et met à jour wrapperH
    const syncHeight = useCallback(() => {
        const target = step === 1 ? panel1Ref.current : panel2Ref.current;
        if (target) setWrapperH(target.offsetHeight);
    }, [step]);

    // Sync immédiate après changement d'étape (avant paint)
    useLayoutEffect(() => { syncHeight(); }, [step, syncHeight]);

    // Sync quand le CONTENU change (ajout/suppression de machines, etc.)
    useEffect(() => {
        const targets = [panel1Ref.current, panel2Ref.current].filter((t): t is HTMLDivElement => t !== null);
        if (!targets.length) return;
        const ro = new ResizeObserver(syncHeight);
        targets.forEach(t => ro.observe(t));
        return () => ro.disconnect();
    }, [syncHeight]);

    const handleProductionNext = (result: ProductionCostResult) => {
        setSavedResult(result);
        if (hasSpecs) { setStep(2); } else { onConfirm(result); }
    };

    const handleSpecsConfirm = (specValues: SpecValues) => {
        if (savedResult) onConfirm(savedResult, specValues);
    };

    const stepLabels = hasSpecs ? ['Coût de production', 'Spécifications'] : ['Coût de production'];
    const panelWidth = hasSpecs ? '50%' : '100%';
    const sliderTranslate = step === 2 ? 'translateX(-50%)' : 'translateX(0%)';

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl">

                {/* Header — statique */}
                <div className="px-6 pt-5 pb-4 border-b border-slate-200">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h3 className="text-base font-bold text-slate-900">Configurer l'article</h3>
                            <p className="text-sm text-slate-500 mt-0.5 truncate">{productName}</p>
                        </div>
                        <button onClick={onClose} className="text-slate-300 hover:text-slate-600 transition-colors text-2xl leading-none mt-0.5">
                            ×
                        </button>
                    </div>

                    {hasSpecs && (
                        <div className="flex items-center gap-2 mt-4">
                            {stepLabels.map((label, idx) => {
                                const n = (idx + 1) as 1 | 2;
                                const done = step > n;
                                const active = step === n;
                                return (
                                    <React.Fragment key={label}>
                                        <div className="flex items-center gap-2">
                                            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300
                                                ${done ? 'bg-[#c6e911] text-slate-800' : active ? 'bg-slate-800 text-white' : 'bg-slate-200 text-slate-400'}`}>
                                                {done ? (
                                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                    </svg>
                                                ) : n}
                                            </span>
                                            <span className={`text-xs font-medium transition-colors duration-300 ${active ? 'text-slate-800' : 'text-slate-400'}`}>
                                                {label}
                                            </span>
                                        </div>
                                        {idx < stepLabels.length - 1 && (
                                            <div className={`flex-1 h-px transition-colors duration-500 ${done ? 'bg-[#c6e911]' : 'bg-slate-200'}`} />
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/*
                  Wrapper glissant.
                  - overflow: hidden clips le panel hors-écran horizontalement.
                  - La hauteur est mesurée depuis le panel actif via ResizeObserver
                    et animée avec CSS transition → la modale grandit/rétrécit selon le contenu.
                  - Quand wrapperH est undefined (1er rendu), height: auto pour le rendu initial.
                */}
                <div
                    style={{
                        overflow: 'hidden',
                        height: wrapperH !== undefined ? wrapperH : 'auto',
                        transition: wrapperH !== undefined
                            ? 'height 320ms cubic-bezier(0.4, 0, 0.2, 1)'
                            : 'none',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            width: hasSpecs ? '200%' : '100%',
                            alignItems: 'flex-start',
                            transform: sliderTranslate,
                            transition: 'transform 320ms cubic-bezier(0.4, 0, 0.2, 1)',
                        }}
                    >
                        {/* Panel 1 — toujours monté, état préservé */}
                        <div ref={panel1Ref} style={{ width: panelWidth }}>
                            <ProductionCostPanel
                                productId={productId}
                                productName={productName}
                                quantity={quantity}
                                commercialParams={commercialParams}
                                resolvedWorkflow={resolvedWorkflow}
                                hasSpecs={hasSpecs}
                                onNext={handleProductionNext}
                                onClose={onClose}
                            />
                        </div>

                        {/* Panel 2 — monté une fois et jamais démonté */}
                        {hasSpecs && schema && (
                            <div ref={panel2Ref} style={{ width: '50%' }}>
                                <SpecsPanel
                                    productName={productName}
                                    quantity={quantity}
                                    schema={schema}
                                    onBack={() => setStep(1)}
                                    onConfirm={handleSpecsConfirm}
                                />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AddItemMultiStepModal;
