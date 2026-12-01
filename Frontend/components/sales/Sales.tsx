import InvoicesList from './InvoicesList';
import SavView from '../production/SavView';
import CreditNotesList from './CreditNotesList';
import { getNetToPay } from '../../utils/netToPay';
import { isSuperAdmin as hasSuperAdminRole } from '../../utils/isSuperAdmin';
import { useOrderNotificationSelection } from '../../hooks/useOrderNotificationSelection';
import React, { useState, useMemo, useRef, useEffect } from "react";
import axios from 'axios';
import {
  Order,
  OrderItem,
  PaymentStatus,
  OrderStatus,
  Product,
  Contact,
  CustomerPaymentMethod,
} from "../../types";
import { useI18n } from "../../i18n";
import { useToast } from "../../context/ToastContext";
import SelectFilter from "../filters/SelectFilter";
import PeriodFilter from "../filters/PeriodFilter";
import IconDocumentText from "../icons/IconDocumentText";
import IconEye from "../icons/IconEye";
import IconClipboardList from "../icons/IconClipboardList";
import BonDeLivraison from "../../Pages/BonDeLivraison";
import BonDeCommande from "../../Pages/BonDeCommande";
import OrderDetailsPanel from "../production/OrderDetailsPanel";
import IconInvoice from "../icons/IconInvoice";
import InvoiceModal from "../../Pages/InvoiceModal";
import RecordPaymentModal from "./RecordPaymentModal";
import OrderStatusUpdateModal from "./OrderStatusUpdateModal";
import IconCoins from "../icons/IconCoins";
import IconEdit from "../icons/IconEdit";
import IconChevronDown from "../icons/IconChevronDown";
import IconCheckCircle from "../icons/IconCheckCircle";
import IconExclamationTriangle from "../icons/IconExclamationTriangle";
import NewOrder, { NewOrderDraft } from "../../Pages/NewOrder";
import EmptyState from "../ui/EmptyState";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getOrders,
  recordOrderPayment,
  updateOrderStatus,
  validateOrderForProduction,
  createOrderBySalesRepJson,
  FindAllOrdersDto,
  getTopSellingProducts,
  TopSellingProduct,
} from "../../services/apiE-commerce/apiOrders";
import { getServicesCatalog } from "../../services/apiE-commerce/apiProducts";
import { getContacts } from "../../services/apiCrm/apicontacts";
import { allowedOrderTransitions, canManageProduction, isBeforeProduction } from '../../utils/orderWorkflow';
import { getAllUsers } from "../../services/apiCommon/apiUserAuth";
import { getSubsidiaries } from "../../services/apiCommon/apiSubsidiaries";
import { useAuth } from "../../context/AuthContext";
import { UserRole } from "../../types";
import { getPresetPeriodDates } from "../../utils/datePeriods";
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { PageHeader, TabBar } from '../ui';

// Payload envoyé à POST /ecommerce/orders/by-salesrep/json — mis en cache le
// temps de la requête pour enrichir la réponse API (qui ne renvoie pas tous
// les champs calculés côté client) sans risque de race condition (voir ref
// lastOrderDataRef ci-dessous).
type SalesTab = "history" | "new" | "invoices" | "creditNotes" | "sav";

type SalesRepOrderPayload = {
  customerId?: string;
  occasionalCustomer?: NewOrderDraft['occasionalCustomer'];
  customerName: string;
  paymentDueDate: string;
  paymentMethod: CustomerPaymentMethod;
  source: 'MANUAL' | 'WEB_ORDER' | 'QUOTE_REQUEST';
  items: Array<{ productId: string; quantity: number; unitPrice: number; options: Array<{ optionType: string; optionValue: string }> }>;
  date?: string;
  subtotal?: number;
  taxAmount?: number;
  totalAmount?: number;
  applyTax?: boolean;
  applyAir?: boolean;
  applyVatWithholding?: boolean;
  globalDiscount?: number;
  globalDiscountType?: Order['globalDiscountType'];
};

const initialFilterState: FindAllOrdersDto = { period: "all_time" };
const parseDate = (dateStr: string | undefined): Date | null => {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  return isNaN(date.getTime()) ? null : date;
};

const getPeriodDates = (period: FindAllOrdersDto["period"]) => {
  return getPresetPeriodDates(period || 'all_time');
};

