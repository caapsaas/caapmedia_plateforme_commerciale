import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import EmptyState from '../ui/EmptyState';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/apiError';
import {
    CostPost,
    RATED_COST_POST_KINDS,
    deleteCostPost,
    getCostPosts,
    reorderCostPosts,
    setCostPostRate,
    updateCostPost,
} from '../../services/apiProduction/apiCostPosts';
import CostPostFormModal from './CostPostFormModal';

const QUERY_KEY = ['cost-posts'];

const iconButton =
    'h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent';

const moved = (posts: CostPost[], index: number, step: number): string[] => {
    const ids = posts.map((post) => post.id);
    const target = index + step;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    return ids;
};

/** Catalogue des postes de coût (commun au groupe) et tarifs de la filiale active. */
const CostPostManagement: React.FC = () => {
    const { t } = useI18n();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [showInactive, setShowInactive] = useState(false);
    const [editing, setEditing] = useState<CostPost | 'new' | null>(null);

    const { data: posts = [], isLoading, isError } = useQuery({
        queryKey: [...QUERY_KEY, showInactive],
        queryFn: () => getCostPosts(showInactive),
    });

    const onError = (err: unknown) => toast.error(t('costPosts.title'), getApiErrorMessage(err, t('costPosts.saveError')));
    const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    const reorder = useMutation({ mutationFn: reorderCostPosts, onSuccess: refresh, onError });
    const toggle = useMutation({
        mutationFn: (post: CostPost) => updateCostPost(post.id, { isActive: !post.isActive }),
        onSuccess: refresh,
        onError,
    });
    const remove = useMutation({ mutationFn: deleteCostPost, onSuccess: refresh, onError });

    if (isError) {
        return <p role="alert" className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{t('costPosts.loadError')}</p>;
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-white px-4 py-3">
                <p className="max-w-2xl text-xs text-slate-500">{t('costPosts.intro')}</p>
                <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="accent-[#84CC16]" />
                        {t('costPosts.showInactive')}
                    </label>
                    <button
                        type="button"
                        onClick={() => setEditing('new')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[#c6e911] px-3 text-sm font-semibold text-slate-900 hover:bg-[#b4d60e]"
                    >
                        <Plus className="h-4 w-4" />
                        {t('costPosts.add')}
                    </button>
                </div>
            </div>

            <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-white">
                {isLoading ? (
                    <div className="h-40 animate-pulse bg-slate-50" aria-busy="true" />
                ) : posts.length === 0 ? (
                    <EmptyState icon="stock" title={t('costPosts.empty')} />
                ) : (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                            <tr>
                                <th className="w-20 px-3 py-2">{t('costPosts.order')}</th>
                                <th className="px-3 py-2">{t('costPosts.label')}</th>
                                <th className="px-3 py-2">{t('costPosts.kind')}</th>
                                <th className="px-3 py-2 text-right">{t('costPosts.subsidiaryPrice')}</th>
                                <th className="w-40 px-3 py-2 text-right">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {posts.map((post, index) => (
                                <CostPostRow
                                    key={post.id}
                                    post={post}
                                    canMoveUp={index > 0 && !reorder.isPending}
                                    canMoveDown={index < posts.length - 1 && !reorder.isPending}
                                    onMove={(step) => reorder.mutate(moved(posts, index, step))}
                                    onEdit={() => setEditing(post)}
                                    onToggle={() => toggle.mutate(post)}
                                    onDelete={() => window.confirm(t('costPosts.confirmDelete', { label: post.label })) && remove.mutate(post.id)}
                                    onRateSaved={refresh}
                                />
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {editing && (
                <CostPostFormModal
                    post={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setEditing(null);
                        refresh();
                        toast.success(t('costPosts.saved'), '');
                    }}
                />
            )}
        </div>
    );
};

interface CostPostRowProps {
    post: CostPost;
    canMoveUp: boolean;
    canMoveDown: boolean;
    onMove: (step: number) => void;
    onEdit: () => void;
    onToggle: () => void;
    onDelete: () => void;
    onRateSaved: () => void;
}

const CostPostRow: React.FC<CostPostRowProps> = ({ post, canMoveUp, canMoveDown, onMove, onEdit, onToggle, onDelete, onRateSaved }) => {
    const { t } = useI18n();
    const link = post.materialItem?.name ?? post.equipment?.equipmentName;
    return (
        <tr className={`border-t border-[var(--border)] ${post.isActive ? '' : 'opacity-60'}`}>
            <td className="px-3 py-2">
                <button type="button" className={iconButton} disabled={!canMoveUp} onClick={() => onMove(-1)} aria-label={t('costPosts.moveUp')}>
                    <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={iconButton} disabled={!canMoveDown} onClick={() => onMove(1)} aria-label={t('costPosts.moveDown')}>
                    <ArrowDown className="h-3.5 w-3.5" />
                </button>
            </td>
            <td className="px-3 py-2">
                <p className="font-medium text-slate-900">
                    {post.label}
                    {post.code && <span className="ml-2 text-[11px] font-normal text-slate-400">{post.code}</span>}
                </p>
                {link && <p className="text-xs text-slate-500">{link}</p>}
            </td>
            <td className="px-3 py-2 text-slate-600">
                {t(`costPosts.kinds.${post.kind}`)}
                {post.unitLabel && <span className="text-slate-400"> · {post.unitLabel}</span>}
            </td>
            <td className="px-3 py-2 text-right">
                <CostPostPrice post={post} onSaved={onRateSaved} />
            </td>
            <td className="px-3 py-2 text-right whitespace-nowrap">
                <label className="mr-2 inline-flex items-center gap-1 text-xs text-slate-500">
                    <input type="checkbox" checked={post.isActive} onChange={onToggle} className="accent-[#84CC16]" />
                    {t('costPosts.active')}
                </label>
                <button type="button" className={iconButton} onClick={onEdit} aria-label={t('common.edit')}>
                    <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={iconButton} onClick={onDelete} aria-label={t('common.delete')}>
                    <Trash2 className="h-3.5 w-3.5" />
                </button>
            </td>
        </tr>
    );
};

/** Tarif saisi pour les postes tarifés ; prix de référence en lecture seule sinon. */
const CostPostPrice: React.FC<{ post: CostPost; onSaved: () => void }> = ({ post, onSaved }) => {
    const { t, formatCurrency } = useI18n();
    const toast = useToast();
    const [draft, setDraft] = useState<string>(post.rate != null ? String(post.rate) : '');
    const save = useMutation({
        mutationFn: (rate: number) => setCostPostRate(post.id, rate),
        onSuccess: onSaved,
        onError: (err) => toast.error(t('costPosts.title'), getApiErrorMessage(err, t('costPosts.saveError'))),
    });

    if (!RATED_COST_POST_KINDS.includes(post.kind)) {
        return (
            <span className="text-xs text-slate-500" title={t(`costPosts.referenceHelp.${post.kind}`)}>
                {post.referenceCost != null ? formatCurrency(post.referenceCost) : t('costPosts.noReference')}
            </span>
        );
    }
    const commit = () => {
        const rate = Number(draft.replace(',', '.'));
        if (draft.trim() === '' || !Number.isFinite(rate) || rate < 0 || rate === post.rate) return;
        save.mutate(rate);
    };
    return (
        <input
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={draft}
            placeholder={t('costPosts.ratePlaceholder')}
            aria-label={t('costPosts.rateFor', { label: post.label })}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
            disabled={save.isPending}
            className="h-8 w-32 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
        />
    );
};

export default CostPostManagement;
