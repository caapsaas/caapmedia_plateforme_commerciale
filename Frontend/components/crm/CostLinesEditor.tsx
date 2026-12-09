import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { ErpSelect } from '../ui';
import { useI18n } from '../../i18n';
import { CostPost, getCostPosts } from '../../services/apiProduction/apiCostPosts';
import { getProductionEquipments } from '../../services/apiProduction/apiProduction';
import { getStockItemsBySubsidiary } from '../../services/apiPurchasing/apiStockItems';
import { QuoteCostLineInput, QuotePreviewLine } from '../../services/apiCrm/apiQuotes';
import { StockItem } from '../../types';

interface CostLinesEditorProps {
    lines: QuoteCostLineInput[];
    onChange: (lines: QuoteCostLineInput[]) => void;
    /** Résultat serveur (quantités calculées, montants), même ordre que `lines`. */
    preview?: QuotePreviewLine[];
    readOnly?: boolean;
}

const FREE_LINE = '__free__';
const fieldClass =
    'h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 disabled:bg-slate-50 disabled:text-slate-500';

const lineFromPost = (post: CostPost): QuoteCostLineInput => ({
    costPostId: post.id,
    label: post.label,
    kind: post.kind,
    unitLabel: post.unitLabel ?? undefined,
    materialItemId: post.materialItem?.id,
    equipmentId: post.equipment?.id,
    hours: post.kind === 'MACHINE' ? 1 : undefined,
    rate: post.rate ?? post.referenceCost ?? 0,
});

