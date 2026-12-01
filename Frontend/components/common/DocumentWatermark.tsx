import React from 'react';

interface DocumentWatermarkProps {
  /** Texte filigrane diagonal optionnel (ex. "AVOIR", "ANNULÉ"). */
  label?: string;
}

/**
 * Filigrane logo en fond de document imprimable (facture, avoir, proforma...).
 */
const DocumentWatermark: React.FC<DocumentWatermarkProps> = ({ label }) => (
  <div
    className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden"
    aria-hidden="true"
  >
    <img src="/CaapMedia.png" alt="" className="w-56 opacity-[0.025]" />
    {label && (
      <span className="absolute -rotate-24 text-7xl font-black tracking-[0.25em] text-rose-700/10 select-none">
        {label}
      </span>
    )}
  </div>
);

export default DocumentWatermark;
