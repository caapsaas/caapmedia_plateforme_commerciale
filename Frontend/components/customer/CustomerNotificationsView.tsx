import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import {
  getContactNotifications,
  markAllContactNotificationsAsRead,
  markContactNotificationAsRead,
} from '../../services/apiCrm/apicontacts';
import { AppNotification } from '../../types';
import { getNotificationDisplay } from '../../utils/notificationDisplay';
import { useI18n } from '../../i18n';
import Pagination from '../common/Pagination';
import EmptyState from '../ui/EmptyState';

interface CustomerNotificationsViewProps {
  onNavigateTab?: (tab: 'orders' | 'proformas') => void;
}

const CustomerNotificationsView: React.FC<CustomerNotificationsViewProps> = ({ onNavigateTab }) => {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['contact-notifications', page],
    queryFn: () => getContactNotifications({ page, limit: 10 }),
  });

  const notifications = data?.data ?? [];
  const meta = data?.meta;

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['contact-notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['contact-notifications-unread'] }),
    ]);

  const handleClick = async (notification: AppNotification) => {
    if (!notification.read) {
      await markContactNotificationAsRead(notification.id);
      await invalidate();
    }
    const event = String(notification.data?.event ?? '');
    if (event.startsWith('proforma.')) {
      onNavigateTab?.('proformas');
    } else if (notification.orderId || event.startsWith('order.') || event.startsWith('invoice.') || event.startsWith('credit_note.')) {
      onNavigateTab?.('orders');
    }
  };

  const handleMarkAll = async () => {
    await markAllContactNotificationsAsRead();
    await invalidate();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('notifications.title')}</h2>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={handleMarkAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CheckCheck className="h-4 w-4" />
            <span>{t('notifications.markAllAsRead')}</span>
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 bg-slate-100 rounded-lg" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState icon="inbox" title={t('notifications.noNotifications')} />
      ) : (
        <div className="divide-y divide-slate-100">
          {notifications.map((notification) => {
            const { icon: TypeIcon, colorClass } = getNotificationDisplay(notification.type);
            return (
              <button
                key={notification.id}
                type="button"
                onClick={() => handleClick(notification)}
                className={`w-full text-left flex items-start gap-3 py-3.5 px-2 hover:bg-slate-50 rounded-lg transition-colors ${
                  notification.read ? 'opacity-60' : ''
                }`}
              >
                <span className={`shrink-0 h-9 w-9 rounded-full flex items-center justify-center ${colorClass}`}>
                  <TypeIcon className="h-4 w-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{notification.title}</p>
                  <p className="text-sm text-slate-600 mt-0.5">{notification.message}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {new Date(notification.createdAt).toLocaleString()}
                  </p>
                </div>
                {!notification.read && (
                  <span className="mt-2 h-2.5 w-2.5 rounded-full bg-[#c6e911] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {meta && meta.total > 0 && <Pagination meta={meta} onPageChange={setPage} />}
    </div>
  );
};

export default CustomerNotificationsView;
