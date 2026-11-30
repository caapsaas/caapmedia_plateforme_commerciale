import { DocumentWithholdings } from '../types';

/**
 * Ce que le client doit réellement verser. Tout solde affiché doit passer par
 * ici, jamais par `totalAmount` directement (même règle côté serveur).
 */
export const getNetToPay = (
    document: Pick<DocumentWithholdings, 'airAmount' | 'vatWithheldAmount'> & { totalAmount: number | string },
): number =>
    Math.round(
        (Number(document.totalAmount) - Number(document.airAmount ?? 0) - Number(document.vatWithheldAmount ?? 0)) * 100,
    ) / 100;
