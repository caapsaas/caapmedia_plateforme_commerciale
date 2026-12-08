import React from 'react';
import { Subsidiary } from '../../types';
import { LetterheadSubsidiary, letterheadOf } from './letterhead';

interface DocumentFooterProps {
    message?: string;
    showSignature?: boolean;
    customText?: string;
    // Quand fournie, affiche le pied de page commun à tous les documents
    // (RCCM, banque, puis raison sociale · marque · NIU), pendant de
    // DocumentHeader et des PDF serveur (backend/src/common/pdf/letterhead.ts).
    subsidiary?: LetterheadSubsidiary & Partial<Pick<Subsidiary, 'bankDetails'>>;
}

const DocumentFooter: React.FC<DocumentFooterProps> = ({
    message,
    showSignature = true,
    customText = 'CaapMedia Plateforme Commerciale',
    subsidiary,
}) => {
    const bank = subsidiary?.bankDetails;

    return (
        <div className="mt-8">
            {message && (
                <p className="text-xs text-slate-500 text-center leading-relaxed py-3 border-t border-slate-200">
                    {message}
                </p>
            )}

            {showSignature && (
                <>
                    <div className="mx-auto mt-8 w-56 border-t border-slate-300" />
                    <p className="text-[10px] text-slate-400 text-center mt-2">
                        {customText}
                    </p>
                </>
            )}

            {subsidiary && <LegalBand subsidiary={subsidiary} bank={bank} />}
        </div>
    );
};

const LegalBand: React.FC<{
    subsidiary: LetterheadSubsidiary;
    bank?: Subsidiary['bankDetails'];
}> = ({ subsidiary, bank }) => {
    const letterhead = letterheadOf(subsidiary);
    const identity = [letterhead.legalName, letterhead.brandName, letterhead.niu && `NIU ${letterhead.niu}`]
        .filter(Boolean)
        .join('  ·  ');
    const legal = [
        letterhead.rccm && `RCCM : ${letterhead.rccm}`,
        bank?.bankName && [bank.bankName, bank.accountNumber].filter(Boolean).join(' — '),
    ]
        .filter(Boolean)
        .join('  |  ');
    return (
        // -mx-8 -mb-8 : bord à bord avec la page (compense le p-8 du conteneur document).
        <div className="mt-6 -mx-8 -mb-8 px-8 pb-3">
            <div className="border-t-2 border-[#aeca30] pt-2 text-center text-[10px] leading-relaxed text-slate-500">
                {legal && <p>{legal}</p>}
                <p>{identity}</p>
            </div>
        </div>
    );
};

export default DocumentFooter;
