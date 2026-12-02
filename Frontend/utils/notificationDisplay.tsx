import React from 'react';
import {
  ShoppingCart,
  Package,
  CreditCard,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Landmark,
  KeyRound,
  Bell,
  Clock,
  FileCheck2,
  FileText,
  FileMinus,
  Inbox,
  CalendarClock,
  ClipboardCheck,
  ShieldAlert,
  Users,
  MessageSquare,
  Info,
  LucideIcon,
} from 'lucide-react';
import { NotificationType } from '../types';

/**
 * Icône + couleur par type de notification (lucide-react, demandé
 * explicitement par l'utilisateur pour tout ce qui touche aux
 * notifications) — même principe que gmo, un type non couvert retombe sur
 * la cloche générique plutôt que de planter.
 */
const NOTIFICATION_DISPLAY: Record<NotificationType, { icon: LucideIcon; colorClass: string }> = {
  [NotificationType.NEW_ORDER]: { icon: ShoppingCart, colorClass: 'text-orange-600 bg-orange-100' },
  [NotificationType.ORDER_STATUS]: { icon: Package, colorClass: 'text-blue-600 bg-blue-100' },
  [NotificationType.PAYMENT_RECEIVED]: { icon: CreditCard, colorClass: 'text-emerald-600 bg-emerald-100' },
  [NotificationType.LOW_STOCK]: { icon: AlertTriangle, colorClass: 'text-amber-600 bg-amber-100' },
  [NotificationType.SYSTEM_ALERT]: { icon: AlertCircle, colorClass: 'text-red-600 bg-red-100' },
  [NotificationType.EXTERNAL_TRANSACTION_VALIDATED]: { icon: CheckCircle2, colorClass: 'text-emerald-600 bg-emerald-100' },
  [NotificationType.EXTERNAL_TRANSACTION_CREATED]: { icon: Landmark, colorClass: 'text-indigo-600 bg-indigo-100' },
  [NotificationType.EXTERNAL_TRANSACTION_CANCELLED]: { icon: XCircle, colorClass: 'text-red-600 bg-red-100' },
  [NotificationType.ACCOUNTING_ACCESS_REQUESTED]: { icon: KeyRound, colorClass: 'text-purple-600 bg-purple-100' },
  [NotificationType.ACCOUNTING_ACCESS_APPROVED]: { icon: CheckCircle2, colorClass: 'text-emerald-600 bg-emerald-100' },
  [NotificationType.ACCOUNTING_ACCESS_REJECTED]: { icon: XCircle, colorClass: 'text-red-600 bg-red-100' },
  [NotificationType.PROFORMA_EXPIRING]: { icon: Clock, colorClass: 'text-amber-700 bg-amber-100' },
  [NotificationType.ORDER_DELAYED]: { icon: AlertTriangle, colorClass: 'text-rose-600 bg-rose-100' },
  [NotificationType.BAT_TO_VALIDATE]: { icon: FileCheck2, colorClass: 'text-indigo-600 bg-indigo-100' },
  [NotificationType.BAT_VALIDATED]: { icon: CheckCircle2, colorClass: 'text-emerald-600 bg-emerald-100' },
  [NotificationType.BAT_REJECTED]: { icon: XCircle, colorClass: 'text-red-600 bg-red-100' },
  [NotificationType.INVOICE_ISSUED]: { icon: FileText, colorClass: 'text-blue-700 bg-blue-100' },
  [NotificationType.CREDIT_NOTE_ISSUED]: { icon: FileMinus, colorClass: 'text-purple-700 bg-purple-100' },
  [NotificationType.QUOTE_REQUEST_RECEIVED]: { icon: Inbox, colorClass: 'text-cyan-700 bg-cyan-100' },
  [NotificationType.MEETING_INVITATION]: { icon: CalendarClock, colorClass: 'text-indigo-700 bg-indigo-100' },
  [NotificationType.TASK_ASSIGNED]: { icon: ClipboardCheck, colorClass: 'text-blue-700 bg-blue-100' },
  [NotificationType.SAV_TICKET_CREATED]: { icon: ShieldAlert, colorClass: 'text-rose-700 bg-rose-100' },
  [NotificationType.RACI_ACTION_REQUIRED]: { icon: Users, colorClass: 'text-amber-700 bg-amber-100' },
  [NotificationType.RACI_CONSULTATION_REQUESTED]: { icon: MessageSquare, colorClass: 'text-indigo-700 bg-indigo-100' },
  [NotificationType.RACI_INFO_UPDATE]: { icon: Info, colorClass: 'text-slate-700 bg-slate-100' },
  [NotificationType.RACI_OVERDUE_ESCALATION]: { icon: AlertTriangle, colorClass: 'text-red-700 bg-red-100' },
};

const DEFAULT_DISPLAY = { icon: Bell, colorClass: 'text-slate-500 bg-slate-100' };

export const getNotificationDisplay = (type: NotificationType): { icon: LucideIcon; colorClass: string } =>
  NOTIFICATION_DISPLAY[type] ?? DEFAULT_DISPLAY;

export const NotificationTypeIcon: React.FC<{ type: NotificationType; className?: string }> = ({ type, className }) => {
  const { icon: Icon } = getNotificationDisplay(type);
  return <Icon className={className} />;
};
