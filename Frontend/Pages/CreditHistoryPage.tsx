import React from 'react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import CreditManagement from '../components/finance/CreditManagement';
import { PageHeader } from '../components/ui';

// Page autonome "Créances Clients" — même composant que l'onglet 'credit' de
// Finance.tsx (réutilisation, comme gmo DebtsHistory), exposée en plus comme
// entrée de sidebar à part entière.
const CreditHistoryPage: React.FC = () => {
    const { t } = useI18n();
    const { subsidiary } = useAuth();

    if (!subsidiary) return null;

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Argent & Comptabilité', to: '/dashboard/finance' },
                    { label: t('sidebar.creditHistory') },
                ]}
                title={t('sidebar.creditHistory')}
                subtitle="Suivi des soldes débiteurs clients et encaissements différés."
            />
            <CreditManagement subsidiary={subsidiary} />
        </div>
    );
};

export default CreditHistoryPage;
