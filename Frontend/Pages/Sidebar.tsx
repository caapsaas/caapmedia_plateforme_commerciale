import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useRouter, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { UserRole } from '../types';
import { getPendingAccessCount } from '../services/apiAccounting/apiAccountingAccess';
import IconAnalytics from '../components/icons/IconAnalytics';
import IconSales from '../components/icons/IconSales';
import IconStock from '../components/icons/IconStock';
import IconCrm from '../components/icons/IconCrm';
import IconCashRegister from '../components/icons/IconCashRegister';
import IconFinance from '../components/icons/IconFinance';
import IconLogout from '../components/icons/IconLogout';
import IconSettings from '../components/icons/IconSettings';
import IconChevronDoubleLeft from '../components/icons/IconChevronDoubleLeft';
import IconBriefcase from '../components/icons/IconBriefcase';
import { useI18n } from '../i18n';
import IconClipboardList from '../components/icons/IconClipboardList';
import IconTruck from '../components/icons/IconTruck';
import IconFactory from '../components/icons/IconFactory';
import IconMaintenance from '../components/icons/IconMaintenance';
import { useAppContext } from '../context/AppContext';
import IconBuildingStorefront from '../components/icons/IconBuildingStorefront';
import IconAccounting from '../components/icons/IconAccounting';
import { useAuth } from '../context/AuthContext';
import IconGmoLogo from '../components/icons/IconGmoLogo';
import SidebarDropdown from '../components/common/SidebarDropdown';
import LogoutConfirmationModal from '../components/common/LogoutConfirmationModal';
import IconDocumentChartBar from '../components/icons/IconDocumentChartBar';
import IconDocumentText from '../components/icons/IconDocumentText';
import IconWallet from '../components/icons/IconWallet';
import IconTrendingUp from '../components/icons/IconTrendingUp';
import IconCurrency from '../components/icons/IconCurrency';
import IconClipboardCheck from '../components/icons/IconClipboardCheck';
import IconCash from '../components/icons/IconCash';
import {
  Bell,
  Calculator,
  CreditCard,
  FolderKanban,
  ReceiptText,
  Search,
  ShieldCheck,
  Vault,
  X,
} from 'lucide-react';
import { canAccessRoute } from '../utils/rbac';

// ─── Types ───────────────────────────────────────────────────────────────────

interface NavItem {
  to: string;
  label: React.ReactNode;
  icon: React.ReactNode;
  exact?: boolean;
}

interface NavGroup {
  groupLabel: string;
  groupIcon: React.ReactNode;
  items: NavItem[];
}

const getLabelText = (node: React.ReactNode): string => {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return node.toString();
  if (Array.isArray(node)) return node.map(getLabelText).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: React.ReactNode } }).props;
    if (props?.children) return getLabelText(props.children);
  }
  return '';
};

