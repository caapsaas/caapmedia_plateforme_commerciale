import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { getTaxSettings } from '../services/apiE-commerce/apitaxes';
import { DocumentWithholdings, TaxKind, TaxSetting } from '../types';

const round = (value: number) => Math.round(value * 100) / 100;

/** Retenues optionnelles d'un document, décochées par défaut. */
export const useWithholdings = (subtotal: number, taxAmount: number, isVatApplied: boolean) => {
    const { subsidiary } = useAuth();
    const [isAirRequested, setIsAirRequested] = useState(false);
    const [isVatWithholdingRequested, setIsVatWithholdingRequested] = useState(false);
    const { data } = useQuery<TaxSetting[]>({
        queryKey: ['tax-settings', subsidiary?.id],
        queryFn: getTaxSettings,
        enabled: !!subsidiary,
    });

    const getRate = (kind: TaxKind) => {
        const setting = data?.find(item => item.kind === kind);
        return setting?.isEnabled ? setting.rate : null;
    };
    const airRate = getRate('AIR');
    const vatWithholdingRate = isVatApplied ? getRate('VAT_WITHHOLDING') : null;
    const applyAir = isAirRequested && airRate !== null;
    const applyVatWithholding = isVatWithholdingRequested && vatWithholdingRate !== null;

    return {
        airRate,
        vatWithholdingRate,
        choices: { applyAir, applyVatWithholding },
        airAmount: applyAir ? round(subtotal * airRate) : 0,
        vatWithheldAmount: applyVatWithholding ? round(taxAmount * vatWithholdingRate) : 0,
        setApplyAir: setIsAirRequested,
        setApplyVatWithholding: setIsVatWithholdingRequested,
        /** Reprend les choix d'un document existant ; sans argument, tout est décoché. */
        load: (document: DocumentWithholdings = {}) => {
            setIsAirRequested(document.applyAir ?? false);
            setIsVatWithholdingRequested(document.applyVatWithholding ?? false);
        },
    };
};

export type WithholdingsState = ReturnType<typeof useWithholdings>;
