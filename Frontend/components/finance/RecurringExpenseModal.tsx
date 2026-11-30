import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExpenseCategory, ExpenseType, RecurringExpenseFrequency } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import {
  createRecurringExpense,
  RecurringExpenseCreationData,
} from '../../services/apiFinance/apiRecurringExpenses';
import ErpSelect from '../ui/ErpSelect';

interface RecurringExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  subsidiaryId: string;
}

const RecurringExpenseModal: React.FC<RecurringExpenseModalProps> = ({
  isOpen,
  onClose,
  subsidiaryId,
}) => {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(0);
  const [isVariableAmount, setIsVariableAmount] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>(ExpenseCategory.OTHER);
  const [expenseRecordType, setExpenseRecordType] = useState<ExpenseType>(ExpenseType.VARIABLE);
  const [frequency, setFrequency] = useState<RecurringExpenseFrequency>(RecurringExpenseFrequency.MONTHLY);
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDescription('');
      setAmount(0);
      setIsVariableAmount(false);
      setCategory(ExpenseCategory.OTHER);
      setExpenseRecordType(ExpenseType.VARIABLE);
      setFrequency(RecurringExpenseFrequency.MONTHLY);
      setStartDate(new Date().toISOString().split('T')[0]);
      setEndDate('');
    }
  }, [isOpen]);

  const { mutate: submit, isPending } = useMutation({
    mutationFn: (data: RecurringExpenseCreationData) => createRecurringExpense(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recurringExpenses', subsidiaryId] });
      toast.success(t('recurringExpenses.createSuccess'), t('recurringExpenses.createSuccessMessage'));
      onClose();
    },
    onError: (error: any) => {
      toast.error(
        t('recurringExpenses.createError'),
        error?.response?.data?.message || t('recurringExpenses.createErrorMessage'),
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description || (!isVariableAmount && amount <= 0) || !startDate || !frequency || !category || !expenseRecordType) return;
    submit({
      description,
      amount: isVariableAmount ? 0 : amount,
      isVariableAmount,
      category,
      expenseRecordType,
      frequency,
      startDate,
      endDate: endDate || undefined,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={handleSubmit}>
          <div className="p-6">
            <h3 className="text-lg font-bold text-slate-800">{t('recurringExpenses.modal.addTitle')}</h3>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.description')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  className="mt-1 block w-full border-slate-300 rounded-md shadow-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.amount')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                  <input
                    type="number"
                    step="0.01"
                    min={isVariableAmount ? '0' : '0.01'}
                    value={isVariableAmount ? 0 : (amount || '')}
                    disabled={isVariableAmount}
                    onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                    required={!isVariableAmount}
                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm disabled:bg-slate-100"
                  />
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={isVariableAmount}
                      onChange={(e) => {
                        setIsVariableAmount(e.target.checked);
                        if (e.target.checked) setAmount(0);
                      }}
                    />
                    <span>{t('recurringExpenses.modal.variableAmount')}</span>
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.frequency')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                  <ErpSelect<RecurringExpenseFrequency>
                    value={frequency}
                    onChange={(val) => setFrequency(val)}
                    ariaLabel={t('recurringExpenses.modal.frequency')}
                    size="md"
                    className="mt-1 w-full"
                    options={Object.values(RecurringExpenseFrequency).map((f) => ({
                      value: f,
                      label: t(`recurringExpenses.frequency.${f}`),
                    }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.category')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                  <ErpSelect<ExpenseCategory>
                    value={category}
                    onChange={(val) => setCategory(val)}
                    ariaLabel={t('recurringExpenses.modal.category')}
                    size="md"
                    className="mt-1 w-full"
                    options={Object.values(ExpenseCategory).map((c) => ({
                      value: c,
                      label: t(`expenses.categories.${c}`),
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.type')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                  <ErpSelect<ExpenseType>
                    value={expenseRecordType}
                    onChange={(val) => setExpenseRecordType(val)}
                    ariaLabel={t('recurringExpenses.modal.type')}
                    size="md"
                    className="mt-1 w-full"
                    options={Object.values(ExpenseType).map((t2) => ({
                      value: t2,
                      label: t(`expenses.types.${t2}`),
                    }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.startDate')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">{t('recurringExpenses.modal.endDate')}</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm"
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300">
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 bg-[#c6e911] text-slate-800 rounded-md hover:bg-[#adc40f] disabled:opacity-50"
            >
              {isPending ? '...' : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RecurringExpenseModal;
