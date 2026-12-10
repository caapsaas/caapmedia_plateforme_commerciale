import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarX2,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  Download,
  Eye,
  FileCheck2,
  Hourglass,
  MessageSquareWarning,
  MoreVertical,
  Package,
  PackageCheck,
  Play,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useOrderNotificationSelection } from '../../hooks/useOrderNotificationSelection';
import { useClientPagination } from '../../hooks/useClientPagination';
import { useI18n } from '../../i18n';
import BonDeCommande from '../../Pages/BonDeCommande';
import BonDeLivraison from '../../Pages/BonDeLivraison';
import NewOrder, { NewOrderDraft } from '../../Pages/NewOrder';
import { getContacts } from '../../services/apiCrm/apicontacts';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import { getAllUsers } from '../../services/apiCommon/apiUserAuth';
import {
  createOrderBySalesRepJson,
  FindAllOrdersDto,
  getOrders,
  updateOrderStatus,
  validateOrderForProduction,
} from '../../services/apiE-commerce/apiOrders';
import { getServicesCatalog } from '../../services/apiE-commerce/apiProducts';
import { BACKEND_ORIGIN } from '../../services/apiConfig';
import {
  Contact,
  CustomerPaymentMethod,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductionStatus,
  Subsidiary,
  UserRole,
} from '../../types';
import { getPresetPeriodDates } from '../../utils/datePeriods';
import { isSuperAdmin as hasSuperAdminRole } from '../../utils/isSuperAdmin';
import { getNetToPay } from '../../utils/netToPay';
import { allowedOrderTransitions } from '../../utils/orderWorkflow';
import { hasPermission } from '../../utils/rbac';
import Pagination from '../common/Pagination';
import OrderDetailsPanel from '../production/OrderDetailsPanel';
import SavView from '../production/SavView';
import EmptyState from '../ui/EmptyState';
import ErpSelect from '../ui/ErpSelect';
import { TabBar } from '../ui';
import CreditNotesList from './CreditNotesList';
import InvoicesList from './InvoicesList';
import {
  isOrderDeliveryNoteUnlocked,
  isOrderPurchaseOrderUnlocked,
  OrderCancellationDialog,
  OrderDeliveryDialog,
} from './OrderWorkflowAndDocumentsSection';

type SalesTab = 'history' | 'new' | 'invoices' | 'creditNotes' | 'sav';

type QuickKpiFilter =
  | 'all'
  | 'pending_payment'
  | 'in_production'
  | 'ready_delivery'
  | 'delivered'
  | 'cancelled'
  | 'with_credit'
  | 'pending_review';

type SalesRepOrderPayload = {
  customerId?: string;
  occasionalCustomer?: NewOrderDraft['occasionalCustomer'];
  customerName: string;
  paymentDueDate: string;
  paymentMethod: CustomerPaymentMethod;
  source: 'MANUAL' | 'WEB_ORDER' | 'QUOTE_REQUEST';
  items: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
    options: Array<{ optionType: string; optionValue: string }>;
  }>;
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

const initialFilterState: FindAllOrdersDto = { period: 'all_time' };
// Hauteur à réserver sous le bouton avant d'ouvrir le menu vers le haut.
const ACTION_MENU_MIN_SPACE = 320;
const ACTION_MENU_GAP = 6;

const getOrderItemsList = (order: Order): OrderItem[] =>
  ((order as { orderItems?: OrderItem[] }).orderItems?.length
    ? (order as { orderItems?: OrderItem[] }).orderItems!
    : order.items) ?? [];

