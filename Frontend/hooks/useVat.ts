import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { getTaxSettings } from '../services/apiE-commerce/apitaxes';
import { TaxSetting } from '../types';

/**
 * TVA de la filiale active. Tant que la configuration n'est pas chargée, la
 * case reste disponible : sinon un document validé trop vite partirait sans TVA.
 */
export const useVat = () => {
    const { subsidiary } = useAuth();
    const { data } = useQuery<TaxSetting[]>({
        queryKey: ['tax-settings', subsidiary?.id],
        queryFn: getTaxSettings,
        enabled: !!subsidiary,
    });
    const vat = data?.find(setting => setting.kind === 'VAT');
    return {
        isAvailable: !vat || (vat.isEnabled && vat.rate !== null),
        rate: vat?.rate ?? 0,
    };
};