/** Éditeur de lignes de postes, partagé par le devis et la commande directe. */
const CostLinesEditor: React.FC<CostLinesEditorProps> = ({ lines, onChange, preview, readOnly = false }) => {
    const { t, formatCurrency } = useI18n();
    const { data: posts = [] } = useQuery({ queryKey: ['cost-posts', false], queryFn: () => getCostPosts(false) });
    const { data: materials = [] } = useQuery({
        queryKey: ['stock-items', 'cost-lines'],
        queryFn: () => getStockItemsBySubsidiary(),
    });
    const { data: machines = [] } = useQuery({ queryKey: ['equipment-configured', 'cost-lines'], queryFn: () => getProductionEquipments() });

    const update = (index: number, patch: Partial<QuoteCostLineInput>) =>
        onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
    const remove = (index: number) => onChange(lines.filter((_, i) => i !== index));
    const add = (postId: string) => {
        const post = posts.find((p) => p.id === postId);
        const line = post ? lineFromPost(post) : { label: t('quotes.lines.freeLine'), kind: 'FLAT' as const, rate: 0 };
        onChange([...lines, line]);
    };

    return (
        <div className="space-y-3">
            {lines.length === 0 && <p className="rounded-[var(--radius-md)] bg-slate-50 p-4 text-sm text-slate-500">{t('quotes.lines.empty')}</p>}
            {lines.map((line, index) => (
                <div key={index} className="rounded-[var(--radius-md)] border border-[var(--border)] bg-white p-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            aria-label={t('quotes.lines.label')}
                            value={line.label}
                            disabled={readOnly}
                            maxLength={160}
                            onChange={(e) => update(index, { label: e.target.value })}
                            className={`${fieldClass} flex-1 min-w-[180px] font-medium`}
                        />
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {t(`costPosts.kinds.${line.kind}`)}
                        </span>
                        <span className="ml-auto min-w-[110px] text-right text-sm font-semibold tabular-nums text-slate-900">
                            {preview?.[index] ? formatCurrency(Number(preview[index].amount)) : '—'}
                        </span>
                        {!readOnly && (
                            <button
                                type="button"
                                onClick={() => remove(index)}
                                aria-label={t('quotes.lines.remove')}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                        <KindFields
                            line={line}
                            preview={preview?.[index]}
                            materials={materials}
                            machines={machines}
                            readOnly={readOnly}
                            onChange={(patch) => update(index, patch)}
                        />
                    </div>
                </div>
            ))}
            {!readOnly && (
                <div className="max-w-sm">
                    <ErpSelect
                        ariaLabel={t('quotes.lines.add')}
                        value=""
                        onChange={add}
                        placeholder={t('quotes.lines.add')}
                        leadingIcon={<Plus className="h-3.5 w-3.5 text-slate-400" />}
                        options={[
                            ...posts.map((post) => ({
                                value: post.id,
                                label: post.label,
                                description: t(`costPosts.kinds.${post.kind}`),
                            })),
                            { value: FREE_LINE, label: t('quotes.lines.freeLine') },
                        ]}
                    />
                </div>
            )}
        </div>
    );
};

interface KindFieldsProps {
    line: QuoteCostLineInput;
    preview?: QuotePreviewLine;
    materials: StockItem[];
    machines: { id: string; equipmentName: string; hourlyRate: number | null }[];
    readOnly: boolean;
    onChange: (patch: Partial<QuoteCostLineInput>) => void;
}

const KindFields: React.FC<KindFieldsProps> = ({ line, preview, materials, machines, readOnly, onChange }) => {
    const { t } = useI18n();
    const num = (key: keyof QuoteCostLineInput, label: string, extra: { disabled?: boolean; value?: number } = {}) => (
        <NumberField
            key={key}
            label={label}
            value={extra.value ?? (line[key] as number | undefined)}
            disabled={readOnly || extra.disabled}
            onChange={(value) => onChange({ [key]: value })}
        />
    );
    const rate = num('rate', t('quotes.lines.rate'));
    switch (line.kind) {
        case 'MATERIAL':
            return <MaterialFields line={line} preview={preview} materials={materials} readOnly={readOnly} onChange={onChange} rate={rate} num={num} />;
        case 'MACHINE':
            return (
                <>
                    <div className="col-span-2">
                        <ErpSelect
                            ariaLabel={t('costPosts.machine')}
                            value={line.equipmentId ?? ''}
                            disabled={readOnly}
                            placeholder={t('costPosts.machinePlaceholder')}
                            onChange={(id) => {
                                const machine = machines.find((m) => m.id === id);
                                onChange({ equipmentId: id, rate: machine?.hourlyRate ?? line.rate });
                            }}
                            options={machines.map((m) => ({ value: m.id, label: m.equipmentName }))}
                        />
                    </div>
                    {num('hours', t('quotes.lines.hours'))}
                    {rate}
                </>
            );
        case 'PER_PIECE':
            return (
                <>
                    {num('quantity', t('quotes.lines.pieces'))}
                    {num('multiplier', t('quotes.lines.multiplier'))}
                    {rate}
                </>
            );
        case 'PER_UNIT':
            return (
                <>
                    {num('quantity', line.unitLabel || t('quotes.lines.quantity'))}
                    {rate}
                </>
            );
        default:
            return rate;
    }
};

interface MaterialFieldsProps extends Omit<KindFieldsProps, 'machines'> {
    rate: React.ReactNode;
    num: (key: keyof QuoteCostLineInput, label: string, extra?: { disabled?: boolean; value?: number }) => React.ReactNode;
}

/** Matière : article, unité d'achat (rame, carton…), poses et gâche → quantité calculée. */
const MaterialFields: React.FC<MaterialFieldsProps> = ({ line, preview, materials, readOnly, onChange, rate, num }) => {
    const { t } = useI18n();
    const item = materials.find((m) => m.id === line.materialItemId);
    const packaging = item?.packagingUnits?.find((p) => p.id === line.packagingUnitId);
    const factor = packaging ? Number(packaging.conversionFactor) : 1;
    const unitCost = (stock?: StockItem, f = 1) => Math.round(Number(stock?.averageCost ?? stock?.costPrice ?? 0) * f * 100) / 100;
    const auto = !!line.piecesPerSheet;
    return (
        <>
            <div className="col-span-2">
                <ErpSelect
                    ariaLabel={t('costPosts.material')}
                    value={line.materialItemId ?? ''}
                    disabled={readOnly}
                    placeholder={t('quotes.lines.materialPlaceholder')}
                    onChange={(id) => {
                        const next = materials.find((m) => m.id === id);
                        onChange({ materialItemId: id, packagingUnitId: undefined, rate: unitCost(next) });
                    }}
                    options={materials.map((m) => ({ value: m.id, label: m.name }))}
                />
                {item && (
                    <p className="mt-1 text-[11px] text-slate-500">
                        {t('quotes.lines.stockHint', { stock: Math.floor(Number(item.stock) / factor), unit: packaging?.unit.name ?? item.baseUnit?.name ?? '' })}
                    </p>
                )}
            </div>
            <ErpSelect
                ariaLabel={t('quotes.lines.packaging')}
                value={line.packagingUnitId ?? ''}
                disabled={readOnly || !item}
                onChange={(id) => {
                    const next = item?.packagingUnits?.find((p) => p.id === id);
                    onChange({ packagingUnitId: id || undefined, rate: unitCost(item, next ? Number(next.conversionFactor) : 1) });
                }}
                options={[
                    { value: '', label: item?.baseUnit?.name ?? t('quotes.lines.baseUnit') },
                    ...(item?.packagingUnits ?? []).map((p) => ({ value: p.id, label: `${p.unit.name} (${Number(p.conversionFactor)})` })),
                ]}
            />
            {num('piecesPerSheet', t('quotes.lines.poses'))}
            {num('wastePercent', t('quotes.lines.waste'))}
            {num('quantity', auto ? t('quotes.lines.quantityAuto') : t('quotes.lines.quantity'), {
                disabled: auto,
                value: auto && preview ? Number(preview.quantity) : undefined,
            })}
            {rate}
            {auto && preview?.sheets && (
                <p className="col-span-full text-[11px] text-slate-500">{t('quotes.lines.sheetsHint', { sheets: Number(preview.sheets) })}</p>
            )}
        </>
    );
};

const NumberField: React.FC<{
    label: string;
    value?: number;
    disabled?: boolean;
    onChange: (value: number | undefined) => void;
}> = ({ label, value, disabled, onChange }) => (
    <label className="text-[11px] font-medium text-slate-500">
        {label}
        <input
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={value ?? ''}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
            className={`${fieldClass} mt-0.5`}
        />
    </label>
);

export default CostLinesEditor;
