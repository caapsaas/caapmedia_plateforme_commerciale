import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModalShell from '../ui/ModalShell';
import { ErpSelect } from '../ui';
import { useI18n } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import {
    COST_POST_KINDS,
    CostPost,
    CostPostInput,
    CostPostKind,
    createCostPost,
    updateCostPost,
} from '../../services/apiProduction/apiCostPosts';
import { getStockItemsBySubsidiary } from '../../services/apiPurchasing/apiStockItems';
import { getEquipmentCosts } from '../../services/apiProduction/apiProduction';

interface CostPostFormModalProps {
    post: CostPost | null;
    onClose: () => void;
    onSaved: () => void;
}

const inputClass =
    'mt-1 w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50';

const toForm = (post: CostPost | null): CostPostInput => ({
    code: post?.code ?? '',
    label: post?.label ?? '',
    kind: post?.kind ?? 'PER_PIECE',
    unitLabel: post?.unitLabel ?? '',
    materialItemId: post?.materialItem?.id ?? '',
    equipmentId: post?.equipment?.id ?? '',
});

const CostPostFormModal: React.FC<CostPostFormModalProps> = ({ post, onClose, onSaved }) => {
    const { t } = useI18n();
    const [form, setForm] = useState<CostPostInput>(() => toForm(post));
    const [error, setError] = useState('');
    const setField = <K extends keyof CostPostInput>(key: K, value: CostPostInput[K]) =>
        setForm((prev) => ({ ...prev, [key]: value }));

    const { data: materials = [] } = useQuery({
        queryKey: ['stock-items', 'cost-post-form'],
        queryFn: () => getStockItemsBySubsidiary(),
        enabled: form.kind === 'MATERIAL',
    });
    const { data: machines = [] } = useQuery({
        queryKey: ['equipment-costs', ''],
        queryFn: () => getEquipmentCosts(),
        enabled: form.kind === 'MACHINE',
    });

    const save = useMutation({
        mutationFn: () => (post ? updateCostPost(post.id, form) : createCostPost(form)),
        onSuccess: onSaved,
        onError: (err) => setError(getApiErrorMessage(err, t('costPosts.saveError'))),
    });

    return (
        <ModalShell
            isOpen
            onClose={onClose}
            title={post ? t('costPosts.editTitle') : t('costPosts.createTitle')}
            subtitle={t('costPosts.formHelp')}
        >
            <form
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    setError('');
                    save.mutate();
                }}
            >
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                    {t('costPosts.label')}
                    <input required maxLength={160} value={form.label} onChange={(e) => setField('label', e.target.value)} className={inputClass} />
                </label>
                <div className="sm:col-span-2">
                    <ErpSelect<CostPostKind>
                        label={t('costPosts.kind')}
                        value={form.kind}
                        onChange={(kind) => setField('kind', kind)}
                        options={COST_POST_KINDS.map((kind) => ({
                            value: kind,
                            label: t(`costPosts.kinds.${kind}`),
                            description: t(`costPosts.kindHelp.${kind}`),
                        }))}
                    />
                </div>
                {form.kind === 'MATERIAL' && (
                    <div className="sm:col-span-2">
                        <ErpSelect
                            label={t('costPosts.material')}
                            value={form.materialItemId ?? ''}
                            onChange={(id) => setField('materialItemId', id)}
                            options={[
                                { value: '', label: t('costPosts.materialNone') },
                                ...materials.map((item) => ({ value: item.id, label: item.name })),
                            ]}
                        />
                    </div>
                )}
                {form.kind === 'MACHINE' && (
                    <div className="sm:col-span-2">
                        <ErpSelect
                            label={t('costPosts.machine')}
                            required
                            value={form.equipmentId ?? ''}
                            onChange={(id) => setField('equipmentId', id)}
                            placeholder={t('costPosts.machinePlaceholder')}
                            options={machines.map((machine) => ({ value: machine.id, label: machine.equipmentName }))}
                        />
                    </div>
                )}
                {form.kind === 'PER_UNIT' && (
                    <label className="text-sm font-medium text-slate-700">
                        {t('costPosts.unitLabel')}
                        <input
                            maxLength={60}
                            placeholder={t('costPosts.unitLabelPlaceholder')}
                            value={form.unitLabel ?? ''}
                            onChange={(e) => setField('unitLabel', e.target.value)}
                            className={inputClass}
                        />
                    </label>
                )}
                <label className="text-sm font-medium text-slate-700">
                    {t('costPosts.code')}
                    <input
                        maxLength={30}
                        placeholder={t('costPosts.codePlaceholder')}
                        value={form.code ?? ''}
                        onChange={(e) => setField('code', e.target.value)}
                        className={inputClass}
                    />
                </label>
                {error && (
                    <p role="alert" className="sm:col-span-2 text-sm text-red-600">
                        {error}
                    </p>
                )}
                <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                    <button type="button" onClick={onClose} className="h-9 px-4 rounded-[var(--radius-sm)] bg-slate-100 text-sm font-medium text-slate-700 hover:bg-slate-200">
                        {t('common.cancel')}
                    </button>
                    <button
                        type="submit"
                        disabled={save.isPending || (form.kind === 'MACHINE' && !form.equipmentId)}
                        className="h-9 px-4 rounded-[var(--radius-sm)] bg-[#c6e911] text-sm font-semibold text-slate-900 hover:bg-[#b4d60e] disabled:opacity-50"
                    >
                        {save.isPending ? t('common.saving') : t('common.save')}
                    </button>
                </div>
            </form>
        </ModalShell>
    );
};

export default CostPostFormModal;
