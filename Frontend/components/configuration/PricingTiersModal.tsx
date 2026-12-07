import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, Trash2, X } from 'lucide-react';
import { Product } from '../../types/models';
import {
  getProductPricingTiers,
  replaceProductPricingTiers,
} from '../../services/apiE-commerce/apiProducts';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';

interface PricingTiersModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
}

interface TierDraft {
  minQuantity: number;
  unitPrice: number;
  label: string;
}

const DEFAULT_QUANTITIES = [100, 500, 1000];

const PricingTiersModal: React.FC<PricingTiersModalProps> = ({
  isOpen,
  onClose,
  product,
}) => {
  const { formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tiers, setTiers] = useState<TierDraft[]>([]);

  const { data: existingTiers = [], isLoading } = useQuery({
    queryKey: ['product-pricing-tiers', product?.id],
    queryFn: () => getProductPricingTiers(product!.id),
    enabled: isOpen && !!product?.id,
  });

  useEffect(() => {
    if (!isOpen) return;
    if (existingTiers.length > 0) {
      setTiers(
        existingTiers.map((t) => ({
          minQuantity: t.minQuantity,
          unitPrice: Number(t.unitPrice),
          label: t.label ?? '',
        })),
      );
    } else {
      setTiers([]);
    }
  }, [existingTiers, isOpen]);

  const { mutate: saveTiers, isPending } = useMutation({
    mutationFn: () =>
      replaceProductPricingTiers(
        product!.id,
        tiers
          .filter((t) => t.minQuantity > 0 && t.unitPrice >= 0)
          .sort((a, b) => a.minQuantity - b.minQuantity),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['product-pricing-tiers', product?.id],
      });
      toast.success('Grille enregistrée', 'Les paliers tarifaires indicatifs ont été mis à jour.');
      onClose();
    },
    onError: (err: any) => {
      toast.error(
        'Erreur',
        err?.response?.data?.message || 'Impossible d’enregistrer les paliers.',
      );
    },
  });

  if (!isOpen || !product) return null;

  const handleAddTier = (minQty?: number) => {
    const used = new Set(tiers.map((t) => t.minQuantity));
    const suggestedQty =
      minQty ??
      DEFAULT_QUANTITIES.find((q) => !used.has(q)) ??
      Math.max(100, (tiers[tiers.length - 1]?.minQuantity ?? 0) + 500);
    setTiers((prev) => [
      ...prev,
      { minQuantity: suggestedQty, unitPrice: 0, label: `Dès ${suggestedQty} ex.` },
    ]);
  };

  return (
    <div
      className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 rounded-xl bg-[#c6e911]/25 text-slate-900 grid place-items-center">
              <Layers className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Grille tarifaire indicative — {product.name}
              </h3>
              <p className="text-xs text-slate-500">
                Paliers de prix unitaire TTC conseillés selon la quantité commandée
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
          {isLoading ? (
            <div className="h-28 rounded-xl bg-slate-100 animate-pulse" />
          ) : tiers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-3">
              <p className="text-sm text-slate-600">
                Aucun palier configuré pour ce service. Le prix reste calculé manuellement ou via les machines.
              </p>
              <button
                type="button"
                onClick={() =>
                  setTiers([
                    { minQuantity: 100, unitPrice: 0, label: 'Pack 100 ex.' },
                    { minQuantity: 500, unitPrice: 0, label: 'Pack 500 ex.' },
                    { minQuantity: 1000, unitPrice: 0, label: 'Pack 1 000 ex.' },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9F19C] bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-text)] hover:brightness-95 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Pré-remplir 100 / 500 / 1 000 ex.
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {tiers.map((tier, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2.5 items-center rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                >
                  <div className="col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Qté min.
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={tier.minQuantity || ''}
                      onChange={(e) => {
                        const next = parseInt(e.target.value, 10) || 1;
                        setTiers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, minQuantity: next } : row)),
                        );
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div className="col-span-4">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      PU indicatif (FCFA)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="10"
                      value={tier.unitPrice || ''}
                      onChange={(e) => {
                        const next = parseFloat(e.target.value) || 0;
                        setTiers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, unitPrice: next } : row)),
                        );
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div className="col-span-4">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Libellé (optionnel)
                    </label>
                    <input
                      type="text"
                      value={tier.label}
                      onChange={(e) =>
                        setTiers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)),
                        )
                      }
                      placeholder={`Total ≈ ${formatCurrency(tier.minQuantity * tier.unitPrice)}`}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end pt-4">
                    <button
                      type="button"
                      onClick={() => setTiers((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      aria-label="Supprimer le palier"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleAddTier()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter un palier
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => saveTiers()}
            className="px-4 py-2 rounded-lg bg-[#c6e911] text-xs font-semibold text-slate-900 hover:bg-[#b5d60e] disabled:opacity-50 cursor-pointer"
          >
            {isPending ? 'Enregistrement...' : 'Enregistrer la grille'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PricingTiersModal;
