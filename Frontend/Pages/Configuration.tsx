import React, { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Banknote,
  Boxes,
  Building2,
  Coins,
  Cpu,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Percent,
  Ruler,
  Sliders,
  Truck,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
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
import CostPostManagement from '../components/configuration/CostPostManagement';
import ProductionWorkflowManagement from '../components/configuration/ProductionWorkflowManagement';
import PayrollScaleManagement from '../components/configuration/PayrollScaleManagement';
import SubsidiaryManagement from '../components/configuration/SubsidiaryManagement';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { ModuleNavGroup, ModuleSplitShell, PageHeader } from '../components/ui';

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
  | 'costPosts'
  | 'productionWorkflows'
  | 'subsidiaries';

const Configuration: React.FC = () => {
  const { t } = useI18n();
  const { subsidiary, user } = useAuth();
  const [activeView, setActiveView] = useState<ConfigView>('products');

  const isSuperAdmin =
    user?.userRole === UserRole.SUPER_ADMIN ||
    user?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;
  const equipmentRoles = [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.FINANCIAL_DIRECTOR,
  ];
  const canManageEquipment = !!user && equipmentRoles.includes(user.activeRole ?? user.userRole);

  // Mêmes rôles que l'écriture côté API (production/cost-posts).
  const canManageCostPosts = isSuperAdmin || user?.activeRole === UserRole.ADMIN;

  const canManageWorkflows =
    isSuperAdmin ||
    user?.activeRole === UserRole.ADMIN ||
    user?.activeRole === UserRole.PRODUCTION_DIRECTOR;

  // Toutes les rubriques visibles directement dans le rail latéral (zéro onglet caché)
  const navGroups = useMemo<ModuleNavGroup<ConfigView>[]>(() => {
    const groups: ModuleNavGroup<ConfigView>[] = [
      {
        title: t('configuration.catalogue'),
        items: [
          {
            value: 'products',
            label: t('configuration.products'),
            icon: <Boxes className="h-4 w-4" />,
            subtitle: 'Fiches articles de stock, seuils mini et suivi entrepôt.',
          },
          {
            value: 'services',
            label: t('configuration.services'),
            icon: <Layers className="h-4 w-4" />,
            subtitle: 'Prestations commerciales et constructeur de spécifications techniques.',
          },
          {
            value: 'units',
            label: t('configuration.units'),
            icon: <Ruler className="h-4 w-4" />,
            subtitle: 'Unités de mesure et de conditionnement.',
          },
          {
            value: 'referenceLists',
            label: t('configuration.referenceLists'),
            icon: <FileSpreadsheet className="h-4 w-4" />,
            subtitle: 'Listes de valeurs partagées pour vos fiches techniques.',
          },
        ],
      },
      {
        title: 'Utilisateurs & Tiers',
        items: [
          {
            value: 'users',
            label: t('configuration.users'),
            icon: <Users className="h-4 w-4" />,
            subtitle: 'Comptes collaborateurs, rôles et permissions d’accès.',
          },
          {
            value: 'suppliers',
            label: t('configuration.suppliers'),
            icon: <Truck className="h-4 w-4" />,
            subtitle: 'Annuaire fournisseurs et conditions d’approvisionnement.',
          },
          {
            value: 'clients',
            label: t('configuration.clientManagement'),
            icon: <Users className="h-4 w-4" />,
            subtitle: 'Répertoire des clients configurés par filiale.',
          },
        ],
      },
      {
        title: 'Finance, Taxes & Paie',
        items: [
          {
            value: 'taxes',
            label: t('configuration.taxes'),
            icon: <Percent className="h-4 w-4" />,
            subtitle: 'Impôt sur les sociétés, taux de TVA et simulateur fiscal.',
          },
          {
            value: 'treasuryAccounts',
            label: t('treasuryAccounts.title'),
            icon: <Wallet className="h-4 w-4" />,
            subtitle: 'Banques, coffres-forts, caisses et comptes de préfinancement.',
          },
          {
            value: 'banks',
            label: t('configuration.bank.management'),
            icon: <Banknote className="h-4 w-4" />,
            subtitle: 'Établissements bancaires partenaires.',
          },
          {
            value: 'payroll',
            label: 'Barèmes & Paie',
            icon: <Coins className="h-4 w-4" />,
            subtitle: 'SMIG, cotisations CNPS/CFC/FNE, barème IRPP et congés.',
          },
        ],
      },
    ];

    const productionItems: ModuleNavGroup<ConfigView>['items'] = [
      ...(canManageEquipment
        ? [
            {
              value: 'equipment' as ConfigView,
              label: t('sidebar.equipements'),
              icon: <Wrench className="h-4 w-4" />,
              subtitle: 'Parc machines, disponibilité opérationnelle et suivi d’acquisition.',
            },
          ]
        : []),
      ...(isSuperAdmin
        ? [
            {
              value: 'equipmentCosts' as ConfigView,
              label: 'Coûts horaires & cadences',
              icon: <Cpu className="h-4 w-4" />,
              subtitle: 'Tarifs horaires interactifs et projection de charge par machine.',
            },
            {
              value: 'commercialParams' as ConfigView,
              label: t('configuration.commercialParams'),
              icon: <Sliders className="h-4 w-4" />,
              subtitle: 'Fourchettes de marge commerciale et simulation sur devis.',
            },
          ]
        : []),
      ...(canManageCostPosts
        ? [
            {
              value: 'costPosts' as ConfigView,
              label: t('costPosts.title'),
              icon: <Layers className="h-4 w-4" />,
              subtitle: t('costPosts.subtitle'),
            },
          ]
        : []),
      ...(canManageWorkflows
        ? [
            {
              value: 'productionWorkflows' as ConfigView,
              label: t('configuration.productionWorkflows'),
              icon: <GitBranch className="h-4 w-4" />,
              subtitle: 'Chaînes d’étapes visuelles et séquences machines.',
            },
          ]
        : []),
    ];

    if (productionItems.length > 0) {
      groups.push({ title: t('configuration.production'), items: productionItems });
    }

    if (isSuperAdmin) {
      groups.push({
        title: 'Organisation',
        items: [
          {
            value: 'subsidiaries',
            label: 'Filiales',
            icon: <Building2 className="h-4 w-4" />,
            subtitle: 'Entités, logos, coordonnées fiscales et seuils de caisse.',
          },
        ],
      });
    }

    return groups;
  }, [canManageEquipment, canManageWorkflows, isSuperAdmin, t]);

  const renderActiveView = () => {
    if (!subsidiary && !(isSuperAdmin && activeView === 'subsidiaries')) {
      return <CrmListSkeleton columns={5} />;
    }

    switch (activeView) {
      case 'products':
        return <ProductManagement />;
      case 'units':
        return <UnitsManagement />;
      case 'services':
        return <ServicesCatalogManagement />;
      case 'referenceLists':
        return <SpecReferenceListsManagement />;
      case 'users':
        return <UserManagement />;
      case 'suppliers':
        return <SupplierManagement />;
      case 'clients':
        return <ClientManagement />;
      case 'taxes':
        return <TaxManagement />;
      case 'treasuryAccounts':
        return subsidiary ? <TreasuryAccountManagement subsidiary={subsidiary} /> : null;
      case 'banks':
        return <BankManagement />;
      case 'payroll':
        return <PayrollScaleManagement />;
      case 'equipment':
        return canManageEquipment ? <Equipements embedded /> : null;
      case 'equipmentCosts':
        return <EquipmentCostManagement />;
      case 'commercialParams':
        return <CommercialParamsManagement />;
      case 'costPosts':
        return <CostPostManagement />;
      case 'productionWorkflows':
        return canManageWorkflows ? <ProductionWorkflowManagement /> : null;
      case 'subsidiaries':
        return isSuperAdmin ? <SubsidiaryManagement /> : null;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Gouvernance & Paramètres' },
          { label: t('configuration.title') },
        ]}
        title={t('configuration.title')}
        subtitle="Accès direct à l'ensemble des référentiels, paramètres financiers et atelier."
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
      />

      <ModuleSplitShell<ConfigView>
        groups={navGroups}
        active={activeView}
        onChange={setActiveView}
      >
        <div className="printable-area">{renderActiveView()}</div>
      </ModuleSplitShell>
    </div>
  );
};

export default Configuration;
