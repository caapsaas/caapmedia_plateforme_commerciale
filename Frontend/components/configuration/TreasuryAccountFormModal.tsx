import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TreasuryAccount, Subsidiary, AccountType, UserRole } from '../../types/models';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { getEligibleCashiers, CashierOption } from '../../services/apiFinance/apiTreasury';
import { getAccounts } from '../../services/apiAccounting/apiAccounts';
import { getBanks } from '../../services/apiFinance/apiBanks';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import { ErpSelect } from '../ui';

interface TreasuryAccountFormModalProps {
  account: TreasuryAccount | null;
  subsidiary: Subsidiary;
  onClose: () => void;
  onSave: (account: TreasuryAccount) => void;
}

// Comptes assignables à un caissier responsable (un seul compte de ce type par caissier).
const CASHIER_OWNED_TYPES = [AccountType.CASH_REGISTER, AccountType.EXPENSE_BOX];

const TreasuryAccountFormModal: React.FC<TreasuryAccountFormModalProps> = ({
  account,
  subsidiary,
  onClose,
  onSave,
}) => {
  const { t } = useI18n();
  const { user } = useAuth();
  const activeRole = user?.activeRole ?? user?.userRole;
  // ADMIN/SUPER_ADMIN peuvent créer un compte pour la filiale sélectionnée.
  const canChooseSubsidiary = activeRole === UserRole.ADMIN || activeRole === UserRole.SUPER_ADMIN;

  const [formData, setFormData] = useState({
    accountName: '',
    balance: '',
    currency: 'XAF',
    accountType: AccountType.BANQUE,
    cashierId: '',
    accountCode: '',
    accountNumber: '',
    bankId: '',
    subsidiaryId: subsidiary.id,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (account) {
      setFormData({
        accountName: account.accountName,
        balance: account.balance.toString(),
        currency: account.currency,
        accountType: account.accountType,
        cashierId: account.cashierId || '',
        accountCode: account.accountCode || '',
        accountNumber: account.accountNumber || '',
        bankId: account.bankId || '',
        subsidiaryId: account.subsidiaryId,
      });
    } else {
      setFormData({
        accountName: '',
        balance: '0',
        currency: 'XAF',
        accountType: AccountType.BANQUE,
        cashierId: '',
        accountCode: '',
        accountNumber: '',
        bankId: '',
        subsidiaryId: subsidiary.id,
      });
    }
  }, [account, subsidiary.id]);

  const isCashierOwned = CASHIER_OWNED_TYPES.includes(formData.accountType);
  const isBank = formData.accountType === AccountType.BANQUE;
  const startsEmpty = !account && formData.accountType === AccountType.EXPENSE_BOX;
  const balance = startsEmpty ? '0' : formData.balance;

  // Caissiers éligibles (Configuration Trésorerie — assignation compte↔caissier).
  // Scopés à la filiale cible du compte (choisie par un ADMIN/SUPER_ADMIN, sinon la sienne).
  const { data: cashiers = [] } = useQuery<CashierOption[]>({
    queryKey: ['eligibleCashiers', formData.subsidiaryId],
    queryFn: () => getEligibleCashiers(formData.subsidiaryId),
    enabled: isCashierOwned,
  });

  // Mapping comptable : comptes de trésorerie du plan comptable (classe 5 SYSCOHADA).
  const { data: chartAccounts = [] } = useQuery({
    queryKey: ['chartOfAccounts-treasury'],
    queryFn: () => getAccounts(),
  });
  const treasuryChartAccounts = chartAccounts.filter((a) => a.class === 5);

  // Banques (institutions) — dropdown des comptes de type Banque.
  const { data: banks = [] } = useQuery({
    queryKey: ['banks'],
    queryFn: getBanks,
    enabled: isBank,
  });

  // Filiales — sélecteur ADMIN/SUPER_ADMIN pour tous les types de compte.
  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries-list'],
    queryFn: getSubsidiaries,
    enabled: canChooseSubsidiary && !account,
  });

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.accountName.trim()) {
      newErrors.accountName = t('treasuryAccounts.validation.accountNameRequired');
    }

    if (!account && (
      !balance ||
      !/^\d*(?:\.\d{1,2})?$/.test(balance) ||
      Number(balance) > 9_999_999_999_999.99
    )) {
      newErrors.balance = t('treasuryAccounts.validation.validBalance');
    }

    if (isBank && !formData.bankId) {
      newErrors.bankId = t('treasuryAccounts.validation.bankRequired');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      const accountData: TreasuryAccount = {
        id: account?.id || Date.now().toString(),
        accountName: formData.accountName.trim(),
        balance: Number(balance),
        currency: formData.currency,
        accountType: formData.accountType,
        // La filiale sélectionnée est appliquée par le backend à tous les types.
        subsidiaryId: formData.subsidiaryId,
        cashierId: isCashierOwned ? formData.cashierId || undefined : undefined,
        accountCode: formData.accountCode || undefined,
        accountNumber: isBank ? formData.accountNumber || undefined : undefined,
        bankId: isBank ? formData.bankId || undefined : undefined,
      };

      onSave(accountData);
    } catch (error) {
      console.error('Error saving treasury account:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value,
    }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: '',
      }));
    }
  };

  return (
    <div className="fixed inset-0 modal-backdrop overflow-y-auto h-full w-full z-50 flex items-center justify-center p-4">
      <div className="relative bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto animate-modal-in">
        {/* Header sobre ERP */}
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {account ? t('treasuryAccounts.edit.title') : t('treasuryAccounts.create.title')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Fermer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Account Name */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                {t('treasuryAccounts.form.accountName')}
                <span className="text-red-500 ml-1">*</span>
              </label>
              <input
                type="text"
                name="accountName"
                value={formData.accountName}
                onChange={handleChange}
                className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-[#c6e911] focus:border-[#c6e911] transition-colors ${
                  errors.accountName ? 'border-red-500' : 'border-gray-300'
                }`}
                placeholder={t('treasuryAccounts.form.accountNamePlaceholder')}
                required
              />
              {errors.accountName && (
                <p className="mt-1 text-sm text-red-600">{errors.accountName}</p>
              )}
            </div>

            {/* Balance */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                {t('treasuryAccounts.form.balance')}
                <span className="text-red-500 ml-1">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-gray-500 text-sm">
                  {formData.currency === 'XAF' || formData.currency === 'XOF' ? 'FCFA' : formData.currency}
                </span>
                <input
                  type="number"
                  name="balance"
                  value={balance}
                  onChange={handleChange}
                  disabled={!!account || startsEmpty}
                  className={`w-full pl-16 pr-4 py-2 border rounded-lg focus:ring-2 focus:ring-[#c6e911] focus:border-[#c6e911] transition-colors disabled:bg-slate-100 disabled:text-slate-500 ${
                    errors.balance ? 'border-red-500' : 'border-gray-300'
                  }`}
                  placeholder="0"
                  min="0"
                  step="0.01"
                  required
                />
              </div>
              {startsEmpty && (
                <p className="mt-1 text-xs text-slate-500">
                  {t('treasuryAccounts.form.expenseBoxOpeningBalance')}
                </p>
              )}
              {account && (
                <p className="mt-1 text-xs text-slate-500">
                  Le solde n'évolue que via les transactions, il n'est modifiable qu'à la création.
                </p>
              )}
              {!startsEmpty && errors.balance && (
                <p className="mt-1 text-sm text-red-600">{errors.balance}</p>
              )}
            </div>

            {/* Account Type — pilules tactiles sans select natif */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-2">
                {t('treasuryAccounts.form.accountType')} <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {[
                  { value: AccountType.BANQUE, label: t('treasuryAccounts.accountTypes.bank') },
                  { value: AccountType.SAFE, label: t('treasuryAccounts.accountTypes.SAFE') },
                  { value: AccountType.CASH_REGISTER, label: t('treasuryAccounts.accountTypes.CASH_REGISTER') },
                  { value: AccountType.EXPENSE_BOX, label: t('treasuryAccounts.accountTypes.EXPENSE_BOX') },
                  { value: AccountType.COMPTE_PREFINANCEMENT, label: t('treasuryAccounts.accountTypes.prefinancement') },
                ].map((opt) => {
                  const active = formData.accountType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!!account}
                      onClick={() => setFormData((prev) => ({ ...prev, accountType: opt.value }))}
                      className={`px-2.5 py-2 rounded-[var(--radius-sm)] border text-xs font-medium transition-colors text-left truncate cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#F4FCE3] border-[#84CC16] text-[#2F3E00] font-semibold'
                          : 'bg-white border-[var(--border)] text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {canChooseSubsidiary && !account && (
              <ErpSelect
                label={t('treasuryAccounts.form.subsidiary')}
                value={formData.subsidiaryId}
                onChange={(val) => setFormData((prev) => ({ ...prev, subsidiaryId: String(val) }))}
                options={subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName }))}
              />
            )}

            {isCashierOwned && (
              <ErpSelect
                label="Caissier assigné"
                value={formData.cashierId}
                onChange={(val) => setFormData((prev) => ({ ...prev, cashierId: String(val) }))}
                clearable
                options={[
                  { value: '', label: '-- Aucun --' },
                  ...cashiers.map((c) => ({
                    value: c.id,
                    label: `${c.userName}${c.subsidiaryName ? ` (${c.subsidiaryName})` : ''}`,
                  })),
                ]}
              />
            )}

            {isBank && (
              <>
                <ErpSelect
                  label={t('configuration.bank.name')}
                  required
                  value={formData.bankId}
                  disabled={!!account}
                  error={errors.bankId}
                  placeholder={t('configuration.bank.select')}
                  onChange={(val) => {
                    setFormData((prev) => ({ ...prev, bankId: String(val) }));
                    if (errors.bankId) setErrors((prev) => ({ ...prev, bankId: '' }));
                  }}
                  options={banks.map((b) => ({ value: b.id, label: b.name }))}
                />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Numéro de compte</label>
                  <input
                    type="text"
                    name="accountNumber"
                    value={formData.accountNumber}
                    onChange={handleChange}
                    className="w-full h-9 px-3 border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-sm focus:ring-2 focus:ring-[#c6e911]/50"
                  />
                </div>
              </>
            )}

            <ErpSelect
              label="Mapping comptable (optionnel)"
              value={formData.accountCode}
              onChange={(val) => setFormData((prev) => ({ ...prev, accountCode: String(val) }))}
              searchable
              clearable
              options={[
                { value: '', label: '-- Aucun --' },
                ...treasuryChartAccounts.map((a) => ({
                  value: a.accountNumber,
                  label: `${a.accountNumber} - ${a.accountName}`,
                })),
              ]}
            />

            <ErpSelect
              label={t('treasuryAccounts.form.currency')}
              required
              value={formData.currency}
              onChange={(val) => setFormData((prev) => ({ ...prev, currency: String(val) }))}
              options={[
                { value: 'XAF', label: 'XAF (FCFA CEMAC)' },
                { value: 'EUR', label: 'EUR (Euro)' },
                { value: 'USD', label: 'USD (Dollar américain)' },
              ]}
            />

            {/* Subsidiary Info */}
            <div className="bg-slate-50 border border-[var(--border)] p-3 rounded-[var(--radius-sm)]">
              <p className="text-xs text-slate-600">
                <span className="font-semibold">{t('treasuryAccounts.form.subsidiary')} :</span>{' '}
                {canChooseSubsidiary && !account
                  ? (subsidiaries.find((s) => s.id === formData.subsidiaryId)?.subsidiaryName || subsidiary.name)
                  : subsidiary.name}
              </p>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="bg-slate-50/70 px-6 py-4 border-t border-[var(--border)] flex justify-end space-x-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="h-9 px-4 bg-white border border-[var(--border-strong)] text-slate-700 text-xs font-medium rounded-[var(--radius-sm)] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="h-9 px-4 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] cursor-pointer disabled:opacity-50"
          >
            {loading ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TreasuryAccountFormModal;
