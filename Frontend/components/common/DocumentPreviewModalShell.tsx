import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { Button } from '../ui';

export interface DocumentPreviewModalShellProps {
  isOpen?: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleId?: string;
  topBar?: React.ReactNode;
  offscreenContent?: React.ReactNode;
  children: React.ReactNode;
  onExportPdf?: () => void;
  exportLabel?: string;
  isExporting?: boolean;
  onPrint?: () => void;
  printLabel?: string;
  isPrinting?: boolean;
  actionsDisabled?: boolean;
  extraFooter?: React.ReactNode;
}

/**
 * Modale A4 centrée hors contexte CSS parent (via createPortal sur document.body),
 * afin qu'un panneau latéral avec `transform` (ex. OrderDetailsPanel) ne capture
 * jamais les aperçus de documents.
 */
const DocumentPreviewModalShell: React.FC<DocumentPreviewModalShellProps> = ({
  isOpen = true,
  onClose,
  title,
  subtitle,
  titleId = 'document-preview-title',
  topBar,
  offscreenContent,
  children,
  onExportPdf,
  exportLabel,
  isExporting = false,
  onPrint,
  printLabel,
  isPrinting = false,
  actionsDisabled = false,
  extraFooter,
}) => {
  const { t } = useI18n();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 modal-backdrop z-[1100] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      {offscreenContent && (
        <div className="fixed top-0 left-[-9999px] bg-white">{offscreenContent}</div>
      )}

      <div
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-[238mm] h-[94vh] flex flex-col overflow-hidden animate-modal-in no-print"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="min-w-0">
            <h3 id={titleId} className="text-lg font-bold tracking-tight text-slate-900 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {topBar && (
          <div className="border-b border-slate-200 bg-slate-50/70 shrink-0">{topBar}</div>
        )}

        <div className="flex-1 min-h-0 overflow-auto bg-slate-100 p-4 sm:p-6">
          {children}
        </div>

        <footer className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end items-center gap-2.5 shrink-0">
          {extraFooter}
          {onExportPdf && (
            <Button
              type="button"
              size="sm"
              disabled={actionsDisabled || isExporting}
              leftIcon={<Download className="h-4 w-4" />}
              onClick={onExportPdf}
            >
              {isExporting ? t('common.loading') : (exportLabel ?? t('common.exportPdf'))}
            </Button>
          )}
          {onPrint && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={actionsDisabled || isPrinting}
              leftIcon={<Printer className="h-4 w-4" />}
              onClick={onPrint}
            >
              {isPrinting ? '...' : (printLabel ?? t('common.print'))}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            {t('common.close')}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};

export default DocumentPreviewModalShell;
