import React, { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import ProductManagement from '../components/configuration/ProductManagement';
import UnitsManagement from '../components/configuration/UnitsManagement';
import ServicesCatalogManagement from '../components/configuration/ServicesCatalogManagement';
import SpecReferenceListsManagement from '../components/configuration/SpecReferenceListsManagement';
import UserManagement from '../components/configuration/UserManagement';
import SupplierManagement from '../components/configuration/SupplierManagement';
import ClientManagement from '../components/configuration/ClientManagement';
import TaxManagement from '../components/configuration/TaxManagement';
import TreasuryAccountManagement from '../components/configuration/TreasuryAccountManagement';
import BankManagement from '../components/configuration/BankManagement';
import EquipmentCostManagement from '../components/configuration/EquipmentCostManagement';
import Equipements from './Equipements';
import CommercialParamsManagement from '../components/configuration/CommercialParamsManagement';
import ProductionWorkflowManagement from '../components/configuration/ProductionWorkflowManagement';
import PayrollScaleManagement from '../components/configuration/PayrollScaleManagement';
import SubsidiaryManagement from '../components/configuration/SubsidiaryManagement';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { PageHeader, TabBar, TabItem } from '../components/ui';

type ConfigDomain = 'catalogue' | 'parties' | 'finance' | 'production' | 'subsidiaries';
type ConfigView =
  | 'products'
  | 'units'
  | 'services'
  | 'referenceLists'
  | 'users'
  | 'suppliers'
  | 'clients'
  | 'taxes'
  | 'treasuryAccounts'
  | 'banks'
  | 'payroll'
  | 'equipment'
  | 'equipmentCosts'
  | 'commercialParams'
  | 'productionWorkflows'
  | 'subsidiaries';

const Configuration: React.FC = () => {
    const { t } = useI18n();
    const { subsidiary, user } = useAuth();
    const [activeView, setActiveView] = useState<ConfigView>('products');

    const isSuperAdmin = user?.userRole === UserRole.SUPER_ADMIN || user?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;
    const equipmentRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR, UserRole.FINANCIAL_DIRECTOR];
    const canManageEquipment = !!user && equipmentRoles.includes(user.activeRole ?? user.userRole);

    const domainByView: Record<ConfigView, ConfigDomain> = {
        products: 'catalogue',
        units: 'catalogue',
        services: 'catalogue',
        referenceLists: 'catalogue',
        users: 'parties',
        suppliers: 'parties',
        clients: 'parties',
        taxes: 'finance',
        treasuryAccounts: 'finance',
        banks: 'finance',
        payroll: 'finance',
        equipment: 'production',
        equipmentCosts: 'production',
        commercialParams: 'production',
        productionWorkflows: 'production',
        subsidiaries: 'subsidiaries',
    };

    // 4-5 pôles clairs sur une seule ligne au lieu de 11 onglets qui débordent
    const subTabsByDomain = useMemo<Record<ConfigDomain, TabItem<ConfigView>[]>>(() => ({
        catalogue: [
            { value: 'products', label: t('configuration.products') },
            { value: 'units', label: t('configuration.units') },
            { value: 'services', label: t('configuration.services') },
            { value: 'referenceLists', label: t('configuration.referenceLists') },
        ],
        parties: [
            { value: 'users', label: t('configuration.users') },
            { value: 'suppliers', label: t('configuration.suppliers') },
            { value: 'clients', label: t('configuration.clientManagement') },
        ],
        finance: [
            { value: 'taxes', label: t('configuration.taxes') },
            { value: 'treasuryAccounts', label: t('treasuryAccounts.title') },
            { value: 'banks', label: t('configuration.bank.management') },
            { value: 'payroll', label: t('hr.payroll.title') },
        ],
        production: [
            ...(canManageEquipment ? [{ value: 'equipment' as ConfigView, label: t('sidebar.equipements') }] : []),
            ...(isSuperAdmin ? [
                { value: 'equipmentCosts' as ConfigView, label: t('configuration.equipmentCosts') },
                { value: 'commercialParams' as ConfigView, label: t('configuration.commercialParams') },
                { value: 'productionWorkflows' as ConfigView, label: t('configuration.productionWorkflows') },
            ] : []),
        ],
        subsidiaries: isSuperAdmin ? [{ value: 'subsidiaries', label: 'Filiales' }] : [],
    }), [canManageEquipment, isSuperAdmin, t]);

    const domainTabs: TabItem<ConfigDomain>[] = useMemo(() => [
        { value: 'catalogue', label: t('configuration.catalogue') },
        { value: 'parties', label: 'Utilisateurs & Tiers' },
        { value: 'finance', label: 'Taxes, Trésorerie & Paie' },
        ...(subTabsByDomain.production.length > 0 ? [{ value: 'production' as ConfigDomain, label: t('configuration.production') }] : []),
        ...(isSuperAdmin ? [{ value: 'subsidiaries' as ConfigDomain, label: 'Filiales' }] : []),
    ], [isSuperAdmin, subTabsByDomain.production.length, t]);

    const activeDomain = domainByView[activeView];
    const currentSubTabs = subTabsByDomain[activeDomain] ?? [];

    const handleDomainChange = (domain: ConfigDomain) => {
        const list = subTabsByDomain[domain];
        if (list && list.length > 0) {
            setActiveView(list[0].value);
        }
    };

    const renderActiveView = () => {
        if (!subsidiary && !(isSuperAdmin && activeView === 'subsidiaries')) {
            return <CrmListSkeleton columns={5} />;
        }

        switch (activeView) {
            case 'products':            return <ProductManagement />;
            case 'units':               return <UnitsManagement />;
            case 'services':            return <ServicesCatalogManagement />;
            case 'referenceLists':      return <SpecReferenceListsManagement />;
            case 'users':               return <UserManagement />;
            case 'suppliers':           return <SupplierManagement />;
            case 'clients':             return <ClientManagement />;
            case 'taxes':               return <TaxManagement />;
            case 'treasuryAccounts':    return subsidiary ? <TreasuryAccountManagement subsidiary={subsidiary} /> : null;
            case 'banks':               return <BankManagement />;
            case 'payroll':             return <PayrollScaleManagement />;
            case 'equipment':           return canManageEquipment ? <Equipements /> : null;
            case 'equipmentCosts':      return <EquipmentCostManagement />;
            case 'commercialParams':    return <CommercialParamsManagement />;
            case 'productionWorkflows': return <ProductionWorkflowManagement />;
            case 'subsidiaries':        return isSuperAdmin ? <SubsidiaryManagement /> : null;
        }
    };

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Gouvernance & Paramètres' },
                    { label: t('configuration.title') },
                ]}
                title={t('configuration.title')}
                subtitle="Référentiels, utilisateurs, paramètres fiscaux, trésorerie et production."
                actions={
                    (user?.activeRole ?? user?.userRole) === UserRole.SUPER_ADMIN ? (
                        <Link
                            to="/dashboard/configuration/integrations"
                            className="h-9 inline-flex items-center px-3.5 text-xs font-medium rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                            {t('integrationAudit.title')}
                        </Link>
                    ) : undefined
                }
                className="no-print"
            >
                <TabBar<ConfigDomain>
                    active={activeDomain}
                    onChange={handleDomainChange}
                    tabs={domainTabs}
                />
            </PageHeader>

            {currentSubTabs.length > 1 && (
                <div className="bg-white px-5 pt-2 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs no-print">
                    <TabBar<ConfigView>
                        variant="underline"
                        active={activeView}
                        onChange={setActiveView}
                        tabs={currentSubTabs}
                    />
                </div>
            )}

            <div className="printable-area">
                {renderActiveView()}
            </div>
        </div>
    );
};

export default Configuration;
