import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { Loader2, Plus, ReceiptText, ShoppingCart, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import {
  convertNeedToExpense,
  convertNeedToPurchaseOrder,
  NeedExpenseCategory,
  NeedRequest,
} from "../../services/apiPurchasing/apiNeedRequests";
import { getSuppliersPaginated } from "../../services/apiPurchasing/apiSupplier";
import { getStockItemsPaginated } from "../../services/apiPurchasing/apiStockItems";
import { PaymentTerms, StockItem, Supplier } from "../../types";
import { AsyncSelect } from "../ui/AsyncSelect";
import ErpSelect from "../ui/ErpSelect";

const categories: NeedExpenseCategory[] = [
  "PURCHASE_COST",
  "ADVERTISING",
  "TRANSPORT",
  "SERVICES",
  "PACKAGING",
  "RENT",
  "SALARIES",
  "INSURANCE",
  "COMMISSIONS",
  "TRANSACTION_FEES",
  "OTHER",
];

const inputCls =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-100 disabled:opacity-50";

interface PoLineDraft {
  key: number;
  productId: string;
  quantity: number;
  purchasePrice: number;
  purchaseUnitId?: string;
}

export default function NeedRequestConversionPanels({
  request,
  canConvertExpense,
  canConvertPo,
  onConverted,
}: {
  request: NeedRequest;
  canConvertExpense: boolean;
  canConvertPo: boolean;
  onConverted: (message: string) => void;
}) {
  const { t, formatCurrency } = useI18n();
  const client = useQueryClient();

  const [mode, setMode] = useState<"none" | "expense" | "po">("none");

  // Expense form state
  const [category, setCategory] = useState<NeedExpenseCategory>("OTHER");
  const [expenseAmount, setExpenseAmount] = useState(
    Number(request.estimatedBudget) > 0 ? String(request.estimatedBudget) : "",
  );
  const [expenseDesc, setExpenseDesc] = useState(request.description || "");

  // Purchase Order form state
  const [supplierId, setSupplierId] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>(
    PaymentTerms.CREDIT,
  );
  const [poLines, setPoLines] = useState<PoLineDraft[]>([
    { key: 1, productId: "", quantity: 1, purchasePrice: 0 },
  ]);

  const errorText = (error: unknown) => {
    if (isAxiosError(error)) {
      const msg: unknown = error.response?.data?.message;
      if (typeof msg === "string") return msg;
      if (Array.isArray(msg)) return msg.join(", ");
    }
    return t("needs.error");
  };

  const expenseMutation = useMutation({
    mutationFn: () =>
      convertNeedToExpense(request.id, {
        category,
        amount: expenseAmount ? Number(expenseAmount) : undefined,
        description: expenseDesc.trim() || undefined,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["need-requests"] });
      void client.invalidateQueries({ queryKey: ["expenses"] });
      setMode("none");
      onConverted(t("needs.convertExpenseSuccess"));
    },
  });

  const poMutation = useMutation({
    mutationFn: () =>
      convertNeedToPurchaseOrder(request.id, {
        supplierId,
        expectedDeliveryDate,
        paymentTerms,
        items: poLines
          .filter((l) => l.productId && l.quantity > 0 && l.purchasePrice >= 0)
          .map((l) => ({
            productId: l.productId,
            quantity: l.quantity,
            purchasePrice: l.purchasePrice,
            purchaseUnitId: l.purchaseUnitId,
          })),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["need-requests"] });
      void client.invalidateQueries({ queryKey: ["purchaseOrders"] });
      setMode("none");
      onConverted(t("needs.convertPoSuccess"));
    },
  });

  if (!canConvertExpense && !canConvertPo) return null;

  const poTotal = poLines.reduce(
    (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.purchasePrice) || 0),
    0,
  );
  const poValid =
    !!supplierId &&
    !!expectedDeliveryDate &&
    poLines.some((l) => l.productId && l.quantity > 0);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap gap-2">
        {canConvertExpense && (
          <button
            type="button"
            onClick={() => setMode(mode === "expense" ? "none" : "expense")}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              mode === "expense"
                ? "border-lime-500 bg-[#c6e911] text-slate-900"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <ReceiptText className="h-4 w-4" />
            {t("needs.convertExpense")}
          </button>
        )}
        {canConvertPo && (
          <button
            type="button"
            onClick={() => setMode(mode === "po" ? "none" : "po")}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              mode === "po"
                ? "border-lime-500 bg-[#c6e911] text-slate-900"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <ShoppingCart className="h-4 w-4" />
            {t("needs.convertPo")}
          </button>
        )}
      </div>

      {mode === "expense" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            expenseMutation.mutate();
          }}
          className="space-y-3 border-t border-slate-200 pt-3"
        >
          <p className="text-xs text-slate-500">{t("needs.convertExpenseHint")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className="text-xs font-medium text-slate-600">
                {t("needs.payCategory")}
              </span>
              <ErpSelect<NeedExpenseCategory>
                value={category}
                onChange={setCategory}
                options={categories.map((c) => ({
                  value: c,
                  label: t(`needs.categories.${c}`),
                }))}
                className="mt-1.5 w-full"
                size="md"
              />
            </div>
            <label className="block text-xs font-medium text-slate-600">
              {t("needs.payAmount")}
              <input
                type="number"
                min="1"
                step="0.01"
                required
                className={inputCls}
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-600">
            {t("needs.description")}
            <textarea
              rows={2}
              className={inputCls}
              value={expenseDesc}
              onChange={(e) => setExpenseDesc(e.target.value)}
            />
          </label>
          {expenseMutation.isError && (
            <p role="alert" className="text-xs text-rose-700">
              {errorText(expenseMutation.error)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("none")}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={expenseMutation.isPending || !(Number(expenseAmount) > 0)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c6e911] px-4 py-2 text-xs font-bold text-slate-900 disabled:opacity-50"
            >
              {expenseMutation.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              {t("needs.convertExpense")}
            </button>
          </div>
        </form>
      )}

      {mode === "po" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!poValid) return;
            poMutation.mutate();
          }}
          className="space-y-3 border-t border-slate-200 pt-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <AsyncSelect<Supplier>
                queryKey={`need-po-suppliers-${request.subsidiary.id}`}
                label={t("purchasing.form.supplier")}
                placeholder={t("purchasing.form.selectSupplier")}
                value={supplierId || undefined}
                onChange={(v) => setSupplierId(v || "")}
                getOptionLabel={(s) => s.supplierName}
                getOptionValue={(s) => s.id}
                fetcher={({ page, limit, search }) =>
                  getSuppliersPaginated({
                    page,
                    limit,
                    search,
                    subsidiaryId: request.subsidiary.id,
                  })
                }
              />
            </div>
            <label className="block text-xs font-medium text-slate-600">
              {t("purchasing.form.deliveryDate")}
              <input
                type="date"
                required
                className={inputCls}
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              />
            </label>
            <div>
              <span className="text-xs font-medium text-slate-600">
                {t("purchasing.form.paymentTerms")}
              </span>
              <ErpSelect<PaymentTerms>
                value={paymentTerms}
                onChange={setPaymentTerms}
                className="mt-1.5 w-full"
                size="md"
                options={[
                  { value: PaymentTerms.CREDIT, label: t("purchasing.terms_CREDIT") },
                  { value: PaymentTerms.IMMEDIATE, label: t("purchasing.terms_IMMEDIATE") },
                  { value: PaymentTerms.DRAFT_PAYMENT, label: t("purchasing.terms_DRAFT_PAYMENT") },
                ]}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {t("purchasing.form.products")}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPoLines((prev) => [
                    ...prev,
                    {
                      key: Date.now() + prev.length,
                      productId: "",
                      quantity: 1,
                      purchasePrice: 0,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-lime-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                {t("purchasing.form.addProduct")}
              </button>
            </div>
            {poLines.map((line, idx) => (
              <div
                key={line.key}
                className="grid grid-cols-12 gap-2 items-end rounded-xl border border-slate-200 bg-white p-2.5"
              >
                <div className="col-span-6">
                  <AsyncSelect<StockItem>
                    queryKey={`need-po-items-${request.subsidiary.id}-${idx}`}
                    label={t("purchasing.form.product")}
                    placeholder={t("purchasing.form.selectProduct")}
                    value={line.productId || undefined}
                    onChange={(val, item) =>
                      setPoLines((prev) =>
                        prev.map((p) =>
                          p.key === line.key
                            ? {
                                ...p,
                                productId: val || "",
                                purchasePrice:
                                  p.purchasePrice > 0
                                    ? p.purchasePrice
                                    : Number(item?.averageCost ?? item?.costPrice ?? 0),
                                purchaseUnitId: item?.baseUnitId ?? undefined,
                              }
                            : p,
                        ),
                      )
                    }
                    getOptionLabel={(s) => s.name}
                    getOptionValue={(s) => s.id}
                    fetcher={({ page, limit, search }) =>
                      getStockItemsPaginated({
                        page,
                        limit,
                        search,
                        subsidiaryId: request.subsidiary.id,
                      })
                    }
                  />
                </div>
                <label className="col-span-2 text-xs text-slate-600">
                  {t("purchasing.form.quantity")}
                  <input
                    type="number"
                    min="1"
                    className={inputCls}
                    value={line.quantity}
                    onChange={(e) =>
                      setPoLines((prev) =>
                        prev.map((p) =>
                          p.key === line.key
                            ? { ...p, quantity: Math.max(1, Number(e.target.value) || 1) }
                            : p,
                        ),
                      )
                    }
                  />
                </label>
                <label className="col-span-3 text-xs text-slate-600">
                  {t("purchasing.form.purchasePrice")}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className={inputCls}
                    value={line.purchasePrice}
                    onChange={(e) =>
                      setPoLines((prev) =>
                        prev.map((p) =>
                          p.key === line.key
                            ? { ...p, purchasePrice: Math.max(0, Number(e.target.value) || 0) }
                            : p,
                        ),
                      )
                    }
                  />
                </label>
                <div className="col-span-1 flex justify-end pb-1">
                  {poLines.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPoLines((prev) => prev.filter((p) => p.key !== line.key))
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              {t("purchasing.total")} : <strong>{formatCurrency(poTotal)}</strong>
            </span>
          </div>

          {poMutation.isError && (
            <p role="alert" className="text-xs text-rose-700">
              {errorText(poMutation.error)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("none")}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={poMutation.isPending || !poValid}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c6e911] px-4 py-2 text-xs font-bold text-slate-900 disabled:opacity-50"
            >
              {poMutation.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              {t("needs.convertPo")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
