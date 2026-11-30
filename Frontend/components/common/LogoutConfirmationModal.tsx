import React from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../i18n';
import ConfirmationModal from './ConfirmationModal';

interface LogoutConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Modale de confirmation de déconnexion montée via Portal pour éviter tout
 * confinement par les barres sticky/latérales.
 */
const LogoutConfirmationModal: React.FC<LogoutConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const { t } = useI18n();

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <ConfirmationModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title={t('common.logoutConfirmTitle')}
      message={t('common.logoutConfirmMessage')}
      confirmButtonText={t('common.logout')}
      isDangerous
    />,
    document.body,
  );
};

export default LogoutConfirmationModal;