const exportOrdersCsv = (orders: Order[], t: (key: string) => string) => {
  const headers = [
    t('ordersFlow.csv.id'),
    t('ordersFlow.csv.date'),
    t('ordersFlow.csv.customer'),
    t('ordersFlow.csv.items'),
    t('ordersFlow.csv.quantity'),
    t('ordersFlow.csv.total'),
    t('ordersFlow.csv.paid'),
    t('ordersFlow.csv.paymentStatus'),
    t('ordersFlow.csv.orderStatus'),
  ];
  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const rows = orders.map((order) => {
    const items = getOrderItemsList(order);
    const qty = items.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
    const names = items
      .map((i) => (i as { productName?: string }).productName ?? i.product?.name ?? 'Article')
      .join(' | ');
    const rawDate = order.orderDate ?? order.date;
    const dateStr = rawDate ? new Date(rawDate).toLocaleDateString('fr-FR') : '';
    return [
      order.id,
      dateStr,
      order.customerName,
      names,
      qty,
      Number(order.totalAmount ?? 0),
      Number(order.amountPaid ?? 0),
      t(`order.paymentStatus_${order.paymentStatus}`),
      t(`order.status_${order.status}`),
    ]
      .map(escapeCsv)
      .join(';');
  });

  const content = '\uFEFF' + [headers.map(escapeCsv).join(';'), ...rows].join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `commandes_caapmedia_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const Sales: React.FC = () => {
  const { user, subsidiary } = useAuth();
  const { t, formatCurrency, language } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<SalesTab>('history');
  const [quickKpi, setQuickKpi] = useState<QuickKpiFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [openMenuOrderId, setOpenMenuOrderId] = useState<string | null>(null);
  // Le menu est positionné sur la fenêtre : le tableau défilant ne le coupe plus.
  const [menuPosition, setMenuPosition] = useState<{ top?: number; bottom?: number; right: number }>({ right: 0 });

  const [filters, setFilters] = useState<FindAllOrdersDto>(initialFilterState);
  const lastOrderDataRef = useRef<SalesRepOrderPayload | null>(null);
  const moreFiltersRef = useRef<HTMLDivElement>(null);

  const effectiveRole = user?.activeRole ?? user?.userRole;
  const hasGlobalScope = hasSuperAdminRole(user);

  const canCreateOrder = !hasGlobalScope && hasPermission(effectiveRole, 'orders.create');
  const canViewReports = hasPermission(effectiveRole, 'orders.view_analytics');
  const canViewInvoices = hasPermission(effectiveRole, 'invoices.view');
  const canViewCreditNotes = hasPermission(effectiveRole, 'credit_notes.view');
  const canViewSav = hasPermission(effectiveRole, 'sav.view');
  const canViewReceipts = hasPermission(effectiveRole, 'receipts.view');
  const canFilterByCommercial =
    effectiveRole === UserRole.SUPER_ADMIN ||
    effectiveRole === UserRole.ADMIN ||
    effectiveRole === UserRole.FINANCIAL_DIRECTOR;

  // Modales & panneaux contextuels résultants du workflow
  const [deliveryDialogOrder, setDeliveryDialogOrder] = useState<Order | null>(null);
  const [cancelDialogOrder, setCancelDialogOrder] = useState<Order | null>(null);
  const [blOrder, setBlOrder] = useState<{ order: Order; deliveryId?: string } | null>(null);
  const [bonDeCommandeOrder, setBonDeCommandeOrder] = useState<Order | null>(null);

  const notificationSelection = useOrderNotificationSelection('/dashboard/sales');
  const [detailsOrderId, setDetailsOrderId] = useState<string | null>(null);
  const [fallbackDetailsOrder, setFallbackDetailsOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (notificationSelection.order) {
      setDetailsOrderId(notificationSelection.order.id);
      setFallbackDetailsOrder(notificationSelection.order);
    }
  }, [notificationSelection.order]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (moreFiltersRef.current && !moreFiltersRef.current.contains(target)) {
        setMoreFiltersOpen(false);
      }
      setOpenMenuOrderId(null);
    };
    const closeMenu = () => setOpenMenuOrderId(null);
    document.addEventListener('click', handleOutsideClick);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, []);

  // Paramètres API nettoyés
  const apiQueryFilters = useMemo<FindAllOrdersDto>(() => {
    const cleaned: FindAllOrdersDto = {};
    if (filters.subsidiaryId) cleaned.subsidiaryId = filters.subsidiaryId;
    if (filters.salesRepId) cleaned.salesRepId = filters.salesRepId;
    if (filters.customerId) cleaned.customerId = filters.customerId;
    if (filters.productId) cleaned.productId = filters.productId;
    if (filters.orderStatus) cleaned.orderStatus = filters.orderStatus;
    if (filters.paymentStatus) cleaned.paymentStatus = filters.paymentStatus;
    if (filters.period) cleaned.period = filters.period;
    if (filters.startDate) cleaned.startDate = filters.startDate;
    if (filters.endDate) cleaned.endDate = filters.endDate;
    return cleaned;
  }, [filters]);

  const { data: contacts = [] } = useQuery<Contact[]>({
    queryKey: ['contacts', subsidiary?.id],
    queryFn: getContacts,
    enabled: !!subsidiary,
  });

  const { data: products = [], isLoading: isLoadingProducts } = useQuery<Product[]>({
    queryKey: ['services-catalog'],
    queryFn: () => getServicesCatalog(),
    enabled: !!subsidiary && canCreateOrder,
  });

  const { data: subsidiariesList = [] } = useQuery({
    queryKey: ['subsidiaries'],
    queryFn: getSubsidiaries,
    enabled: hasGlobalScope,
    staleTime: 5 * 60 * 1000,
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ['users'],
    queryFn: getAllUsers,
    enabled: canFilterByCommercial,
    staleTime: 5 * 60 * 1000,
  });

  const { data: rawOrders = [], isLoading: isLoadingOrders } = useQuery<Order[]>({
    queryKey: ['orders', subsidiary?.id, apiQueryFilters],
    queryFn: () => getOrders(apiQueryFilters),
    enabled: !!subsidiary,
  });

  const commercialOptions = useMemo(() => {
    return (allUsers as Array<{
      id: string;
      userName?: string;
      email: string;
      userRole: UserRole;
      additionalRoles?: UserRole[];
      subsidiaryId?: string;
    }>)
      .filter((u) => {
        const isCommercial =
          u.userRole === UserRole.COMMERCIAL ||
          (u.additionalRoles ?? []).includes(UserRole.COMMERCIAL);
        if (!isCommercial) return false;
        if (hasGlobalScope && filters.subsidiaryId) return u.subsidiaryId === filters.subsidiaryId;
        if (!hasGlobalScope) return u.subsidiaryId === subsidiary?.id;
        return true;
      })
      .map((u) => ({ value: u.id, label: u.userName ?? u.email }));
  }, [allUsers, hasGlobalScope, filters.subsidiaryId, subsidiary?.id]);

  // Calcul des 8 KPIs type Ordexa sur le portefeuille chargé
  const kpiStats = useMemo(() => {
    const total = rawOrders.length;
    const share = (count: number) =>
      total === 0 ? '0%' : `${((count / total) * 100).toFixed(1)}%`;

    const pendingPayment = rawOrders.filter(
      (o) => o.status !== OrderStatus.CANCELLED && o.paymentStatus !== PaymentStatus.PAID,
    ).length;
    const inProduction = rawOrders.filter(
      (o) => o.status === OrderStatus.IN_PRODUCTION && !o.isPaused,
    ).length;
    const readyDelivery = rawOrders.filter(
      (o) =>
        o.status === OrderStatus.PENDING_DELIVERY ||
        (o.status === OrderStatus.IN_PRODUCTION &&
          o.productionStatus === ProductionStatus.READY_FOR_DELIVERY),
    ).length;
    const delivered = rawOrders.filter(
      (o) => o.status === OrderStatus.DELIVERED || o.status === OrderStatus.COMPLETED,
    ).length;
    const cancelled = rawOrders.filter((o) => o.status === OrderStatus.CANCELLED).length;
    const withCredit = rawOrders.filter(
      (o) => Number(o.creditedAmount ?? 0) > 0 || Number(o.globalDiscount ?? 0) > 0,
    ).length;
    const pendingReview = rawOrders.filter(
      (o) =>
        o.status === OrderStatus.NEW ||
        o.status === OrderStatus.PENDING_VALIDATION ||
        Boolean(o.isPaused) ||
        Boolean(o.revisionReason),
    ).length;

    return {
      total: { count: total, pct: '100%' },
      pendingPayment: { count: pendingPayment, pct: share(pendingPayment) },
      inProduction: { count: inProduction, pct: share(inProduction) },
      readyDelivery: { count: readyDelivery, pct: share(readyDelivery) },
      delivered: { count: delivered, pct: share(delivered) },
      cancelled: { count: cancelled, pct: share(cancelled) },
      withCredit: { count: withCredit, pct: share(withCredit) },
      pendingReview: { count: pendingReview, pct: share(pendingReview) },
    };
  }, [rawOrders]);

  // Filtrage client instantané (recherche texte + KPI rapide)
  const displayedOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rawOrders.filter((order) => {
      if (quickKpi === 'pending_payment') {
        if (order.status === OrderStatus.CANCELLED || order.paymentStatus === PaymentStatus.PAID) {
          return false;
        }
      } else if (quickKpi === 'in_production') {
        if (order.status !== OrderStatus.IN_PRODUCTION || order.isPaused) return false;
      } else if (quickKpi === 'ready_delivery') {
        const isReady =
          order.status === OrderStatus.PENDING_DELIVERY ||
          (order.status === OrderStatus.IN_PRODUCTION &&
            order.productionStatus === ProductionStatus.READY_FOR_DELIVERY);
        if (!isReady) return false;
      } else if (quickKpi === 'delivered') {
        if (order.status !== OrderStatus.DELIVERED && order.status !== OrderStatus.COMPLETED) {
          return false;
        }
      } else if (quickKpi === 'cancelled') {
        if (order.status !== OrderStatus.CANCELLED) return false;
      } else if (quickKpi === 'with_credit') {
        if (Number(order.creditedAmount ?? 0) <= 0 && Number(order.globalDiscount ?? 0) <= 0) {
          return false;
        }
      } else if (quickKpi === 'pending_review') {
        const needsReview =
          order.status === OrderStatus.NEW ||
          order.status === OrderStatus.PENDING_VALIDATION ||
          Boolean(order.isPaused) ||
          Boolean(order.revisionReason);
        if (!needsReview) return false;
      }

      if (!q) return true;
      const items = getOrderItemsList(order);
      const itemNames = items
        .map((i) => ((i as { productName?: string }).productName ?? i.product?.name ?? '').toLowerCase())
        .join(' ');
      return (
        order.id.toLowerCase().includes(q) ||
        (order.customerName ?? '').toLowerCase().includes(q) ||
        itemNames.includes(q)
      );
    });
  }, [rawOrders, quickKpi, searchTerm]);

  const { pageItems: pageOrders, meta: ordersMeta, setPage } = useClientPagination(displayedOrders);

  const detailsOrder = useMemo(() => {
    if (!detailsOrderId) return null;
    return rawOrders.find((o) => o.id === detailsOrderId) ?? fallbackDetailsOrder;
  }, [detailsOrderId, rawOrders, fallbackDetailsOrder]);

  const { mutate: updateOrderStatusMutate, isPending: isUpdatingOrderStatus } = useMutation({
    mutationFn: updateOrderStatus,
    onSuccess: (updatedOrder, payload) => {
      setDeliveryDialogOrder(null);
      setCancelDialogOrder(null);
      for (const key of [
        'orders',
        'customerOrders',
        'productionOrders',
        'pendingValidationOrders',
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      if (payload.delivery) {
        toast.success(t('bonDeLivraison.saved'));
        setBlOrder({ order: updatedOrder, deliveryId: payload.delivery.id });
        return;
      }
      if (payload.status === OrderStatus.CANCELLED) {
        toast.success(t('order.cancellationSaved'));
        return;
      }
      toast.success(t('ordersFlow.stepDone'), t('ordersFlow.stepDoneDetail'));
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['orders'] });
      }
      toast.error(
        t('ordersFlow.updateError'),
        axios.isAxiosError(error) && typeof error.response?.data?.message === 'string'
          ? error.response.data.message
          : t('order.workflowError'),
      );
    },
  });

  const { mutate: validateOrderMutate, isPending: isValidatingOrder } = useMutation({
    mutationFn: validateOrderForProduction,
    onSuccess: () => {
      for (const key of ['orders', 'productionOrders', 'pendingValidationOrders']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast.success(t('order.validationSuccess'));
    },
    onError: (error) => {
      toast.error(
        axios.isAxiosError(error) && typeof error.response?.data?.message === 'string'
          ? error.response.data.message
          : t('order.workflowError'),
      );
    },
  });

  const { mutateAsync: createOrderMutate } = useMutation({
    mutationFn: createOrderBySalesRepJson,
    onSuccess: (newOrder) => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success(t('ordersFlow.created'), t('ordersFlow.createdDetail'));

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
      setActiveTab('history');
      lastOrderDataRef.current = null;
    },
    onError: () => {
      lastOrderDataRef.current = null;
    },
  });

  if (!subsidiary || !user) {
    return <div className="p-6 text-sm text-slate-500">{t('common.loading')}</div>;
  }

  const handlePlaceOrder = async (newOrderData: NewOrderDraft) => {
    const itemsForJson = newOrderData.items.map((item: OrderItem) => {
      const optionsArray = item.options
        ? Object.entries(item.options).map(([optionType, optionValue]: [string, string]) => ({
            optionType,
            optionValue: String(optionValue),
          }))
        : [];

      return {
        productId: item.product!.id,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount,
        assemblyPrice: item.assemblyPrice,
        options: optionsArray,
        specValues: item.specValues,
        productionSteps: item.productionSteps,
        productionSummary: item.productionSummary,
        costLines: item.costLines,
        marginPercent: item.marginPercent,
      };
    });

    const orderData: SalesRepOrderPayload = {
      customerId: newOrderData.occasionalCustomer ? undefined : newOrderData.customerId,
      occasionalCustomer: newOrderData.occasionalCustomer,
      customerName: newOrderData.customerName,
      paymentDueDate: newOrderData.paymentDueDate,
      paymentMethod: newOrderData.paymentMethod,
      source: 'MANUAL',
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

    lastOrderDataRef.current = orderData;
    await createOrderMutate(orderData);
  };

  const handlePeriodPresetChange = (period: NonNullable<FindAllOrdersDto['period']>) => {
    if (period === 'all_time') {
      setFilters((prev) => {
        const { startDate: _s, endDate: _e, ...rest } = prev;
        return { ...rest, period: 'all_time' };
      });
    } else if (period !== 'custom') {
      const dates = getPresetPeriodDates(period);
      setFilters((prev) => ({
        ...prev,
        period,
        startDate: dates.startDate,
        endDate: dates.endDate,
      }));
    } else {
      setFilters((prev) => ({ ...prev, period: 'custom' }));
    }
    setPage(1);
  };

  const extraFilterCount = [
    filters.subsidiaryId,
    filters.salesRepId,
    filters.customerId,
    filters.productId,
    filters.paymentStatus,
    filters.period === 'custom' ? filters.startDate : undefined,
  ].filter(Boolean).length;

  const formatShortDate = (raw?: string | null) => {
    if (!raw) return '—';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const getStatusPill = (order: Order) => {
    switch (order.status) {
      case OrderStatus.COMPLETED:
      case OrderStatus.DELIVERED:
        return {
          pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
          dot: 'bg-emerald-500',
          label: t(`order.status_${order.status}`),
        };
      case OrderStatus.PENDING_DELIVERY:
        return {
          pill: 'bg-sky-50 text-sky-700 ring-sky-200/70',
          dot: 'bg-sky-500',
          label: t(`order.status_${order.status}`),
        };
      case OrderStatus.IN_PRODUCTION:
        return order.isPaused
          ? {
              pill: 'bg-rose-50 text-rose-700 ring-rose-200/70',
              dot: 'bg-rose-500',
              label: t('ordersFlow.paused'),
            }
          : {
              pill: 'bg-amber-50 text-amber-700 ring-amber-200/70',
              dot: 'bg-amber-500',
              label: t(`production.status_${order.productionStatus}`),
            };
      case OrderStatus.PENDING_VALIDATION:
      case OrderStatus.NEW:
        return {
          pill: 'bg-indigo-50 text-indigo-700 ring-indigo-200/70',
          dot: 'bg-indigo-500',
          label: t(`order.status_${order.status}`),
        };
      case OrderStatus.CANCELLED:
        return {
          pill: 'bg-slate-100 text-slate-600 ring-slate-200',
          dot: 'bg-rose-500',
          label: t(`order.status_${order.status}`),
        };
      default:
        return {
          pill: 'bg-slate-100 text-slate-700 ring-slate-200',
          dot: 'bg-slate-400',
          label: t(`order.status_${order.status}`),
        };
    }
  };

  const kpiCards: Array<{
    id: QuickKpiFilter;
    label: string;
    count: number;
    pct: string;
    icon: React.ReactNode;
    iconBg: string;
    badgeCls: string;
  }> = [
    {
      id: 'all',
      label: t('ordersWorkspace.kpi.total'),
      count: kpiStats.total.count,
      pct: kpiStats.total.pct,
      icon: <ShoppingBag className="h-4 w-4" />,
      iconBg: 'bg-violet-50 text-violet-600',
      badgeCls: 'bg-slate-100 text-slate-700',
    },
    {
      id: 'pending_payment',
      label: t('ordersWorkspace.kpi.pendingPayment'),
      count: kpiStats.pendingPayment.count,
      pct: kpiStats.pendingPayment.pct,
      icon: <Wallet className="h-4 w-4" />,
      iconBg: 'bg-cyan-50 text-cyan-600',
      badgeCls: 'bg-amber-50 text-amber-700',
    },
    {
      id: 'in_production',
      label: t('ordersWorkspace.kpi.inProduction'),
      count: kpiStats.inProduction.count,
      pct: kpiStats.inProduction.pct,
      icon: <Hourglass className="h-4 w-4" />,
      iconBg: 'bg-amber-50 text-amber-600',
      badgeCls: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'ready_delivery',
      label: t('ordersWorkspace.kpi.readyDelivery'),
      count: kpiStats.readyDelivery.count,
      pct: kpiStats.readyDelivery.pct,
      icon: <Truck className="h-4 w-4" />,
      iconBg: 'bg-pink-50 text-pink-600',
      badgeCls: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'delivered',
      label: t('ordersWorkspace.kpi.delivered'),
      count: kpiStats.delivered.count,
      pct: kpiStats.delivered.pct,
      icon: <ShieldCheck className="h-4 w-4" />,
      iconBg: 'bg-emerald-50 text-emerald-600',
      badgeCls: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'cancelled',
      label: t('ordersWorkspace.kpi.cancelled'),
      count: kpiStats.cancelled.count,
      pct: kpiStats.cancelled.pct,
      icon: <CalendarX2 className="h-4 w-4" />,
      iconBg: 'bg-sky-50 text-sky-600',
      badgeCls: 'bg-rose-50 text-rose-600',
    },
    {
      id: 'with_credit',
      label: t('ordersWorkspace.kpi.withCredit'),
      count: kpiStats.withCredit.count,
      pct: kpiStats.withCredit.pct,
      icon: <Coins className="h-4 w-4" />,
      iconBg: 'bg-lime-50 text-lime-700',
      badgeCls: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'pending_review',
      label: t('ordersWorkspace.kpi.pendingReview'),
      count: kpiStats.pendingReview.count,
      pct: kpiStats.pendingReview.pct,
      icon: <MessageSquareWarning className="h-4 w-4" />,
      iconBg: 'bg-rose-50 text-rose-600',
      badgeCls: kpiStats.pendingReview.count > 0 ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-600',
    },
  ];

  const visibleTabs = [
    { value: 'history' as const, label: t('sidebar.orders') },
    ...(canViewInvoices ? [{ value: 'invoices' as const, label: t('fiscalInvoice.tab') }] : []),
    ...(canViewCreditNotes ? [{ value: 'creditNotes' as const, label: t('creditNote.tab') }] : []),
    ...(canViewSav ? [{ value: 'sav' as const, label: t('sav.title') }] : []),
  ];

  const openOrderDrawer = (order: Order) => {
    setDetailsOrderId(order.id);
    setFallbackDetailsOrder(order);
  };

  return (
    <div className="space-y-6">
      {/* En-tête inspiré Ordexa : Titre + Actions droites + Navigation onglets */}
      <div className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {t('ordersWorkspace.title')}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{t('ordersWorkspace.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'new' ? (
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                {t('ordersWorkspace.backToOrders')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => exportOrdersCsv(displayedOrders, t)}
                  disabled={displayedOrders.length === 0}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <span>{t('ordersWorkspace.exportCsv')}</span>
                  <Download className="h-4 w-4 text-slate-500" />
                </button>

                {canViewReports && (
                  <button
                    type="button"
                    onClick={() => void navigate({ to: '/dashboard/sales-analytics' })}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
                  >
                    <span>{t('ordersWorkspace.viewReports')}</span>
                    <BarChart3 className="h-4 w-4 text-slate-500" />
                  </button>
                )}

                {canCreateOrder && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('new')}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-foreground)] shadow-xs transition-[filter] hover:brightness-95"
                  >
                    <span>{t('ordersWorkspace.newOrder')}</span>
                    <Plus className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {activeTab !== 'new' && visibleTabs.length > 1 && (
          <TabBar<SalesTab> active={activeTab} onChange={setActiveTab} tabs={visibleTabs} />
        )}
      </div>

      {/* Sous-vues documentaires & SAV */}
      {activeTab === 'invoices' && canViewInvoices && <InvoicesList />}
      {activeTab === 'creditNotes' && canViewCreditNotes && <CreditNotesList />}
      {activeTab === 'sav' && canViewSav && <SavView />}

      {/* Formulaire Nouvelle commande (réservé COMMERCIAL & ADMIN — Option A) */}
      {activeTab === 'new' && canCreateOrder && (
        isLoadingProducts ? (
          <div className="bg-white rounded-2xl p-6 space-y-3 border border-slate-200">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-14 bg-slate-100 rounded-xl animate-pulse"
                style={{ opacity: 1 - i * 0.15 }}
              />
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

      {/* Cockpit principal des commandes (Grille KPI 4x2 + Table unifiée Ordexa) */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {/* Grille 4x2 (8 cartes KPI cliquables) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kpiCards.map((card) => {
              const isSelected = quickKpi === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    setQuickKpi((curr) => (curr === card.id && card.id !== 'all' ? 'all' : card.id));
                    setPage(1);
                  }}
                  aria-pressed={isSelected}
                  className={`group rounded-2xl border p-5 text-left transition-all ${
                    isSelected
                      ? 'border-[#C6E911] bg-[#F4FCE3]/35 ring-2 ring-[#C6E911]/25 shadow-xs'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${card.iconBg}`}
                      >
                        {card.icon}
                      </span>
                      <span className="truncate text-sm font-medium text-slate-600">
                        {card.label}
                      </span>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-700" />
                  </div>

                  <div className="mt-5 flex items-end justify-between gap-2">
                    <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {isLoadingOrders ? '—' : card.count.toLocaleString('fr-FR')}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${card.badgeCls}`}
                    >
                      {card.pct}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Carte unifiée "Toutes les commandes" */}
          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            {/* Barre d'outils en ligne */}
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-bold text-slate-900">
                  {t('ordersWorkspace.allOrders')}
                </h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                  {displayedOrders.length}
                </span>
                {quickKpi !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setQuickKpi('all')}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--brand-border)] bg-[var(--brand-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-text)] hover:brightness-95"
                  >
                    <span>{kpiCards.find((c) => c.id === quickKpi)?.label}</span>
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Recherche rapide */}
                <div className="relative min-w-[230px] flex-1 sm:flex-initial">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(1);
                    }}
                    placeholder={t('ordersWorkspace.searchPlaceholder')}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                  />
                </div>

                {/* Période */}
                <ErpSelect<NonNullable<FindAllOrdersDto['period']>>
                  value={filters.period ?? 'all_time'}
                  onChange={handlePeriodPresetChange}
                  leadingIcon={<Calendar className="h-3.5 w-3.5 text-slate-400" />}
                  size="sm"
                  className="min-w-[165px]"
                  ariaLabel={t('ordersFlow.period')}
                  options={[
                    { value: 'all_time', label: t('ordersFlow.periods.all_time') },
                    { value: 'last_7_days', label: t('ordersFlow.periods.last_7_days') },
                    { value: 'last_30_days', label: t('ordersFlow.periods.last_30_days') },
                    { value: 'this_month', label: t('ordersFlow.periods.this_month') },
                    { value: 'last_month', label: t('ordersFlow.periods.last_month') },
                    { value: 'this_year', label: t('ordersFlow.periods.this_year') },
                    { value: 'custom', label: t('ordersFlow.periods.custom') },
                  ]}
                />

                {/* Statut commande */}
                <ErpSelect<OrderStatus | ''>
                  value={filters.orderStatus ?? ''}
                  onChange={(val) => {
                    setFilters((prev) => ({
                      ...prev,
                      orderStatus: val ? (val as OrderStatus) : undefined,
                    }));
                    setPage(1);
                  }}
                  size="sm"
                  className="min-w-[160px]"
                  ariaLabel={t('filter.orderStatus')}
                  options={[
                    { value: '', label: t('filter.allOrderStatuses') },
                    ...Object.values(OrderStatus).map((s) => ({
                      value: s,
                      label: t(`order.status_${s}`),
                    })),
                  ]}
                />

                {/* Plus de filtres (Popover) */}
                <div className="relative" ref={moreFiltersRef}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMoreFiltersOpen((v) => !v);
                    }}
                    className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition ${
                      extraFilterCount > 0 || moreFiltersOpen
                        ? 'border-[#D9F19C] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{t('ordersWorkspace.moreFilters')}</span>
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {extraFilterCount > 0 && (
                      <span className="rounded-full bg-[#c6e911] px-1.5 py-0.2 text-[10px] font-bold text-slate-900">
                        {extraFilterCount}
                      </span>
                    )}
                  </button>

                  {moreFiltersOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 z-30 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-3.5"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          {t('ordersFlow.advancedFilters')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setFilters(initialFilterState);
                            setQuickKpi('all');
                            setSearchTerm('');
                            setPage(1);
                          }}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          {t('ordersWorkspace.resetFilters')}
                        </button>
                      </div>

                      {hasGlobalScope && (subsidiariesList as Subsidiary[]).length > 0 && (
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600">
                            {t('analytics.allSubsidiaries')}
                          </label>
                          <ErpSelect<string>
                            value={filters.subsidiaryId ?? ''}
                            onChange={(val) => {
                              setFilters((prev) => ({
                                ...prev,
                                subsidiaryId: val || undefined,
                                salesRepId: undefined,
                              }));
                              setPage(1);
                            }}
                            size="sm"
                            className="w-full"
                            ariaLabel={t('analytics.allSubsidiaries')}
                            options={[
                              { value: '', label: t('analytics.allSubsidiaries') },
                              ...(subsidiariesList as Subsidiary[]).map((s) => ({
                                value: s.id,
                                label: s.subsidiaryName,
                              })),
                            ]}
                          />
                        </div>
                      )}

                      {canFilterByCommercial && commercialOptions.length > 0 && (
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600">
                            {t('crm.allCommercials')}
                          </label>
                          <ErpSelect<string>
                            value={filters.salesRepId ?? ''}
                            onChange={(val) => {
                              setFilters((prev) => ({ ...prev, salesRepId: val || undefined }));
                              setPage(1);
                            }}
                            size="sm"
                            className="w-full"
                            ariaLabel={t('crm.allCommercials')}
                            options={[
                              { value: '', label: t('crm.allCommercials') },
                              ...commercialOptions,
                            ]}
                          />
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600">
                          {t('filter.client')}
                        </label>
                        <ErpSelect<string>
                          value={filters.customerId ?? ''}
                          onChange={(val) => {
                            setFilters((prev) => ({ ...prev, customerId: val || undefined }));
                            setPage(1);
                          }}
                          size="sm"
                          className="w-full"
                          ariaLabel={t('filter.client')}
                          options={[
                            { value: '', label: t('filter.allClients') },
                            ...contacts.map((c) => ({
                              value: c.id,
                              label: `${c.contactName}${c.company ? ` (${c.company})` : ''}`,
                            })),
                          ]}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600">
                          {t('filter.paymentStatus')}
                        </label>
                        <ErpSelect<PaymentStatus | ''>
                          value={filters.paymentStatus ?? ''}
                          onChange={(val) => {
                            setFilters((prev) => ({
                              ...prev,
                              paymentStatus: val ? (val as PaymentStatus) : undefined,
                            }));
                            setPage(1);
                          }}
                          size="sm"
                          className="w-full"
                          ariaLabel={t('filter.paymentStatus')}
                          options={[
                            { value: '', label: t('filter.allPaymentStatuses') },
                            ...Object.values(PaymentStatus).map((s) => ({
                              value: s,
                              label: t(`order.paymentStatus_${s}`),
                            })),
                          ]}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <label className="text-xs font-medium text-slate-600">
                          {t('ordersFlow.from')}
                          <input
                            type="date"
                            value={filters.startDate ?? ''}
                            onChange={(e) => {
                              setFilters((prev) => ({
                                ...prev,
                                startDate: e.target.value || undefined,
                                period: 'custom',
                              }));
                              setPage(1);
                            }}
                            className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-600">
                          {t('ordersFlow.to')}
                          <input
                            type="date"
                            value={filters.endDate ?? ''}
                            onChange={(e) => {
                              setFilters((prev) => ({
                                ...prev,
                                endDate: e.target.value || undefined,
                                period: 'custom',
                              }));
                              setPage(1);
                            }}
                            className="mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Tableau épuré style Ordexa */}
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-[13px] text-slate-700">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">{t('ordersWorkspace.columns.productAndClient')}</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">
                      {t('ordersWorkspace.columns.orderId')}
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap">
                      {t('ordersWorkspace.columns.channel')}
                    </th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">
                      {t('ordersWorkspace.columns.qty')}
                    </th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">
                      {t('ordersWorkspace.columns.amount')}
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap">
                      {t('ordersWorkspace.columns.date')}
                    </th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">
                      {t('ordersWorkspace.columns.status')}
                    </th>
                    <th className="px-5 py-3.5 text-right whitespace-nowrap">
                      {t('ordersWorkspace.columns.action')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {isLoadingOrders ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="bg-white">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-full bg-slate-100 animate-pulse" />
                            <div className="space-y-1.5">
                              <div className="h-3.5 w-36 rounded bg-slate-100 animate-pulse" />
                              <div className="h-2.5 w-24 rounded bg-slate-100 animate-pulse" />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="h-3.5 w-24 rounded bg-slate-100 animate-pulse" />
                        </td>
                        <td className="px-4 py-4">
                          <div className="h-3.5 w-24 rounded bg-slate-100 animate-pulse" />
                        </td>
                        <td className="px-4 py-4">
                          <div className="mx-auto h-3.5 w-8 rounded bg-slate-100 animate-pulse" />
                        </td>
                        <td className="px-4 py-4">
                          <div className="ml-auto h-3.5 w-20 rounded bg-slate-100 animate-pulse" />
                        </td>
                        <td className="px-4 py-4">
                          <div className="h-3.5 w-20 rounded bg-slate-100 animate-pulse" />
                        </td>
                        <td className="px-4 py-4">
                          <div className="mx-auto h-6 w-24 rounded-full bg-slate-100 animate-pulse" />
                        </td>
                        <td className="px-5 py-4">
                          <div className="ml-auto h-8 w-8 rounded-full bg-slate-100 animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : pageOrders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10">
                        <EmptyState icon="order" title={t('filter.noResults')} />
                      </td>
                    </tr>
                  ) : (
                    pageOrders.map((order) => {
                      const items = getOrderItemsList(order);
                      const firstItem = items[0];
                      const primaryProductName =
                        (firstItem as { productName?: string } | undefined)?.productName ??
                        firstItem?.product?.name ??
                        t('ordersFlow.customerOrder');
                      const extraItemsCount = Math.max(0, items.length - 1);
                      const totalQty = items.reduce(
                        (sum, item) => sum + Number(item.quantity ?? 0),
                        0,
                      );
                      const thumbUrl = firstItem?.product?.productImages?.[0]?.imageUrl;
                      const resolvedThumb = thumbUrl
                        ? thumbUrl.startsWith('http')
                          ? thumbUrl
                          : `${BACKEND_ORIGIN}${thumbUrl}`
                        : null;

                      const sourceKey =
                        (order as { source?: string }).source ?? 'MANUAL';
                      const channelLabel =
                        firstItem?.product?.category ||
                        t(`ordersWorkspace.channels.${sourceKey}`, {
                          defaultValue: t('ordersFlow.manualEntry'),
                        });

                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      const isOverdue =
                        order.status !== OrderStatus.CANCELLED &&
                        order.paymentStatus !== PaymentStatus.PAID &&
                        Boolean(order.paymentDueDate) &&
                        new Date(order.paymentDueDate!) < today;

                      const statusBadge = getStatusPill(order);
                      const netToPay = getNetToPay(order);
                      const transitions = hasGlobalScope
                        ? []
                        : allowedOrderTransitions(order, effectiveRole);

                      const canValidateProd =
                        transitions.includes(OrderStatus.IN_PRODUCTION) &&
                        hasPermission(effectiveRole, 'orders.validate_production');
                      const canMarkReady =
                        transitions.includes(OrderStatus.PENDING_DELIVERY) &&
                        hasPermission(effectiveRole, 'orders.validate_production');
                      const canDeliver =
                        transitions.includes(OrderStatus.DELIVERED) &&
                        hasPermission(effectiveRole, 'orders.deliver');
                      const canClose =
                        transitions.includes(OrderStatus.COMPLETED) &&
                        hasPermission(effectiveRole, 'orders.close');
                      const canCancel =
                        transitions.includes(OrderStatus.CANCELLED) &&
                        order.status !== OrderStatus.COMPLETED &&
                        hasPermission(effectiveRole, 'orders.cancel');

                      const hasWorkflowOptions =
                        canValidateProd || canMarkReady || canDeliver || canClose || canCancel;
                      const bdcAvailable = isOrderPurchaseOrderUnlocked(order);
                      const blAvailable = isOrderDeliveryNoteUnlocked(order);
                      const receiptsAvailable =
                        canViewReceipts && Number(order.amountPaid ?? 0) > 0;

                      const isMenuOpen = openMenuOrderId === order.id;

                      return (
                        <tr
                          key={order.id}
                          onClick={() => openOrderDrawer(order)}
                          className="group cursor-pointer bg-white transition-colors hover:bg-slate-50/80"
                        >
                          {/* 1. Article principal + Client */}
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3 min-w-[210px]">
                              {resolvedThumb ? (
                                <img
                                  src={resolvedThumb}
                                  alt={primaryProductName}
                                  className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover bg-slate-100"
                                />
                              ) : (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-500">
                                  <Package className="h-4 w-4" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate max-w-[200px] font-semibold text-slate-900">
                                    {primaryProductName}
                                  </p>
                                  {extraItemsCount > 0 && (
                                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                      +{extraItemsCount}
                                    </span>
                                  )}
                                </div>
                                <p className="truncate max-w-[220px] text-xs text-slate-500">
                                  {order.customerName}
                                  {hasGlobalScope && order.subsidiary?.subsidiaryName
                                    ? ` · ${order.subsidiary.subsidiaryName}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          </td>

                          {/* 2. Réf. Commande */}
                          <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs font-semibold text-slate-700">
                            {order.id.length > 14
                              ? `ORD-${order.id.slice(-8).toUpperCase()}`
                              : order.id}
                          </td>

                          {/* 3. Catégorie / Canal */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                            {channelLabel}
                          </td>

                          {/* 4. Quantité totale */}
                          <td className="px-4 py-3.5 text-center font-medium text-slate-700 tabular-nums">
                            {totalQty}
                          </td>

                          {/* 5. Montant + Sous-état paiement (sans action d'encaissement ici) */}
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="font-semibold text-slate-900 tabular-nums">
                              {formatCurrency(order.totalAmount)}
                            </div>
                            {order.status !== OrderStatus.CANCELLED && (
                              <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px]">
                                {order.paymentStatus === PaymentStatus.PAID ? (
                                  <span className="font-medium text-emerald-600">Soldée</span>
                                ) : Number(order.amountPaid) > 0 &&
                                  Number(order.amountPaid) < netToPay ? (
                                  <span className="font-medium text-amber-600">
                                    Payé : {formatCurrency(order.amountPaid)}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">En attente caisse</span>
                                )}
                                {isOverdue && (
                                  <span title={t('sales.paymentOverdue')}>
                                    <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* 6. Date */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                            {formatShortDate(order.orderDate ?? order.date)}
                          </td>

                          {/* 7. Statut avec pastille colorée type Ordexa */}
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusBadge.pill}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${statusBadge.dot}`} />
                              {statusBadge.label}
                            </span>
                          </td>

                          {/* 8. Menu contextuel ⋮ (workflow + justificatifs débloqués) */}
                          <td
                            className="px-5 py-3.5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="relative inline-block text-left">
                              <button
                                type="button"
                                aria-label={t('common.actions')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const opensUp = window.innerHeight - rect.bottom < ACTION_MENU_MIN_SPACE;
                                  setMenuPosition({
                                    right: window.innerWidth - rect.right,
                                    ...(opensUp
                                      ? { bottom: window.innerHeight - rect.top + ACTION_MENU_GAP }
                                      : { top: rect.bottom + ACTION_MENU_GAP }),
                                  });
                                  setOpenMenuOrderId((curr) =>
                                    curr === order.id ? null : order.id,
                                  );
                                }}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800 active:scale-[0.96]"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>

                              {isMenuOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  style={menuPosition}
                                  className="fixed z-50 w-64 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl animate-popover-in"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuOrderId(null);
                                      openOrderDrawer(order);
                                    }}
                                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <Eye className="h-4 w-4 text-slate-400" />
                                    <span>{t('ordersWorkspace.actions.inspect')}</span>
                                  </button>

                                  {hasWorkflowOptions && (
                                    <div className="my-1 border-t border-slate-100 pt-1">
                                      <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        {t('ordersWorkspace.actions.workflowHeading')}
                                      </p>
                                      {canValidateProd && (
                                        <button
                                          type="button"
                                          disabled={isValidatingOrder}
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            validateOrderMutate(order.id);
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/70"
                                        >
                                          <Play className="h-4 w-4" />
                                          <span>{t('sales.validateForProduction')}</span>
                                        </button>
                                      )}
                                      {canMarkReady && (
                                        <button
                                          type="button"
                                          disabled={isUpdatingOrderStatus}
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            updateOrderStatusMutate({
                                              orderId: order.id,
                                              status: OrderStatus.PENDING_DELIVERY,
                                            });
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-sky-700 hover:bg-sky-50/70"
                                        >
                                          <PackageCheck className="h-4 w-4" />
                                          <span>
                                            {t('ordersWorkspace.actions.markReadyDelivery')}
                                          </span>
                                        </button>
                                      )}
                                      {canDeliver && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            setDeliveryDialogOrder(order);
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-teal-700 hover:bg-teal-50/70"
                                        >
                                          <Truck className="h-4 w-4" />
                                          <span>{t('order.confirmDelivery')}</span>
                                        </button>
                                      )}
                                      {canClose && (
                                        <button
                                          type="button"
                                          disabled={isUpdatingOrderStatus}
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            updateOrderStatusMutate({
                                              orderId: order.id,
                                              status: OrderStatus.COMPLETED,
                                            });
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/70"
                                        >
                                          <CheckCircle2 className="h-4 w-4" />
                                          <span>{t('order.closeOrder')}</span>
                                        </button>
                                      )}
                                      {canCancel && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            setCancelDialogOrder(order);
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50/70"
                                        >
                                          <XCircle className="h-4 w-4" />
                                          <span>{t('order.cancelOrder')}</span>
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {(bdcAvailable || blAvailable || receiptsAvailable) && (
                                    <div className="my-1 border-t border-slate-100 pt-1">
                                      <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        {t('ordersWorkspace.actions.documentsHeading')}
                                      </p>
                                      {bdcAvailable && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            setBonDeCommandeOrder(order);
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                                        >
                                          <ClipboardCheck className="h-4 w-4 text-indigo-500" />
                                          <span>{t('bonDeCommande.title')}</span>
                                        </button>
                                      )}
                                      {receiptsAvailable && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            openOrderDrawer(order);
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                                        >
                                          <Receipt className="h-4 w-4 text-emerald-600" />
                                          <span>{t('ordersWorkspace.actions.viewReceipts')}</span>
                                        </button>
                                      )}
                                      {blAvailable && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuOrderId(null);
                                            setBlOrder({ order });
                                          }}
                                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                                        >
                                          <FileCheck2 className="h-4 w-4 text-teal-600" />
                                          <span>{t('common.viewBL')}</span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {displayedOrders.length > 0 && (
              <div className="border-t border-slate-100 px-5 py-3">
                <Pagination meta={ordersMeta} onPageChange={setPage} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dialogues dédiés d'action workflow (sans liste déroulante générique de statuts) */}
      {deliveryDialogOrder && (
        <OrderDeliveryDialog
          isOpen
          order={deliveryDialogOrder}
          isSaving={isUpdatingOrderStatus}
          onClose={() => setDeliveryDialogOrder(null)}
          onConfirmDelivery={(delivery) =>
            updateOrderStatusMutate({
              orderId: deliveryDialogOrder.id,
              status: OrderStatus.DELIVERED,
              delivery,
            })
          }
        />
      )}

      {cancelDialogOrder && (
        <OrderCancellationDialog
          isOpen
          order={cancelDialogOrder}
          isSaving={isUpdatingOrderStatus}
          onClose={() => setCancelDialogOrder(null)}
          onConfirmCancel={(cancellationReason) =>
            updateOrderStatusMutate({
              orderId: cancelDialogOrder.id,
              status: OrderStatus.CANCELLED,
              cancellationReason,
            })
          }
        />
      )}

      {/* Justificatifs résultants */}
      {blOrder && (
        <BonDeLivraison
          order={blOrder.order}
          initialDeliveryId={blOrder.deliveryId}
          subsidiary={(blOrder.order.subsidiary as Subsidiary | undefined) ?? subsidiary}
          onClose={() => setBlOrder(null)}
        />
      )}

      {bonDeCommandeOrder && (
        <BonDeCommande
          order={bonDeCommandeOrder}
          subsidiary={(bonDeCommandeOrder.subsidiary as Subsidiary | undefined) ?? subsidiary}
          onClose={() => setBonDeCommandeOrder(null)}
        />
      )}

      {detailsOrder && (
        <OrderDetailsPanel
          order={detailsOrder}
          onClose={() => {
            setDetailsOrderId(null);
            setFallbackDetailsOrder(null);
            notificationSelection.close();
          }}
        />
      )}
    </div>
  );
};

export default Sales;