const Sales: React.FC = () => {
  const { user, subsidiary } = useAuth();
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<SalesTab>("history");
  const lastOrderDataRef = useRef<SalesRepOrderPayload | null>(null);

  const effectiveRole = user?.activeRole ?? user?.userRole;
  const hasGlobalScope = hasSuperAdminRole(user);
  const canRecordPayment = !hasGlobalScope && effectiveRole === UserRole.CAISSIER;
  const canFilterByCommercial =
    effectiveRole === UserRole.SUPER_ADMIN ||
    effectiveRole === UserRole.ADMIN ||
    effectiveRole === UserRole.FINANCIAL_DIRECTOR;

  // --- TanStack Query Data Fetching ---
  const { data: contacts = [] } = useQuery<Contact[]>({
    queryKey: ["contacts", subsidiary?.id],
    queryFn: getContacts,
    enabled: !!subsidiary,
  });

  const { data: products = [], isLoading: isLoadingProducts } = useQuery<
    Product[]
  >({
    queryKey: ["services-catalog"],
    queryFn: () => getServicesCatalog(),
    enabled: !!subsidiary,
  });
  const { data: subsidiariesList = [] } = useQuery({
    queryKey: ["subsidiaries"],
    queryFn: getSubsidiaries,
    enabled: hasGlobalScope,
    staleTime: 5 * 60 * 1000,
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ["users"],
    queryFn: getAllUsers,
    enabled: canFilterByCommercial,
    staleTime: 5 * 60 * 1000,
  });

  // State for filters — doit être déclaré avant les useMemo qui en dépendent
  const [filters, setFilters] = useState<FindAllOrdersDto>(initialFilterState);
  const [appliedFilters, setAppliedFilters] =
    useState<FindAllOrdersDto>(initialFilterState);

  const commercialOptions = useMemo(() => {
    return allUsers
      .filter((u: any) => {
        const isCommercial =
          u.userRole === UserRole.COMMERCIAL ||
          (u.additionalRoles ?? []).includes(UserRole.COMMERCIAL);
        if (!isCommercial) return false;
        if (hasGlobalScope && filters.subsidiaryId) return u.subsidiaryId === filters.subsidiaryId;
        if (!hasGlobalScope) return u.subsidiaryId === subsidiary?.id;
        return true;
      })
      .map((u: any) => ({ value: u.id, label: u.userName ?? u.email }));
  }, [allUsers, hasGlobalScope, filters.subsidiaryId, subsidiary?.id]);

  const { data: filteredOrders = [], isLoading: isLoadingOrders } = useQuery<
    Order[]
  >({
    queryKey: ["orders", subsidiary?.id, appliedFilters],
    queryFn: () => getOrders(appliedFilters),
    enabled: !!subsidiary,
  });
  const { pageItems: pageOrders, meta: ordersMeta, setPage } = useClientPagination(filteredOrders);

  const {
    data: topSellingProducts = [],
    isLoading: isLoadingTopSellingProducts,
  } = useQuery<TopSellingProduct[]>({
    queryKey: [
      "top-selling-products",
      subsidiary?.id,
      appliedFilters.subsidiaryId,
      appliedFilters.salesRepId,
    ],
    queryFn: () =>
      getTopSellingProducts({
        subsidiaryId: appliedFilters.subsidiaryId,
        salesRepId: appliedFilters.salesRepId,
      }),
    enabled: !!subsidiary,
  });

  if (!subsidiary || !user) {
    // This should ideally be handled by a protected route, but this is a safeguard.
    return <div>Chargement ou erreur d'authentification...</div>;
  }

  // --- TanStack Query Mutations ---
  const { mutate: recordPaymentMutate } = useMutation({
    mutationFn: (payload: {
      orderId: string;
      amount: number;
      paymentMethod: CustomerPaymentMethod;
      bankAccountId?: string;
      cashRegisterId?: string;
      transactionReference?: string;
    }) => recordOrderPayment(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['treasury-accounts'] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(
        "Paiement enregistré!",
        "Le paiement a été enregistré avec succès.",
      );
    },
    onError: () => {
      toast.error(
        "Erreur de paiement",
        "Une erreur est survenue lors de l'enregistrement du paiement.",
      );
    },
  });

  const { mutate: updateOrderStatusMutate, isPending: isUpdatingOrderStatus } = useMutation({
    mutationFn: updateOrderStatus,
    onSuccess: (updatedOrder, payload) => {
      setUpdatingStatusOrder(null);
      if (payload.delivery) setBlOrder({ order: updatedOrder, deliveryId: payload.delivery.id });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ['customerOrders'] });
      queryClient.invalidateQueries({ queryKey: ['productionOrders'] });
      queryClient.invalidateQueries({ queryKey: ['pendingValidationOrders'] });
      if (payload.status === OrderStatus.CANCELLED) {
        void queryClient.invalidateQueries();
        toast.success(t('order.cancellationSaved'));
        return;
      }
      if (payload.delivery) {
        toast.success(t('bonDeLivraison.saved'));
        return;
      }
      toast.success(
        "Statut mis à jour!",
        "Le statut de la commande a été mis à jour avec succès.",
      );
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['orders'] });
      }
      toast.error(
        "Erreur de mise à jour",
        axios.isAxiosError(error) && typeof error.response?.data?.message === 'string'
          ? error.response.data.message
          : "Une erreur est survenue lors de la mise à jour du statut.",
      );
    },
  });

  const { mutate: validateOrderMutate, isPending: isValidatingOrder } = useMutation({
    mutationFn: validateOrderForProduction,
    onSuccess: () => {
      for (const key of ['orders', 'productionOrders', 'pendingValidationOrders']) void queryClient.invalidateQueries({ queryKey: [key] });
      toast.success(t('order.validationSuccess'));
    },
    onError: () => toast.error(t('order.workflowError')),
  });

  const { mutateAsync: createOrderMutate } = useMutation({
    mutationFn: createOrderBySalesRepJson,
    onSuccess: (newOrder) => {
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.success("Commande créée!", "La commande a été créée avec succès.");

      // Fusionner la réponse de l'API avec les données envoyées (via ref pour éviter race condition)
      const cachedData = lastOrderDataRef.current;
      const enrichedOrder: Order = {
        ...newOrder,
        date: newOrder.date || cachedData?.date || new Date().toISOString(),
        totalAmount: newOrder.totalAmount ?? cachedData?.totalAmount ?? 0,
        paymentDueDate: newOrder.paymentDueDate || cachedData?.paymentDueDate || '',
        subtotal: newOrder.subtotal ?? cachedData?.subtotal ?? 0,
        taxAmount: newOrder.taxAmount ?? cachedData?.taxAmount ?? 0,
      };

      setBonDeCommandeOrder(enrichedOrder);
      setActiveTab("history");
      lastOrderDataRef.current = null;
    },
    onError: () => {
      lastOrderDataRef.current = null;
    },
  });

  const handlePlaceOrder = async (
    newOrderData: NewOrderDraft,
  ) => {
    const itemsForJson = newOrderData.items.map((item: OrderItem) => {
      // Convertir les options en tableau d'objets {optionType, optionValue}
      const optionsArray = item.options
        ? Object.entries(item.options).map(([optionType, optionValue]: [string, string]) => ({
            optionType,
            optionValue: String(optionValue),
          }))
        : [];

      return {
        // item vient du panier local (NewOrder.tsx), pas d'une réponse API —
        // product y est toujours renseigné, contrairement aux commandes
        // existantes lues depuis le backend (voir OrderItem.product dans
        // types/models.ts).
        productId: item.product!.id,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount,
        assemblyPrice: item.assemblyPrice,
        options: optionsArray,
        specValues: item.specValues,
        productionSteps: item.productionSteps,
        productionSummary: item.productionSummary,
      };
    });

    // Créer l'objet de commande pour l'endpoint JSON
    const orderData: SalesRepOrderPayload = {
      customerId: newOrderData.occasionalCustomer ? undefined : newOrderData.customerId,
      occasionalCustomer: newOrderData.occasionalCustomer,
      customerName: newOrderData.customerName,
      paymentDueDate: newOrderData.paymentDueDate,
      paymentMethod: newOrderData.paymentMethod,
      source: "MANUAL",
      items: itemsForJson,
      date: newOrderData.date,
      subtotal: newOrderData.subtotal,
      taxAmount: newOrderData.taxAmount,
      totalAmount: newOrderData.totalAmount,
      applyTax: newOrderData.applyTax,
      applyAir: newOrderData.applyAir,
      applyVatWithholding: newOrderData.applyVatWithholding,
      globalDiscount: newOrderData.globalDiscount,
      globalDiscountType: newOrderData.globalDiscountType,
    };

    // Capturer les données pour enrichir la réponse de l'API (via ref pour éviter race condition)
    lastOrderDataRef.current = orderData;
    await createOrderMutate(orderData);
  };

  // State for modals
  const [payingOrder, setPayingOrder] = useState<Order | null>(null);
  const [updatingStatusOrder, setUpdatingStatusOrder] = useState<Order | null>(
    null,
  );
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [blOrder, setBlOrder] = useState<{ order: Order; deliveryId?: string } | null>(null);
  const [bonDeCommandeOrder, setBonDeCommandeOrder] = useState<Order | null>(null);
  // Détail complet (infos générales, résumé financier, options/specs/fichier
  // BAT/workflow production par ligne) — distinct du simple dépliage de ligne
  // (expandedOrderId), qui ne montre que la liste d'articles.
  const notificationSelection = useOrderNotificationSelection('/dashboard/sales');
  const [detailsOrder, setDetailsOrder] = useState<Order | null>(null);
  useEffect(() => {
    if (notificationSelection.order) setDetailsOrder(notificationSelection.order);
  }, [notificationSelection.order]);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // State for UI toggles
  const [showOrderHistory, setShowOrderHistory] = useState(true);
  const [showTopProducts, setShowTopProducts] = useState(true);

  const handleApplyFilters = () => {
    // Nettoyer les filtres: supprimer les valeurs vides
    const cleanedFilters: FindAllOrdersDto = {};

    if (filters.customerId) cleanedFilters.customerId = filters.customerId;
    if (filters.productId) cleanedFilters.productId = filters.productId;
    if (filters.orderStatus) cleanedFilters.orderStatus = filters.orderStatus;
    if (filters.paymentStatus) cleanedFilters.paymentStatus = filters.paymentStatus;
    if (filters.period) cleanedFilters.period = filters.period;
    if (filters.startDate) cleanedFilters.startDate = filters.startDate;
    if (filters.endDate) cleanedFilters.endDate = filters.endDate;

    setAppliedFilters(cleanedFilters);
  };

  const handleResetFilters = () => {
    setFilters(initialFilterState);
    setAppliedFilters(initialFilterState);
  };

  const clientOptions = useMemo(
    () =>
      contacts.map((c) => ({
        value: c.id,
        label: `${c.contactName} (${c.company || "N/A"})`,
      })),
    [contacts],
  );
  const productOptions = useMemo(
    () => products.map((p) => ({ value: p.id, label: p.name })),
    [products],
  );
  const orderStatusOptions = useMemo(
    () =>
      Object.values(OrderStatus).map((s) => ({
        value: s,
        label: t(`order.status_${s}`),
      })),
    [t],
  );
  const paymentStatusOptions = useMemo(
    () =>
      Object.values(PaymentStatus).map((s) => ({
        value: s,
        label: t(`order.paymentStatus_${s}`),
      })),
    [t],
  );

  const getPaymentStatusClass = (status: PaymentStatus) => {
    switch (status) {
      case PaymentStatus.PAID:
        return "bg-green-100 text-green-800";
      case PaymentStatus.PARTIALLY_PAID:
        return "bg-yellow-100 text-yellow-800";
      case PaymentStatus.UNPAID:
        return "bg-red-100 text-red-800";
      default:
        return "bg-slate-100 text-slate-800";
    }
  };

  const formatDate = (raw?: string | null) => {
    if (!raw) return '—';
    const d = new Date(raw);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR');
  };

  const getOrderStatusClass = (status: OrderStatus) => {
    switch (status) {
      case OrderStatus.COMPLETED:
      case OrderStatus.DELIVERED:
        return "bg-green-100 text-green-800";
      case OrderStatus.IN_PRODUCTION:
      case OrderStatus.PENDING_DELIVERY:
        return "bg-yellow-100 text-yellow-800";
      case OrderStatus.PENDING_VALIDATION:
        return "bg-blue-100 text-blue-800";
      case OrderStatus.CANCELLED:
        return "bg-red-100 text-red-800";
      default:
        return "bg-slate-100 text-slate-800";
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: 'Commerce & Clients', to: '/dashboard/crm' },
          { label: t("sidebar.orders") },
        ]}
        title={t("sidebar.orders")}
        subtitle="Suivi des commandes clients, paiements et validation production."
      >
        <TabBar<SalesTab>
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: "history", label: t("myOrders.historyTab") },
            ...(hasGlobalScope ? [] : [{ value: "new" as const, label: t("myOrders.newOrderTab") }]),
            { value: "invoices", label: t("fiscalInvoice.tab") },
    { value: "sav", label: t("sav.title") },
            { value: "creditNotes", label: t("creditNote.tab") },
          ]}
        />
      </PageHeader>

      {activeTab === "invoices" && <InvoicesList />}
      {activeTab === "sav" && <SavView />}
      {activeTab === "creditNotes" && <CreditNotesList />}

      {activeTab === "history" && (
        <div className="space-y-5">
          {/* Order History Section */}
          <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs p-5 pt-0 space-y-4">
            <button
              onClick={() => setShowOrderHistory(!showOrderHistory)}
              className="w-full p-4 text-left flex justify-between items-center"
            >
              <h3 className="text-base font-semibold text-slate-900">
                {t("sales.orderHistoryTitle")}
              </h3>
              <IconChevronDown
                className={`h-6 w-6 transition-transform ${showOrderHistory ? "rotate-180" : ""}`}
              />
            </button>
            {showOrderHistory && (
              <div className="p-6 pt-0">
                <div className="bg-slate-50 rounded-lg px-4 my-6 py-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {hasGlobalScope && subsidiariesList.length > 0 && (
                      <SelectFilter
                        name="subsidiaryId"
                        label={t("analytics.allSubsidiaries")}
                        value={filters.subsidiaryId || ""}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            subsidiaryId: e.target.value,
                            salesRepId: "",
                          }))
                        }
                        options={(subsidiariesList as any[]).map((s) => ({ value: s.id, label: s.subsidiaryName }))}
                        placeholder={t("analytics.allSubsidiaries")}
                      />
                    )}
                    {canFilterByCommercial && commercialOptions.length > 0 && (
                      <SelectFilter
                        name="salesRepId"
                        label={t("crm.allCommercials")}
                        value={filters.salesRepId || ""}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            salesRepId: e.target.value,
                          }))
                        }
                        options={commercialOptions}
                        placeholder={t("crm.allCommercials")}
                      />
                    )}
                    <SelectFilter
                      name="customerId"
                      label={t("filter.client")}
                      value={filters.customerId || ""}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          customerId: e.target.value,
                        }))
                      }
                      options={clientOptions}
                      placeholder={t("filter.allClients")}
                    />
                    <SelectFilter
                      name="productId"
                      label={t("filter.product")}
                      value={filters.productId || ""}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          productId: e.target.value,
                        }))
                      }
                      options={productOptions}
                      placeholder={t("filter.allProducts")}
                    />
                    <SelectFilter
                      name="orderStatus"
                      label={t("filter.orderStatus")}
                      value={filters.orderStatus || ""}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          orderStatus: e.target.value as OrderStatus,
                        }))
                      }
                      options={orderStatusOptions}
                      placeholder={t("filter.allOrderStatuses")}
                    />
                    <SelectFilter
                      name="paymentStatus"
                      label={t("filter.paymentStatus")}
                      value={filters.paymentStatus || ""}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          paymentStatus: e.target.value as PaymentStatus,
                        }))
                      }
                      options={paymentStatusOptions}
                      placeholder={t("filter.allPaymentStatuses")}
                    />
                    <div className="md:col-span-2 lg:col-span-4">
                      <PeriodFilter
                        period={filters.period || "all_time"}
                        onPeriodChange={(e) => {
                          const period = e.target
                            .value as FindAllOrdersDto["period"];

                          const dates = getPeriodDates(period);
                          if (period === "all_time") {
                            setFilters((prev) => {
                              const { startDate, endDate, ...rest } = prev;

                              return {
                                ...rest,
                                period,
                              };
                            });
                          } else {
                            setFilters((prev) => ({
                              ...prev,
                              period,
                              startDate: dates.startDate,
                              endDate: dates.endDate,
                            }));
                          }
                        }}
                        startDate={filters.startDate || ""}
                        onStartDateChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            startDate: e.target.value,
                            period: "custom",
                          }))
                        }
                        endDate={filters.endDate || ""}
                        onEndDateChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            endDate: e.target.value,
                            period: "custom",
                          }))
                        }
                      />
                    </div>
                    <div className="md:col-span-2 lg:col-span-4 flex justify-end items-center gap-2 mt-2">
                      <button
                        onClick={handleResetFilters}
                        className="px-4 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors h-10"
                      >
                        {t("filter.reset")}
                      </button>
                      <button
                        onClick={handleApplyFilters}
                        className="px-4 py-2 bg-[#c6e911] text-slate-800 text-sm font-semibold rounded-md hover:bg-[#adc40f] transition-colors h-10"
                      >
                        {t("filter.apply")}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="relative w-full max-w-full overflow-hidden">
                  <div className="w-full overflow-x-auto">
                    <div className="min-w-max w-full">
                      {isLoadingOrders ? (
                        <table className="w-full text-[13px] text-left text-slate-700">
                          <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                            <tr>
                              <th className="px-3 py-3 bg-slate-50 w-8"></th>
                              <th className="px-4 py-3 bg-slate-50 whitespace-nowrap">{t("order.orderId")}</th>
                              <th className="px-4 py-3 bg-slate-50 whitespace-nowrap">{t("order.customer")}</th>
                              <th className="px-4 py-3 bg-slate-50 whitespace-nowrap">{t("order.date")}</th>
                              <th className="px-4 py-3 bg-slate-50 text-right whitespace-nowrap">{t("order.total")}</th>
                              <th className="px-4 py-3 bg-slate-50 text-right whitespace-nowrap">{t("invoice.tax")}</th>
                              <th className="px-4 py-3 bg-slate-50 text-center whitespace-nowrap">{t("order.paymentStatus")}</th>
                              <th className="px-4 py-3 bg-slate-50 text-center whitespace-nowrap">{t("order.orderStatus")}</th>
                              <th className="sticky right-0 z-10 px-4 py-3 bg-slate-100 text-center whitespace-nowrap border-l border-slate-200 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.08)]">{t("common.actions")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: 4 }).map((_, i) => (
                              <tr key={i} className="bg-white border-b" style={{ opacity: 1 - i * 0.1 }}>
                                <td className="px-3 py-4"><div className="h-3 w-4 bg-slate-200 rounded animate-pulse" /></td>
                                <td className="px-4 py-4"><div className="h-3 w-16 bg-slate-200 rounded animate-pulse" /></td>
                                <td className="px-4 py-4"><div className="h-3 w-28 bg-slate-200 rounded animate-pulse" /></td>
                                <td className="px-4 py-4"><div className="h-3 w-20 bg-slate-200 rounded animate-pulse" /></td>
                                <td className="px-4 py-4"><div className="h-3 w-20 bg-slate-200 rounded animate-pulse ml-auto" /></td>
                                <td className="px-4 py-4"><div className="h-3 w-16 bg-slate-200 rounded animate-pulse ml-auto" /></td>
                                <td className="px-4 py-4 text-center"><div className="h-5 w-20 bg-slate-200 rounded-full animate-pulse mx-auto" /></td>
                                <td className="px-4 py-4 text-center"><div className="h-5 w-20 bg-slate-200 rounded-full animate-pulse mx-auto" /></td>
                                <td className="sticky right-0 z-10 px-4 py-4 text-center bg-white border-l border-slate-200"><div className="h-5 w-24 bg-slate-200 rounded animate-pulse mx-auto" /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <>
                          <table className="w-full text-[13px] text-left text-slate-700">
                            <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                              <tr>
                                <th scope="col" className="px-3 py-3 bg-slate-50 whitespace-nowrap"></th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 whitespace-nowrap">{t("order.orderId")}</th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 whitespace-nowrap">{t("order.customer")}</th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 whitespace-nowrap">{t("order.date")}</th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 text-right whitespace-nowrap">{t("order.total")}</th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 text-right whitespace-nowrap">{t("invoice.tax")}</th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 text-center whitespace-nowrap">{t("order.paymentStatus")}</th>
                                <th scope="col" className="px-4 py-3 bg-slate-50 text-center whitespace-nowrap">{t("order.orderStatus")}</th>
                                <th scope="col" className="sticky right-0 z-10 px-4 py-3 bg-slate-100 text-center whitespace-nowrap border-l border-slate-200 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.08)]">{t("common.actions")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pageOrders.map((order) => {
                                const isExpanded = expandedOrderId === order.id;
                                const today = new Date();
                                today.setHours(0, 0, 0, 0);
                                const isPaymentLate = order.status !== OrderStatus.CANCELLED && order.paymentStatus !== PaymentStatus.PAID && order.paymentDueDate && new Date(order.paymentDueDate) < today;
                                const hasStatusIssue = order.status === OrderStatus.CANCELLED;
                                const orderItems = (order.orderItems?.length ? order.orderItems : order.items) ?? [];

                                return (
                                  <React.Fragment key={order.id}>
                                    <tr
                                      className="bg-white border-b hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                                      onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                                    >
                                      <td className="px-2 py-4">
                                        <svg className={`w-5 h-5 transition-transform text-slate-400 ${isExpanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                                        </svg>
                                      </td>
                                      <td className="px-4 py-3 font-semibold text-slate-800">{order.id}</td>
                                      <td className="px-4 py-3 truncate max-w-[200px]">{order.customerName}</td>
                                      <td className="px-4 py-3">{formatDate(order.orderDate ?? order.date)}</td>
                                      <td className="px-4 py-3 text-right font-bold">
                                        {formatCurrency(order.totalAmount)}
                                        {order.amountPaid > 0 && order.amountPaid < getNetToPay(order) && (
                                          <div className="text-xs text-green-600 font-normal">
                                            Payé: {formatCurrency(order.amountPaid)}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-4 py-3 text-right text-slate-500">
                                        {formatCurrency(order.taxAmount)}
                                      </td>
                                      <td className="px-4 py-3 text-center">
                                        <div className="flex items-center justify-center gap-2">
                                          {hasStatusIssue ? '—' : (
                                            <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getPaymentStatusClass(order.paymentStatus)}`}>
                                              {t(`order.paymentStatus_${order.paymentStatus}`)}
                                            </span>
                                          )}
                                          {isPaymentLate && (
                                            <span title={t("sales.paymentOverdue")}>
                                              <IconExclamationTriangle className="h-5 w-5 text-red-500" />
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="px-4 py-3 text-center">
                                        <div className="flex items-center justify-center gap-2">
                                          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getOrderStatusClass(order.status)}`}>
                                            {t(`order.status_${order.status}`)}
                                          </span>
                                          {order.cancellationReason && (
                                            <span className="max-w-xs break-words text-xs text-slate-600">
                                              {t('order.cancellationReason')} · {order.cancellationReason}
                                            </span>
                                          )}
                                          {order.status === OrderStatus.IN_PRODUCTION && <span className="text-xs text-slate-500">{t(`production.status_${order.productionStatus}`)}</span>}
                                          {hasStatusIssue && (
                                            <span title={t("sales.statusIssue")}>
                                              <IconExclamationTriangle className="h-5 w-5 text-orange-500" />
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td
                                        className="sticky right-0 z-10 px-4 py-4 text-center bg-white border-l border-slate-200 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.08)]"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <div className="flex justify-center items-center space-x-1">
                                        {!hasGlobalScope && canManageProduction(effectiveRole) && isBeforeProduction(order.status) && (
                                          <button
                                            onClick={() => validateOrderMutate(order.id)}
                                            disabled={isValidatingOrder}
                                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-green-600 hover:bg-green-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 disabled:cursor-wait disabled:opacity-50 transition-colors"
                                            title={t("sales.validateForProduction")}
                                            aria-label={t("sales.validateForProduction")}
                                          >
                                            <IconCheckCircle className="h-4 w-4" />
                                          </button>
                                        )}
                                            {canRecordPayment && order.status !== OrderStatus.CANCELLED && order.paymentStatus !== PaymentStatus.PAID && (
                                              <button
                                                onClick={() => setPayingOrder(order)}
                                                className="p-2 text-green-600 hover:bg-green-100 rounded-full"
                                                title={t("order.recordPayment")}
                                              >
                                                <IconCoins className="h-5 w-5" />
                                              </button>
                                            )}
                                            {!hasGlobalScope && allowedOrderTransitions(order, effectiveRole).some(status => status !== OrderStatus.IN_PRODUCTION) && (
                                              <button
                                                onClick={() => setUpdatingStatusOrder(order)}
                                                className="p-2 text-blue-600 hover:bg-blue-100 rounded-full"
                                                title={t(order.status === OrderStatus.PENDING_DELIVERY ? 'order.confirmDelivery' : order.status === OrderStatus.DELIVERED ? 'order.closeOrder' : 'order.updateStatus')}
                                              >
                                                <IconEdit className="h-5 w-5" />
                                                {order.status === OrderStatus.PENDING_DELIVERY && <span className="text-xs">{t('order.confirmDelivery')}</span>}
                                                {order.status === OrderStatus.DELIVERED && <span className="text-xs">{t('order.closeOrder')}</span>}
                                              </button>
                                            )}
                                            <button
                                              onClick={() => setDetailsOrder(order)}
                                              className="p-2 text-slate-500 hover:bg-slate-100 rounded-full"
                                              title={t("common.view")}
                                            >
                                              <IconEye className="h-5 w-5" />
                                            </button>
                                            <button
                                              onClick={() => setBonDeCommandeOrder(order)}
                                              className="p-2 text-slate-500 hover:bg-slate-100 rounded-full"
                                              title={t("bonDeCommande.title")}
                                            >
                                              <IconClipboardList className="h-5 w-5" />
                                            </button>
                                            <button
                                              onClick={() => setInvoiceOrder(order)}
                                              className="p-2 text-slate-500 hover:bg-slate-100 rounded-full"
                                              title={t("invoice.viewInvoice")}
                                            >
                                              <IconInvoice className="h-5 w-5" />
                                            </button>
                                            <button
                                              onClick={() => setBlOrder({ order })}
                                              className="p-2 text-slate-500 hover:bg-slate-100 rounded-full"
                                              title={t("common.viewBL")}
                                            >
                                              <IconDocumentText className="h-5 w-5" />
                                            </button>
                                        </div>
                                      </td>
                                    </tr>
                                    {isExpanded && (
                                      <tr className="bg-slate-50">
                                        <td colSpan={9} className="p-4">
                                          <div className="pl-10">
                                            <h4 className="font-semibold text-sm mb-3 text-slate-700">
                                              Détails de la commande
                                            </h4>
                                            <ul className="space-y-2 max-h-72 overflow-y-auto pr-2">
                                              {orderItems.length === 0 ? (
                                                <li className="text-sm text-slate-400 italic py-2">Aucun article.</li>
                                              ) : orderItems.map((item, idx) => (
                                                <li key={item.id ?? idx} className="p-3 border rounded-xl bg-white flex items-center gap-4 hover:bg-slate-50 transition-colors">
                                                  <div className="flex-grow min-w-0">
                                                    <p className="font-semibold text-slate-800 truncate">{item.product?.name ?? '—'}</p>
                                                    <p className="text-xs text-slate-400">Réf: {item.product?.id ?? '—'}</p>
                                                  </div>
                                                  <div className="text-right shrink-0">
                                                    <div className="text-sm text-slate-600">{item.quantity} × {formatCurrency(item.unitPrice)}</div>
                                                    <div className="font-bold text-slate-800">{formatCurrency(item.quantity * item.unitPrice)}</div>
                                                  </div>
                                                </li>
                                              ))}
                                            </ul>
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                          <Pagination meta={ordersMeta} onPageChange={setPage} />
                          {filteredOrders.length === 0 && (
                            <EmptyState icon="order" title={t("filter.noResults")} />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Top Selling Products Section */}
          <div className="bg-white rounded-[var(--radius-md)] border border-[var(--border)]">
            <button
              onClick={() => setShowTopProducts(!showTopProducts)}
              className="w-full p-4 text-left flex justify-between items-center"
            >
              <h3 className="text-base font-semibold text-slate-900">
                {t("sales.topSellingProducts.title")}
              </h3>
              <IconChevronDown
                className={`h-6 w-6 transition-transform ${showTopProducts ? "rotate-180" : ""}`}
              />
            </button>
            {showTopProducts && (
              <div className="p-6 pt-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left text-slate-700">
                    <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                      <tr>
                        <th className="px-4 py-2.5">
                          {t("sales.topSellingProducts.product")}
                        </th>
                        <th className="px-4 py-2.5 text-center">
                          {t("sales.topSellingProducts.quantity")}
                        </th>
                        <th className="px-4 py-2.5 text-right">
                          {t("sales.topSellingProducts.revenue")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {topSellingProducts.map((p) => (
                        <tr
                          key={p.productName}
                          className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50"
                        >
                          <td className="px-4 py-3 font-semibold">
                            {p.productName}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {p.quantity}
                          </td>
                          <td className="px-4 py-3 text-right font-bold">
                            {formatCurrency(p.totalRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "new" && (
        isLoadingProducts ? (
          <div className="bg-white rounded-[var(--radius-md)] p-6 space-y-3 border border-[var(--border)]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-14 bg-slate-100 rounded animate-pulse" style={{ opacity: 1 - i * 0.15 }} />
            ))}
          </div>
        ) : (
          <NewOrder
            subsidiary={subsidiary}
            products={products}
            onOrderPlaced={handlePlaceOrder}
          />
        )
      )}

      {/* Modals */}
      {canRecordPayment && payingOrder && (
        <RecordPaymentModal
          isOpen={!!payingOrder}
          onClose={() => setPayingOrder(null)}
          order={payingOrder}
          onRecordPayment={(orderId, amount, paymentMethod, bankAccountId, transactionReference, cashRegisterId) =>
            recordPaymentMutate({ orderId, amount, paymentMethod, bankAccountId, transactionReference, cashRegisterId })
          }
        />
      )}
      {updatingStatusOrder && (
        <OrderStatusUpdateModal
          isOpen={!!updatingStatusOrder}
          onClose={() => setUpdatingStatusOrder(null)}
          order={updatingStatusOrder}
          isSaving={isUpdatingOrderStatus}
          onUpdateStatus={(orderId, newStatus, delivery, cancellationReason) =>
            updateOrderStatusMutate({ orderId, status: newStatus, delivery, cancellationReason })
          }
        />
      )}
      {invoiceOrder && (
        <InvoiceModal
          isOpen={!!invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
          order={invoiceOrder}
          subsidiary={subsidiary}
          client={contacts.find(c => c.id === invoiceOrder.customerId) ?? null}
        />
      )}
      {blOrder && (
        <BonDeLivraison
          order={blOrder.order}
          initialDeliveryId={blOrder.deliveryId}
          subsidiary={subsidiary}
          onClose={() => setBlOrder(null)}
        />
      )}
      {bonDeCommandeOrder && (
        <BonDeCommande
          order={bonDeCommandeOrder}
          subsidiary={subsidiary}
          onClose={() => setBonDeCommandeOrder(null)}
        />
      )}
      {detailsOrder && (
        <OrderDetailsPanel
          order={detailsOrder}
          onClose={() => { setDetailsOrder(null); notificationSelection.close(); }}
        />
      )}
    </div>
  );
};

export default Sales;