const NavLink: React.FC<{
  to: string;
  icon: React.ReactNode;
  label: React.ReactNode;
  isActive: boolean;
  isCollapsed: boolean;
  onClick?: () => void;
}> = ({ to, icon, label, isActive, isCollapsed, onClick }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);

  const handleMouseEnter = () => {
    if (isCollapsed && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      setTooltipPos({ top: rect.top + rect.height / 2, left: rect.right + 8 });
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <Link
        to={to}
        onClick={onClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={() => setTooltipPos(null)}
        className={`w-full flex items-center gap-2.5 py-2 rounded-[var(--radius-sm)] transition-colors duration-150 ${
          isCollapsed ? 'justify-center px-0' : 'px-3'
        } ${
          isActive
            ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold'
            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
        }`}
      >
        <span className={`shrink-0 transition-colors duration-150 [&>svg]:h-4 [&>svg]:w-4 ${isActive ? 'text-[#65A30D]' : 'text-slate-400'}`}>
          {icon}
        </span>
        {!isCollapsed && <span className="text-[12.5px] whitespace-nowrap truncate">{label}</span>}
      </Link>

      {isCollapsed && tooltipPos && createPortal(
        <div
          style={{ top: tooltipPos.top, left: tooltipPos.left, transform: 'translateY(-50%)' }}
          className="fixed z-[9999] px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg shadow-lg whitespace-nowrap pointer-events-none"
        >
          {getLabelText(label)}
          <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-slate-900" />
        </div>,
        document.body
      )}
    </div>
  );
};

// Le routeur TanStack normalise les URLs sans slash final par defaut
// (trailingSlash: 'never', jamais configure explicitement dans router.tsx) -
// currentPath vaut donc '/dashboard', jamais '/dashboard/', meme si item.to
// (utilise pour la navigation) garde le slash. Meme correctif que
// SidebarDropdown.tsx::isItemActive.
const isNavItemActive = (item: NavItem, currentPath: string): boolean =>
  item.to === '/dashboard/' ? currentPath === '/dashboard'
    : item.exact ? currentPath === item.to
    : currentPath === item.to || currentPath.startsWith(`${item.to}/`);

// ─── Sidebar ──────────────────────────────────────────────────────────────────

const Sidebar: React.FC = () => {
  const { t } = useI18n();
  const { state, dispatch } = useAppContext();
  const { user, subsidiary, logout: authLogout } = useAuth();
  const { isSidebarOpen, isSidebarCollapsed } = state;
  // activeRole vient desormais du backend (POST /auth/switch-role), pas d'un
  // apercu local - voir AuthContext.switchRole / Header.tsx.
  const activeRole = user?.activeRole ?? user?.userRole;
  const router = useRouter();
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const [menuSearch, setMenuSearch] = useState('');
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

  // Seul un ADMIN du siège (ou SUPER_ADMIN) peut approuver/refuser les demandes
  // d'accès JIT à la comptabilité — même règle que AccountingAccessService.isHeadquarterAdmin
  // côté backend. FINANCIAL_DIRECTOR n'a pas ce droit, même au siège.
  const isHeadquarterAdminUser = activeRole === UserRole.SUPER_ADMIN || (activeRole === UserRole.ADMIN && !!subsidiary?.isHeadquarter);

  const { data: pendingAccessCount = 0 } = useQuery({
    queryKey: ['accounting-access-pending-count'],
    queryFn: getPendingAccessCount,
    enabled: !!user && isHeadquarterAdminUser,
    refetchInterval: 60000,
  });

  if (!user || (!subsidiary && user.userRole !== UserRole.ADMIN && user.userRole !== UserRole.SUPER_ADMIN && activeRole !== UserRole.SUPER_ADMIN)) return null;

  const setIsSidebarOpen = (v: boolean) => dispatch({ type: 'SET_SIDEBAR_OPEN', payload: v });
  const setIsSidebarCollapsed = (v: boolean) => dispatch({ type: 'SET_SIDEBAR_COLLAPSED', payload: v });

  // Port fidele de Frontend_GMO/components/Sidebar.tsx::getNavItems: seuls les
  // roles avec BEAUCOUP d'items a categoriser (ADMIN, FINANCIAL_DIRECTOR,
  // COMMERCIAL) utilisent des dropdowns - les roles avec peu d'items
  // (CAISSIER, PURCHASING_MANAGER, SECRETARY, HR_MANAGER, PRODUCTION_DIRECTOR)
  // s'affichent en liste plate de NavLink, sans aucun regroupement/toggle,
  // meme si leurs items sont repartis sur plusieurs groupes logiques ici.
  const DROPDOWN_ROLES: (UserRole | undefined)[] = [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.COMMERCIAL, UserRole.FINANCIAL_DIRECTOR];
  const useDropdowns = DROPDOWN_ROLES.includes(activeRole);

  const getNavGroups = (): NavGroup[] => {
    switch (activeRole) {
      // Les deux rôles partagent les rubriques métier. Les liens propres au
      // super-admin sont ajoutés selon le rôle actif.
      case UserRole.SUPER_ADMIN:
      case UserRole.ADMIN:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('sidebar.analytics'), icon: <IconAnalytics className="h-5 w-5" /> },
              { to: '/dashboard/sales-analytics', label: t('sidebar.salesAnalytics'), icon: <IconCurrency className="h-5 w-5" /> },
              { to: '/dashboard/purchase-analytics', label: t('sidebar.purchaseAnalytics'), icon: <IconDocumentChartBar className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.commerceClients'),
            groupIcon: <IconCrm className="h-5 w-5" />,
            items: [
              { to: '/dashboard/crm', label: t('sidebar.crm'), icon: <IconCrm className="h-5 w-5" /> },
              ...(activeRole === UserRole.SUPER_ADMIN ? [{ to: '/dashboard/need-requests', label: t('needs.title'), icon: <IconClipboardList className="h-5 w-5" /> }] : []),
              { to: '/dashboard/proforma', label: t('sidebar.proforma'), icon: <IconDocumentText className="h-5 w-5" /> },
              { to: '/dashboard/quotes', label: t('sidebar.quotes'), icon: <IconDocumentText className="h-5 w-5" /> },
              { to: '/dashboard/sales', label: t('sidebar.orders'), icon: <IconSales className="h-5 w-5" /> },
              ...(activeRole === UserRole.SUPER_ADMIN ? [{ to: '/dashboard/cashier-receipts', label: t('cashierReceipts.adminTitle'), icon: <IconCurrency className="h-5 w-5" /> }] : []),
            ],
          },
          {
            groupLabel: t('navV3.operationsProduction'),
            groupIcon: <IconTruck className="h-5 w-5" />,
            items: [
              { to: '/dashboard/production', label: t('sidebar.production'), icon: <IconFactory className="h-5 w-5" /> },
              { to: '/dashboard/purchasing', label: t('sidebar.purchasing'), icon: <IconTruck className="h-5 w-5" /> },
              { to: '/dashboard/stock', label: t('sidebar.stockManagement'), icon: <IconStock className="h-5 w-5" /> },
              { to: '/dashboard/maintenance', label: t('sidebar.maintenance'), icon: <IconMaintenance className="h-5 w-5" /> },
              { to: '/dashboard/equipements', label: t('sidebar.equipements'), icon: <IconBuildingStorefront className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.financeAccounting'),
            groupIcon: <IconFinance className="h-5 w-5" />,
            items: [
              ...(activeRole === UserRole.SUPER_ADMIN ? [{
                to: '/dashboard/disbursement',
                label: t('sidebar.disbursement'),
                icon: <IconWallet className="h-5 w-5" />,
              }] : []),
              { to: '/dashboard/finance', label: t('sidebar.finance'), icon: <IconFinance className="h-5 w-5" /> },
              { to: '/dashboard/credit-history', label: t('sidebar.creditHistory'), icon: <IconCurrency className="h-5 w-5" /> },
              { to: '/dashboard/financial-history', label: t('sidebar.financialHistory'), icon: <IconTrendingUp className="h-5 w-5" /> },
              { to: '/dashboard/accountings', label: 'Comptabilité', icon: <IconAccounting className="h-5 w-5" /> },
              ...(isHeadquarterAdminUser ? [{
                to: '/dashboard/accounting-access-requests',
                label: (
                  <span className="flex items-center gap-2">
                    Demandes comptabilité
                    {pendingAccessCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none tabular-nums">
                        {pendingAccessCount}
                      </span>
                    )}
                  </span>
                ),
                icon: <IconClipboardCheck className="h-5 w-5" />,
              }] : []),
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <IconBriefcase className="h-5 w-5" />,
            items: [
              { to: '/dashboard/hr', label: t('sidebar.hrManagement'), icon: <IconBriefcase className="h-5 w-5" /> },
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
              { to: '/dashboard/secretariat', label: t('sidebar.secretariat'), icon: <IconClipboardList className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <IconSettings className="h-5 w-5" />,
            items: [
              { to: '/dashboard/configuration', label: t('sidebar.configuration'), icon: <IconSettings className="h-5 w-5" />, exact: true },
              ...(activeRole === UserRole.SUPER_ADMIN ? [{
                to: '/dashboard/governance/audit',
                label: t('navV3.auditSystem'),
                icon: <ShieldCheck className="h-5 w-5" />,
              }] : []),
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.COMMERCIAL:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('cockpit.title'), icon: <IconAnalytics className="h-5 w-5" /> },
              { to: '/dashboard/sales-analytics', label: t('sidebar.salesAnalytics'), icon: <IconCurrency className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.commerceClients'),
            groupIcon: <IconCrm className="h-5 w-5" />,
            items: [
              { to: '/dashboard/crm', label: t('sidebar.crm'), icon: <IconCrm className="h-5 w-5" /> },
              { to: '/dashboard/need-requests', label: t('needs.title'), icon: <IconClipboardList className="h-5 w-5" /> },
              { to: '/dashboard/proforma', label: t('sidebar.proforma'), icon: <IconDocumentText className="h-5 w-5" /> },
              { to: '/dashboard/quotes', label: t('sidebar.quotes'), icon: <IconDocumentText className="h-5 w-5" /> },
              { to: '/dashboard/sales', label: t('sidebar.orders'), icon: <IconSales className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <FolderKanban className="h-5 w-5" />,
            items: [
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.CAISSIER:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('cockpit.title'), icon: <IconAnalytics className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.commerceClients'),
            groupIcon: <Calculator className="h-5 w-5" />,
            items: [
              { to: '/dashboard/caisse', label: t('sidebar.cashRegister'), icon: <Calculator className="h-5 w-5" /> },
              { to: '/dashboard/cashier-receipts', label: t('cashierReceipts.title'), icon: <ReceiptText className="h-5 w-5" /> },
              { to: '/dashboard/sales', label: t('sidebar.orders'), icon: <IconSales className="h-5 w-5" /> },
              { to: '/dashboard/credit-history', label: t('sidebar.creditHistory'), icon: <CreditCard className="h-5 w-5" /> },
              { to: '/dashboard/finance', label: t('cashRemittance.title'), icon: <Vault className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <FolderKanban className="h-5 w-5" />,
            items: [
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.PURCHASING_MANAGER:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('cockpit.title'), icon: <IconAnalytics className="h-5 w-5" /> },
              { to: '/dashboard/purchase-analytics', label: t('sidebar.purchaseAnalytics'), icon: <IconDocumentChartBar className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.operationsProduction'),
            groupIcon: <IconTruck className="h-5 w-5" />,
            items: [
              { to: '/dashboard/purchasing', label: t('sidebar.purchasing'), icon: <IconTruck className="h-5 w-5" /> },
              { to: '/dashboard/stock', label: t('sidebar.stockManagement'), icon: <IconStock className="h-5 w-5" /> },
              { to: '/dashboard/need-requests', label: t('needs.title'), icon: <IconClipboardList className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <FolderKanban className="h-5 w-5" />,
            items: [
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.FINANCIAL_DIRECTOR:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('sidebar.analytics'), icon: <IconAnalytics className="h-5 w-5" /> },
              { to: '/dashboard/sales-analytics', label: t('sidebar.salesAnalytics'), icon: <IconCurrency className="h-5 w-5" /> },
              { to: '/dashboard/purchase-analytics', label: t('sidebar.purchaseAnalytics'), icon: <IconDocumentChartBar className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.commerceClients'),
            groupIcon: <IconCrm className="h-5 w-5" />,
            items: [
              { to: '/dashboard/crm', label: t('sidebar.crm'), icon: <IconCrm className="h-5 w-5" /> },
              { to: '/dashboard/need-requests', label: t('needs.title'), icon: <IconClipboardList className="h-5 w-5" /> },
              { to: '/dashboard/proforma', label: t('sidebar.proforma'), icon: <IconDocumentText className="h-5 w-5" /> },
              { to: '/dashboard/quotes', label: t('sidebar.quotes'), icon: <IconDocumentText className="h-5 w-5" /> },
              { to: '/dashboard/sales', label: t('sidebar.orders'), icon: <IconSales className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.operationsProduction'),
            groupIcon: <IconTruck className="h-5 w-5" />,
            items: [
              { to: '/dashboard/purchasing', label: t('sidebar.purchasing'), icon: <IconTruck className="h-5 w-5" /> },
              { to: '/dashboard/stock', label: t('sidebar.stockManagement'), icon: <IconStock className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.financeAccounting'),
            groupIcon: <IconFinance className="h-5 w-5" />,
            items: [
              { to: '/dashboard/finance', label: t('sidebar.finance'), icon: <IconFinance className="h-5 w-5" /> },
              { to: '/dashboard/credit-history', label: t('sidebar.creditHistory'), icon: <IconCurrency className="h-5 w-5" /> },
              { to: '/dashboard/financial-history', label: t('sidebar.financialHistory'), icon: <IconTrendingUp className="h-5 w-5" /> },
              { to: '/dashboard/accountings', label: 'Comptabilité', icon: <IconAccounting className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <FolderKanban className="h-5 w-5" />,
            items: [
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.SECRETARY:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('cockpit.title'), icon: <IconAnalytics className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <IconClipboardList className="h-5 w-5" />,
            items: [
              { to: '/dashboard/secretariat', label: t('sidebar.secretariat'), icon: <IconClipboardList className="h-5 w-5" /> },
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
              { to: '/dashboard/crm', label: t('sidebar.crm'), icon: <IconCrm className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.HR_MANAGER:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('cockpit.title'), icon: <IconAnalytics className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <IconBriefcase className="h-5 w-5" />,
            items: [
              { to: '/dashboard/hr', label: t('sidebar.hrManagement'), icon: <IconBriefcase className="h-5 w-5" /> },
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.PRE_HIRE_MANAGER:
        return [
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <IconBriefcase className="h-5 w-5" />,
            items: [
              { to: '/dashboard/hr/pre-hire-training', label: t('hr.tabs.preHireTraining'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      case UserRole.PRODUCTION_DIRECTOR:
        return [
          {
            groupLabel: t('navV3.cockpit'),
            groupIcon: <IconAnalytics className="h-5 w-5" />,
            items: [
              { to: '/dashboard/', label: t('cockpit.title'), icon: <IconAnalytics className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.operationsProduction'),
            groupIcon: <IconFactory className="h-5 w-5" />,
            items: [
              { to: '/dashboard/production', label: t('sidebar.production'), icon: <IconFactory className="h-5 w-5" /> },
              { to: '/dashboard/sales', label: t('sidebar.orders'), icon: <IconSales className="h-5 w-5" /> },
              { to: '/dashboard/maintenance', label: t('sidebar.maintenance'), icon: <IconMaintenance className="h-5 w-5" /> },
              { to: '/dashboard/equipements', label: t('sidebar.equipements'), icon: <IconBuildingStorefront className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.hrProjectsAdmin'),
            groupIcon: <FolderKanban className="h-5 w-5" />,
            items: [
              { to: '/dashboard/projects', label: t('navV3.projects'), icon: <FolderKanban className="h-5 w-5" /> },
            ],
          },
          {
            groupLabel: t('navV3.governanceSettings'),
            groupIcon: <Bell className="h-5 w-5" />,
            items: [
              { to: '/dashboard/notifications', label: t('sidebar.notifications'), icon: <Bell className="h-5 w-5" /> },
              { to: '/dashboard/my-hr', label: t('hrLot7.tabs.mySpace'), icon: <IconBriefcase className="h-5 w-5" /> },
            ],
          },
        ];

      default:
        return [];
    }
  };

  const navGroups = getNavGroups()
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessRoute(activeRole, item.to)),
    }))
    .filter((group) => group.items.length > 0);
  const subsidiaryName = subsidiary?.name || subsidiary?.subsidiaryName;

  const filteredNavGroups = React.useMemo(() => {
    const q = menuSearch.trim().toLocaleLowerCase();
    if (!q) return navGroups;
    return navGroups
      .map((group) => {
        const groupMatches = group.groupLabel.toLocaleLowerCase().includes(q);
        const matchingItems = group.items.filter((item) =>
          getLabelText(item.label).toLocaleLowerCase().includes(q),
        );
        if (groupMatches) return group;
        if (matchingItems.length > 0) return { ...group, items: matchingItems };
        return null;
      })
      .filter((g): g is NavGroup => g !== null);
  }, [navGroups, menuSearch]);

  const userInitials = (user.userName || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  const sidebarClasses = `
    no-print
    fixed md:relative inset-y-0 left-0 z-40
    flex flex-col
    bg-[var(--sidebar-bg)]
    text-[var(--sidebar-fg)]
    transition-[width,transform] duration-200 ease-[var(--ease-out-ui)]
    border-r border-[var(--sidebar-border)]
    ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
    ${isSidebarCollapsed ? 'w-[76px]' : 'w-[260px]'}
  `;

  return (
    <>
      {/* Overlay mobile */}
      {isSidebarOpen && (
        <div
          className="no-print fixed inset-0 modal-backdrop z-30 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <div className={sidebarClasses}>
        {/* ── En-tête Marque + Collapse (style VANTUS / Softcount) ── */}
        <div className={`flex items-center justify-between border-b border-[var(--sidebar-border)] ${isSidebarCollapsed ? 'px-3 py-3.5 justify-center' : 'px-4 py-3.5'}`}>
          <Link to="/dashboard" onClick={() => setIsSidebarOpen(false)} className="flex items-center gap-2.5 min-w-0">
            <img
              src="/CaapMedia.png"
              alt="CaapMedia Logo"
              className="rounded-lg object-cover shrink-0 h-9 w-9 transition-transform duration-150"
            />
            {!isSidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-slate-900 leading-tight truncate">CaapMedia</p>
                <p className="text-[10.5px] font-medium text-slate-400 truncate">
                  {subsidiaryName || (user.userRole === UserRole.ADMIN || user.userRole === UserRole.SUPER_ADMIN ? 'Administration' : 'ERP Suite')}
                </p>
              </div>
            )}
          </Link>

          {!isSidebarCollapsed && (
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(true)}
              className="hidden md:flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
              title={t('sidebar.collapse')}
              aria-label={t('sidebar.collapse')}
            >
              <IconChevronDoubleLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Bouton expansion rapide en mode replié */}
        {isSidebarCollapsed && (
          <div className="hidden md:flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(false)}
              className="h-7 w-7 flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              title={t('sidebar.expand')}
              aria-label={t('sidebar.expand')}
            >
              <IconChevronDoubleLeft className="h-3.5 w-3.5 rotate-180" />
            </button>
          </div>
        )}

        {/* ── Recherche rapide menu (style Softcount) ── */}
        {!isSidebarCollapsed && (
          <div className="px-3 pt-3 pb-1">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Rechercher un module..."
                aria-label="Rechercher un module"
                className="w-full h-8 pl-8 pr-7 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-slate-50/80 text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[#c6e911]/40 transition-colors"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch('')}
                  aria-label="Effacer"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* ── Navigation ── */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden py-2.5">
          <nav className={`space-y-1 ${isSidebarCollapsed ? 'px-2.5' : 'px-3'}`}>
            {filteredNavGroups.length === 0 ? (
              <div className="p-4 text-slate-400 text-xs text-center">
                {menuSearch ? 'Aucun module correspondant' : t('sidebar.noViewForRole')}
              </div>
            ) : !useDropdowns ? (
              filteredNavGroups.map((group) => (
                <div key={group.groupLabel} className="pt-2 first:pt-0">
                  {!isSidebarCollapsed && (
                    <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                      {group.groupLabel}
                    </p>
                  )}
                  <div className="space-y-0.5">
                    {group.items.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        icon={item.icon}
                        label={item.label}
                        isActive={isNavItemActive(item, currentPath)}
                        isCollapsed={isSidebarCollapsed}
                        onClick={() => setIsSidebarOpen(false)}
                      />
                    ))}
                  </div>
                </div>
              ))
            ) : (
              filteredNavGroups.map((group) => {
                if (group.items.length === 1) {
                  const item = group.items[0];
                  return (
                    <NavLink
                      key={group.groupLabel}
                      to={item.to}
                      icon={item.icon}
                      label={item.label}
                      isActive={isNavItemActive(item, currentPath)}
                      isCollapsed={isSidebarCollapsed}
                      onClick={() => setIsSidebarOpen(false)}
                    />
                  );
                }
                return (
                  <SidebarDropdown
                    key={group.groupLabel}
                    title={group.groupLabel}
                    icon={group.groupIcon}
                    items={group.items}
                    isCollapsed={isSidebarCollapsed}
                    currentPath={currentPath}
                    onItemClick={() => setIsSidebarOpen(false)}
                  />
                );
              })
            )}
          </nav>
        </div>

        {/* ── Carte Utilisateur épinglée en bas (style VANTUS) ── */}
        <div className={`border-t border-[var(--sidebar-border)] bg-slate-50/50 ${isSidebarCollapsed ? 'px-2.5 py-3' : 'px-3 py-3'}`}>
          {isSidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Link
                to="/dashboard/security"
                title={`${user.userName} — ${t(`roles.${activeRole}`)}`}
                className="h-9 w-9 rounded-full bg-[#F4FCE3] border border-[#DCF29D] text-[#3F5300] font-semibold text-xs flex items-center justify-center"
              >
                {userInitials}
              </Link>
              <button
                type="button"
                onClick={() => { setIsSidebarOpen(false); setIsLogoutConfirmOpen(true); }}
                title={t('common.logout')}
                aria-label={t('common.logout')}
                className="h-8 w-8 flex items-center justify-center rounded-[var(--radius-sm)] text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              >
                <IconLogout className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 px-1">
              <Link
                to="/dashboard/security"
                onClick={() => setIsSidebarOpen(false)}
                className="flex items-center gap-2.5 min-w-0 flex-1 group"
              >
                <span className="h-8 w-8 rounded-full bg-[#F4FCE3] border border-[#DCF29D] text-[#3F5300] font-semibold text-[11px] flex items-center justify-center shrink-0">
                  {userInitials}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 group-hover:text-slate-950 truncate leading-tight">
                    {user.userName}
                  </p>
                  <p className="text-[10.5px] text-slate-400 truncate leading-tight">
                    {t(`roles.${activeRole}`)}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => { setIsSidebarOpen(false); setIsLogoutConfirmOpen(true); }}
                title={t('common.logout')}
                aria-label={t('common.logout')}
                className="h-7 w-7 flex items-center justify-center rounded-[var(--radius-sm)] text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
              >
                <IconLogout className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
      <LogoutConfirmationModal
        isOpen={isLogoutConfirmOpen}
        onClose={() => setIsLogoutConfirmOpen(false)}
        onConfirm={() => {
          setIsLogoutConfirmOpen(false);
          authLogout();
          router.navigate({ to: '/login', replace: true });
        }}
      />
    </>
  );
};

export default Sidebar;
