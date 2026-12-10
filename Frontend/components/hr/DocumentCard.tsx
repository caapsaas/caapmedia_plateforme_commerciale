import PrivateDocumentLink from '../common/PrivateDocumentLink';
import React from 'react';
import { Download } from '../ui/Icons';
import { t } from 'i18next';

interface DocumentCardProps {
  /** i18n key for the document label, e.g., 'hr.details.contract' */
  labelKey: string;
  /** Document object containing name and url */
  document: { name: string; url: string } | null;
  /** Icon component to display (e.g., FileText, Card) */
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  /** Optional background color class */
  bgClass?: string;
}

/** Reusable card for rendering employee documents with download */
const DocumentCard: React.FC<DocumentCardProps> = ({
  labelKey,
  document,
  Icon,
  bgClass = 'bg-slate-50 border-slate-200',
}) => {
  if (!document) return null;
  const { name, url } = document;
  return (
    <div className={`border rounded-[var(--radius-sm)] p-3.5 flex items-center justify-between ${bgClass} transition-colors`}>
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <div className="h-8 w-8 rounded-[var(--radius-sm)] bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
          <Icon size={16} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-slate-900">{t(labelKey)}</p>
          <p className="text-xs text-slate-500 mt-0.5 truncate">{name}</p>
        </div>
      </div>
      {url && (
        <PrivateDocumentLink
          href={url}
          download={name}
          className="ml-2 p-2 text-slate-600 hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)] rounded-[var(--radius-sm)] transition-colors shrink-0"
          title={t('hr.documents.download')}
        >
          <Download size={16} />
        </PrivateDocumentLink>
      )}
    </div>
  );
};

export default DocumentCard;
