import { Subsidiary } from '../../types';

type LetterheadFields = 'legalName' | 'brandName' | 'activityLine1' | 'activityLine2' | 'documentPhone' | 'documentEmail';

export type LetterheadSubsidiary = Partial<
    Pick<Subsidiary, 'name' | 'subsidiaryName' | 'address' | 'phone' | 'email' | 'niu' | 'rccm' | LetterheadFields>
>;

export interface Letterhead {
    legalName: string;
    brandName: string;
    activityLines: string[];
    address: string;
    phone: string;
    email: string;
    niu: string;
    rccm: string;
}

const pick = (...values: (string | null | undefined)[]): string =>
    values.map((value) => value?.trim() ?? '').find(Boolean) ?? '';

// Mêmes règles de repli que backend/src/common/pdf/letterhead.ts, pour que
// l'impression navigateur et les PDF serveur affichent le même en-tête.
export const letterheadOf = (subsidiary: LetterheadSubsidiary): Letterhead => ({
    legalName: pick(subsidiary.legalName, subsidiary.subsidiaryName, subsidiary.name),
    brandName: pick(subsidiary.brandName),
    activityLines: [subsidiary.activityLine1, subsidiary.activityLine2].map((line) => pick(line)).filter(Boolean),
    address: pick(subsidiary.address),
    phone: pick(subsidiary.documentPhone, subsidiary.phone),
    email: pick(subsidiary.documentEmail, subsidiary.email),
    niu: pick(subsidiary.niu),
    rccm: pick(subsidiary.rccm),
});
