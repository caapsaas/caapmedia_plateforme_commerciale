import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { useI18n } from '../../i18n';
import { printPdfObjectUrl, triggerBlobDownload } from '../../utils/pdfExporter';
import { Button } from '../ui';
import DocumentPreviewModalShell from './DocumentPreviewModalShell';

export interface PdfDocumentPreviewTarget {
  title: string;
  subtitle?: string;
  filename: string;
  loadPdf: () => Promise<Blob>;
}

interface PdfDocumentPreviewModalProps {
  target: PdfDocumentPreviewTarget | null;
  onClose: () => void;
}

/**
 * Aperçu A4 centré d'un document PDF officiel généré par le backend
 * (Reçu d'encaissement, Facture définitive, Facture d'avoir) avant
 * téléchargement ou impression.
 */
const PdfDocumentPreviewModal: React.FC<PdfDocumentPreviewModalProps> = ({
  target,
  onClose,
}) => {
  const { t } = useI18n();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!target) {
      setBlob(null);
      setObjectUrl(null);
      setIsLoading(false);
      setHasError(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setIsLoading(true);
    setHasError(false);
    setBlob(null);
    setObjectUrl(null);

    target
      .loadPdf()
      .then((loadedBlob) => {
        if (cancelled) return;
        const pdfBlob =
          loadedBlob.type === 'application/pdf'
            ? loadedBlob
            : new Blob([loadedBlob], { type: 'application/pdf' });
        createdUrl = URL.createObjectURL(pdfBlob);
        setBlob(pdfBlob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [target, retryCount]);

  if (!target) return null;

  const handleDownload = () => {
    if (!blob) return;
    triggerBlobDownload(blob, target.filename);
  };

  const handlePrint = () => {
    if (!objectUrl || !blob) return;
    const frameWindow = iframeRef.current?.contentWindow;
    if (frameWindow) {
      try {
        frameWindow.focus();
        frameWindow.print();
        return;
      } catch {
        // Repli sur l'ouverture dans un onglet dédié si l'impression iframe est bloquée.
      }
    }
    printPdfObjectUrl(objectUrl, () => triggerBlobDownload(blob, target.filename));
  };

  return (
    <DocumentPreviewModalShell
      isOpen
      onClose={onClose}
      title={target.title}
      subtitle={target.subtitle}
      actionsDisabled={isLoading || hasError || !blob}
      onExportPdf={handleDownload}
      exportLabel={t('ordersFlow.downloadPdf')}
      onPrint={handlePrint}
      printLabel={t('common.print')}
    >
      <div className="mx-auto w-[210mm] min-w-[210mm] h-[297mm] bg-white shadow-md border border-slate-200 overflow-hidden flex flex-col">
        {isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500 p-8">
            <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
            <p className="text-sm font-medium">{t('common.loading')}</p>
          </div>
        ) : hasError || !objectUrl ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center p-8">
            <span className="h-11 w-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertCircle className="h-6 w-6" />
            </span>
            <p className="text-sm font-medium text-slate-700 max-w-md">
              {t('ordersFlow.previewLoadError')}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => setRetryCount((c) => c + 1)}
            >
              {t('proforma.previewRetry')}
            </Button>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            src={`${objectUrl}#view=FitH`}
            title={target.title}
            className="w-full h-full border-0 bg-white block"
          />
        )}
      </div>
    </DocumentPreviewModalShell>
  );
};

export default PdfDocumentPreviewModal;
