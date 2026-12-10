import React from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../i18n';
import { AlertTriangle, X } from '../ui/Icons';

interface ConfirmationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmButtonText?: string;
    confirmButtonClass?: string;
    isDangerous?: boolean;
    isLoading?: boolean;
    embedded?: boolean;
    acknowledgeOnly?: boolean;
    children?: React.ReactNode;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    confirmButtonText,
    confirmButtonClass,
    isDangerous = false,
    isLoading = false,
    embedded = false,
    acknowledgeOnly = false,
    children,
}) => {
    const { t } = useI18n();

    if (!isOpen) return null;

    const modalNode = (
        <div
            className="fixed inset-0 modal-backdrop z-[1050] flex justify-center items-center p-4"
            onClick={onClose}
            role={embedded ? undefined : 'dialog'}
            aria-modal={embedded ? undefined : true}
            aria-labelledby={embedded ? undefined : 'confirmation-title'}
        >
            <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-modal-in"
                onClick={e => e.stopPropagation()}
            >
                {/* Header with Icon */}
                <div className={`px-6 py-7 ${isDangerous ? 'bg-red-50/80' : 'bg-slate-50'} border-b border-slate-200`}>
                    <div className="flex items-start justify-between">
                        <div className="flex items-start gap-4 flex-1">
                            <div className={`flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center ${isDangerous ? 'bg-red-100' : 'bg-blue-100'}`}>
                                <AlertTriangle size={22} color={isDangerous ? '#dc2626' : '#2563eb'} />
                            </div>
                            <div className="flex-1">
                                <h3 id={embedded ? undefined : 'confirmation-title'} className="text-lg font-bold text-slate-900">{title}</h3>
                                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{message}</p>
                                {children}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/80 hover:text-slate-700 transition-colors ml-2"
                            aria-label={t('common.close')}
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Footer with Actions */}
                <div className="px-6 py-4 bg-white flex justify-end gap-3">
                    {!acknowledgeOnly && <button
                        type="button"
                        autoFocus={embedded}
                        onClick={onClose}
                        className="px-5 py-2.5 bg-slate-100 text-slate-900 rounded-lg hover:bg-slate-200 transition-colors font-medium text-sm"
                    >
                        {t('common.cancel')}
                    </button>}
                    <button
                        type="button"
                        autoFocus={embedded && acknowledgeOnly}
                        onClick={onConfirm}
                        disabled={isLoading}
                        className={confirmButtonClass || (isDangerous
                            ? `px-5 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium text-sm shadow-sm hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed`
                            : `px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm shadow-sm hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed`
                        )}
                    >
                        {isLoading ? '...' : (confirmButtonText || t('common.confirmDelete'))}
                    </button>
                </div>
            </div>
        </div>
    );

    if (!embedded && typeof document !== 'undefined') {
        return createPortal(modalNode, document.body);
    }
    return modalNode;
};

export default ConfirmationModal;
