import { AppNotification, UserRole } from '../types';

export function getOrderNotificationTarget(notification: Pick<AppNotification, 'orderId' | 'data' | 'targetRole'>, role?: UserRole) {
  const event = notification.data?.event;
  if (typeof event === 'string') {
    if (event.startsWith('proforma.')) {
      return { to: '/dashboard/proforma' as const };
    }
    if (event.startsWith('quote_request.')) {
      return { to: '/dashboard/crm' as const };
    }
    if (event.startsWith('stock.')) {
      return { to: '/dashboard/stock' as const };
    }
    if (event.startsWith('invoice.') || event.startsWith('credit_note.')) {
      const id = notification.orderId;
      return id && /^[a-zA-Z0-9_-]{1,160}$/.test(id)
        ? { to: '/dashboard/sales' as const, hash: id }
        : { to: '/dashboard/sales' as const };
    }
  }

  const id = notification.orderId;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(id)) return null;
  if (typeof event !== 'string' || !event.startsWith('order.')) return null;
  const recipientRole = notification.targetRole || role;
  const production = recipientRole === UserRole.PRODUCTION_DIRECTOR ||
    ((recipientRole === UserRole.ADMIN || recipientRole === UserRole.SUPER_ADMIN) && event !== 'order.payment');
  return { to: production ? '/dashboard/production' as const : '/dashboard/sales' as const, hash: id };
}
