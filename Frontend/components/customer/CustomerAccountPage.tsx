import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from '@tanstack/react-router';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Bell, LogOut } from 'lucide-react';
import { useI18n } from '../../i18n';
import ProfileView from './ProfileView';
import OrderHistoryView from './OrderHistoryView';
import CustomerProformasView from './CustomerProformasView';
import CustomerNotificationsView from './CustomerNotificationsView';
import SecurityView from './SecurityView';
import IconArrowLeft from '../icons/IconArrowLeft';
import ECommerceFooter from '../ecommerce/ECommerceFooter';
import TableSkeleton from '../ui/TableSkeleton';
import LogoutConfirmationModal from '../common/LogoutConfirmationModal';
import {
  ContactPortalOrder,
  getContactOrders,
  getContactUnreadNotificationsCount,
  logoutContact,
  updateContactProfile,
  UpdateContactProfilePayload,
} from '../../services/apiCrm/apicontacts';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

type AccountView = 'profile' | 'orders' | 'proformas' | 'notifications' | 'security';

const CustomerAccountPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const [activeView, setActiveView] = useState<AccountView>('orders');
  const [isLogoutOpen, setIsLogoutOpen] = useState(false);
  const { contact, contactToken, isContactResolved, updateContactState, logoutCustomer } = useAuth();

  useEffect(() => {
    if (isContactResolved && !contact && !contactToken) {
      navigate({ to: '/', replace: true });
    }
  }, [isContactResolved, contact, contactToken, navigate]);

  const { data: orders = [], isLoading: isLoadingOrders } = useQuery<ContactPortalOrder[]>({
    queryKey: ['contact-orders', contact?.id],
    queryFn: () => getContactOrders({ limit: 500 }),
    enabled: !!contact?.id,
  });

  const { data: unreadData } = useQuery({
    queryKey: ['contact-notifications-unread', contact?.id],
    queryFn: getContactUnreadNotificationsCount,
    enabled: !!contact?.id,
  });
  const unreadCount = unreadData?.count ?? 0;

  const profileMutation = useMutation({
    mutationFn: (payload: UpdateContactProfilePayload) => updateContactProfile(payload),
    onSuccess: (updated) => {
      updateContactState(updated);
      toast.success(t('customerAccount.profileUpdatedToast'));
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || t('common.error.default'));
    },
  });

  if (!isContactResolved || !contact) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-8">
        <div className="w-full max-w-2xl bg-white rounded-xl p-6 shadow">
          <table className="w-full">
            <tbody><TableSkeleton rows={4} columns={3} /></tbody>
          </table>
        </div>
      </div>
    );
  }

  const handleConfirmLogout = async () => {
    setIsLogoutOpen(false);
    await logoutContact().catch(() => {});
    logoutCustomer();
    navigate({ to: '/' });
  };

  const renderView = () => {
    switch (activeView) {
      case 'profile':
        return (
          <ProfileView
            customer={contact}
            isSaving={profileMutation.isPending}
            onUpdateClient={async (data) => { await profileMutation.mutateAsync(data); }}
          />
        );
      case 'orders':
        if (isLoadingOrders) {
          return (
            <table className="w-full text-sm text-left">
              <tbody><TableSkeleton rows={5} columns={4} /></tbody>
            </table>
          );
        }
        return <OrderHistoryView orders={orders} />;
      case 'proformas':
        return <CustomerProformasView />;
      case 'notifications':
        return <CustomerNotificationsView onNavigateTab={(tab) => setActiveView(tab)} />;
      case 'security':
        return <SecurityView />;
      default:
        return (
          <ProfileView
            customer={contact}
            isSaving={profileMutation.isPending}
            onUpdateClient={async (data) => { await profileMutation.mutateAsync(data); }}
          />
        );
    }
  };

  const NavItem: React.FC<{ view: AccountView; labelKey: string; badge?: number }> = ({ view, labelKey, badge }) => (
    <button
      type="button"
      onClick={() => setActiveView(view)}
      className={`text-left w-full p-3 rounded-md transition-colors flex items-center justify-between ${
        activeView === view ? 'bg-[#c6e911] text-slate-900 font-semibold' : 'hover:bg-slate-100 text-slate-700'
      }`}
    >
      <span>{t(labelKey)}</span>
      {typeof badge === 'number' && badge > 0 && (
        <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-red-500 text-white">
          {badge}
        </span>
      )}
    </button>
  );

  return (
    <div className="bg-slate-100 min-h-screen flex flex-col">
      <header className="bg-white shadow-sm">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-800">{t('customerAccount.myAccount')}</h1>
            <span className="hidden sm:inline text-sm text-slate-500">· {contact.contactName}</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveView('notifications')}
              className="relative p-2 rounded-full hover:bg-slate-100 text-slate-700"
              aria-label={t('notifications.title')}
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[1rem] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            <Link to="/" className="flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#c6e911] transition-colors">
              <IconArrowLeft className="h-5 w-5 text-slate-700" />
              <span>{t('customerAccount.backToShop')}</span>
            </Link>
            <button
              type="button"
              onClick={() => setIsLogoutOpen(true)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:text-red-700"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t('common.logout')}</span>
            </button>
          </div>
        </div>
      </header>
      <main className="container mx-auto px-4 py-8 flex-grow">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-1">
            <div className="bg-white p-4 rounded-lg shadow-md">
              <nav className="space-y-2">
                <NavItem view="orders" labelKey="customerAccount.myOrders" />
                <NavItem view="proformas" labelKey="customerAccount.myProformas" />
                <NavItem view="notifications" labelKey="notifications.title" badge={unreadCount} />
                <NavItem view="profile" labelKey="customerAccount.profile" />
                <NavItem view="security" labelKey="customerAccount.security" />
              </nav>
            </div>
          </div>
          <div className="md:col-span-3">
            <div className="bg-white p-6 rounded-lg shadow-md">
              {renderView()}
            </div>
          </div>
        </div>
      </main>
      <ECommerceFooter onNavigateToRealisations={() => navigate({ to: '/realisations' })} onBackToShop={() => navigate({ to: '/' })} />

      <LogoutConfirmationModal
        isOpen={isLogoutOpen}
        onClose={() => setIsLogoutOpen(false)}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
};

export default CustomerAccountPage;
