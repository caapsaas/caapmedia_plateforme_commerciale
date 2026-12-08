import React from 'react';
import { useI18n } from '../../i18n';
import { LetterheadSubsidiary, letterheadOf } from './letterhead';

interface DocumentHeaderProps {
    subsidiary: LetterheadSubsidiary;
    // Affiche NIU/RCCM (identifiants fiscaux) — requis sur les factures,
    // pas nécessaire sur un bon de livraison/d'entrée.
    showFiscalInfo?: boolean;
}

const DocumentHeader: React.FC<DocumentHeaderProps> = ({ subsidiary, showFiscalInfo = false }) => {
    const { t } = useI18n();
    const letterhead = letterheadOf(subsidiary);
    return (
        <header className="relative mb-7 border-b-2 border-[#aeca30] pb-4 pt-6">
            <div aria-hidden="true" className="absolute right-0 top-0 flex h-3 w-[44%]">
                <span className="border-b-[12px] border-l-[10px] border-b-[#aeca30] border-l-transparent" />
                <span className="flex-1 bg-[#aeca30]" />
            </div>
            <div className="flex items-center gap-4">
                <img src="/CaapMedia.png" alt="" className="h-16 w-16 shrink-0 object-contain" />
                <div className="leading-snug">
                    <p className="text-[26px] font-bold text-[#2f7d1f]">{letterhead.legalName}</p>
                    {letterhead.activityLines.map((line) => (
                        <p key={line} className="text-xs text-slate-900">{line}</p>
                    ))}
                </div>
            </div>
            <div className="mt-3 text-right text-xs leading-snug text-slate-500">
                {letterhead.address && <p className="text-sm font-bold text-slate-900">{letterhead.address}</p>}
                <div className="mt-1 flex flex-wrap justify-end gap-x-5 gap-y-1">
                    {letterhead.phone && <p>{t('documentHeader.phone')} {letterhead.phone}</p>}
                    {letterhead.email && <p>{t('documentHeader.email')} {letterhead.email}</p>}
                </div>
                {showFiscalInfo && (letterhead.niu || letterhead.rccm) && (
                    <div className="mt-1 flex flex-wrap justify-end gap-x-4 text-[11px]">
                        {letterhead.niu && <p>NIU : {letterhead.niu}</p>}
                        {letterhead.rccm && <p>RCCM : {letterhead.rccm}</p>}
                    </div>
                )}
            </div>
        </header>
    );
};

export default DocumentHeader;
