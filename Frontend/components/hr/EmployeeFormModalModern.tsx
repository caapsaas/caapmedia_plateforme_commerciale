import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Employee,
  Gender,
  ContractType,
  EmployeeStatus,
  PaymentMethod,
  EmployeeFormData,
  TreasuryAccount,
  AccountType,
} from '../../types';
import { isAxiosError } from 'axios';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import FormInput from '../ui/FormInput';
import FormSelect from '../ui/FormSelect';
import ErpSelect from '../ui/ErpSelect';
import Button from '../ui/Button';
import IconSwap from '../ui/IconSwap';
import CameroonPayrollWidget from './CameroonPayrollWidget';
import DocumentUploadSection from './DocumentUploadSection';
import LeaveManagementSection from './LeaveManagementSection';
import { getTreasuryAccounts } from '../../services/apiFinance/apiTreasury';
import { setEmployeePin } from '../../services/apihr/apiEmployees';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  DollarSign,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Plus,
  Sparkles,
  Trash2,
  Umbrella,
  User,
  X,
} from 'lucide-react';

interface EmployeeFormModalModernProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (employee: EmployeeFormData) => Promise<Employee | void>;
  employee: Employee | null;
}

type FormTab = 'personal' | 'professional' | 'salary' | 'documents' | 'leaves';

interface FormErrors {
  [key: string]: string;
}

const textLimits = {
  firstName: 100,
  lastName: 100,
  email: 150,
  phone: 20,
  address: 0,
  nationality: 50,
  socialSecurityNumber: 50,
  positions: 100,
  department: 100,
  workLocation: 100,
  bankName: 100,
  bankAccountNumber: 50,
};
const textFields = Object.keys(textLimits) as (keyof typeof textLimits)[];
const numericFields = ['bonus', 'numberDependents', 'targetNetSalary'];
const choices: Record<string, string[]> = {
  gender: Object.values(Gender),
  contractType: Object.values(ContractType),
  status: Object.values(EmployeeStatus),
  paymentMethod: Object.values(PaymentMethod),
  situationMatrimony: ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'],
};

const fieldsByTab: Record<FormTab, string[]> = {
  personal: [
    'firstName',
    'lastName',
    'birthDate',
    'gender',
    'email',
    'phone',
    'nationality',
    'socialSecurityNumber',
    'address',
    'situationMatrimony',
    'numberDependents',
  ],
  professional: [
    'positions',
    'department',
    'hireDate',
    'contractType',
    'status',
    'workLocation',
  ],
  salary: [
    'targetNetSalary',
    'baseSalary',
    'bonus',
    'paymentMethod',
    'bankName',
    'bankAccountNumber',
    'indemnities',
  ],
  documents: ['documents'],
  leaves: ['leaveBalance', 'leaveRecords'],
};

const formTabs: FormTab[] = [
  'personal',
  'professional',
  'salary',
  'documents',
  'leaves',
];

const DEPARTMENT_SUGGESTIONS = [
  'Direction Générale',
  'Commercial & Ventes',
  'Production & Atelier',
  'Finance & Comptabilité',
  'Achats & Stock',
  'Ressources Humaines',
  'Secrétariat',
  'Maintenance',
];

const NATIONALITY_SUGGESTIONS = [
  'Camerounaise',
  'Gabonaise',
  'Congolaise',
  'Ivoirienne',
  'Française',
];

const SALARY_PRESETS = [75000, 150000, 250000, 450000, 750000];

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function computeAge(birthDate: string): number | null {
  if (!isValidDate(birthDate)) return null;
  const [year, month, day] = birthDate.split('-').map(Number);
  const today = new Date();
  const birthday = month * 100 + day;
  const todayMonthDay = (today.getMonth() + 1) * 100 + today.getDate();
  return today.getFullYear() - year - Number(todayMonthDay < birthday);
}

const EmployeeFormModalModern: React.FC<EmployeeFormModalModernProps> = ({
  isOpen,
  onClose,
  onSave,
  employee,
}) => {
  const { t, formatCurrency } = useI18n();
  const { subsidiary } = useAuth();
  const bodyScrollRef = useRef<HTMLDivElement>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [maxReachedStep, setMaxReachedStep] = useState(0);
  const [stepBlockedNotice, setStepBlockedNotice] = useState('');

  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinSavedMsg, setPinSavedMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [treasuryAccounts, setTreasuryAccounts] = useState<TreasuryAccount[]>([]);

  const initialFormState = {
    lastName: '',
    firstName: '',
    birthDate: '',
    gender: Gender.MALE,
    address: '',
    phone: '',
    email: '',
    nationality: 'Camerounaise',
    socialSecurityNumber: '',
    positions: '',
    department: '',
    hireDate: new Date().toISOString().split('T')[0],
    contractType: ContractType.CDI,
    status: EmployeeStatus.ACTIVE,
    managerId: null,
    workLocation: subsidiary?.subsidiaryName || subsidiary?.name || '',
    baseSalary: 0,
    bonus: 0,
    targetNetSalary: 0,
    salaryInputMode: 'NET' as 'NET' | 'BASE',
    benefits: [],
    lastSalaryAdjustmentDate: null,
    paymentMethod: PaymentMethod.BANK_TRANSFER,
    bankName: '',
    bankAccountNumber: '',
    allowances: 0,
    indemnities: [],
    documents: { contract: null, idCard: null, workPermit: null, diplomas: [] },
    leaveBalance: {
      annual: 18,
      sick: 10,
      personal: 3,
      maternity: 0,
      paternity: 0,
      other: 0,
      unpaid: 0,
    },
    leaveRecords: [],
    numberDependents: 0,
    situationMatrimony: 'SINGLE',
    cnpsNumber: '',
    categoryCodeCNPS: 'B',
    taxIdNTif: '',
  };

  const [formData, setFormData] = useState<any>(initialFormState);
  const [newIndemnitiesForm, setNewIndemnitiesForm] = useState({
    type: '',
    amount: 0,
  });

  const indemnitiesOptions = [
    { value: 'housing', label: 'Indemnité de logement' },
    { value: 'transport', label: 'Indemnité de transport' },
    { value: 'meals', label: 'Indemnité de panier / repas' },
    { value: 'family', label: 'Allocations familiales' },
    { value: 'representation', label: 'Indemnité de représentation' },
    { value: 'health_insurance', label: 'Mutuelle / Assurance santé' },
    { value: 'mobile_allowance', label: 'Allocation téléphone' },
    { value: 'internet_allowance', label: 'Allocation internet' },
    { value: 'other', label: 'Autre indemnité' },
  ];

  useEffect(() => {
    if (employee) {
      setFormData({
        ...initialFormState,
        ...employee,
        salaryInputMode: employee.salaryInputMode ?? 'BASE',
        birthDate: employee.birthDate
          ? new Date(employee.birthDate).toISOString().split('T')[0]
          : '',
        hireDate: employee.hireDate
          ? new Date(employee.hireDate).toISOString().split('T')[0]
          : '',
        bankName: employee.bankName || '',
        bankAccountNumber: employee.bankAccountNumber || '',
        indemnities: Array.isArray(employee.indemnities)
          ? employee.indemnities
          : [],
        documents: {
          contract: employee.documents?.contract || null,
          idCard: employee.documents?.idCard || null,
          workPermit: employee.documents?.workPermit || null,
          diplomas: Array.isArray(employee.documents?.diplomas)
            ? employee.documents.diplomas
            : [],
        },
        leaveBalance: {
          annual: employee.leaveBalance?.annual ?? 18,
          sick: employee.leaveBalance?.sick ?? 10,
          personal: employee.leaveBalance?.personal ?? 3,
          maternity: employee.leaveBalance?.maternity ?? 0,
          paternity: employee.leaveBalance?.paternity ?? 0,
          other: employee.leaveBalance?.other ?? 0,
          unpaid: employee.leaveBalance?.unpaid ?? 0,
        },
        leaveRecords: Array.isArray(employee.leaveRecords)
          ? employee.leaveRecords
          : [],
      });
      setMaxReachedStep(formTabs.length - 1);
    } else {
      setFormData({
        ...initialFormState,
        workLocation: subsidiary?.subsidiaryName || subsidiary?.name || '',
      });
      setMaxReachedStep(0);
    }
    setStepIndex(0);
    setStepBlockedNotice('');
    setPinInput('');
    setShowPin(false);
    setPinSavedMsg('');
    setErrors({});
    setSubmitError('');
    setNewIndemnitiesForm({ type: '', amount: 0 });
  }, [employee, isOpen]);

  useEffect(() => {
    const loadTreasuryAccounts = async () => {
      try {
        if (subsidiary?.id) {
          const accounts = await getTreasuryAccounts(subsidiary.id);
          setTreasuryAccounts(
            accounts.filter((acc) => acc.accountType === AccountType.BANQUE),
          );
        }
      } catch {
        // Non-bloquant
      }
    };
    if (isOpen) loadTreasuryAccounts();
  }, [isOpen, subsidiary]);

  const activeTab = formTabs[stepIndex];
  const message = (key: string, params?: Record<string, number>) =>
    t('hr.employee.validation.' + key, params);

  const validateFields = (allowedFields?: string[]) => {
    const fieldErrors: FormErrors = {};
    const check = (field: string) =>
      !allowedFields || allowedFields.includes(field);

    for (const field of textFields) {
      if (!check(field)) continue;
      if (
        (field === 'bankName' || field === 'bankAccountNumber') &&
        formData.paymentMethod !== PaymentMethod.BANK_TRANSFER
      ) {
        continue;
      }
      const value = formData[field]?.trim() ?? '';
      const limit = textLimits[field];
      if (!value) fieldErrors[field] = message('required');
      else if (limit && value.length > limit)
        fieldErrors[field] = message('maxLength', { max: limit });
      else if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        fieldErrors[field] = message('email');
      } else if (
        field === 'phone' &&
        (!/^\+?[0-9\s\-()]{7,20}$/.test(value) ||
          value.replace(/\D/g, '').length < 7)
      ) {
        fieldErrors[field] = message('phone');
      }
    }

    for (const [field, values] of Object.entries(choices)) {
      if (!check(field)) continue;
      if (field === 'situationMatrimony' && !formData[field]) continue;
      if (!values.includes(formData[field])) {
        fieldErrors[field] = message('selection');
      }
    }

    const { birthDate, hireDate } = formData;
    if (check('birthDate')) {
      if (!isValidDate(birthDate)) {
        fieldErrors.birthDate = message(birthDate ? 'date' : 'required');
      } else {
        const age = computeAge(birthDate);
        if (age !== null && age < 16) fieldErrors.birthDate = message('age');
      }
    }
    if (check('hireDate')) {
      if (!isValidDate(hireDate)) {
        fieldErrors.hireDate = message(hireDate ? 'date' : 'required');
      } else if (isValidDate(birthDate) && hireDate <= birthDate) {
        fieldErrors.hireDate = message('hireDate');
      }
    }

    for (const field of [...numericFields, 'baseSalary']) {
      if (!check(field)) continue;
      if (field === 'targetNetSalary' && formData.salaryInputMode !== 'NET')
        continue;
      if (field === 'baseSalary' && formData.salaryInputMode === 'NET') continue;
      const value = Number(formData[field] ?? 0);
      if (field === 'numberDependents') {
        if (!Number.isInteger(value) || value < 0 || value > 2147483647) {
          fieldErrors[field] = message('dependents');
        }
      } else if (!Number.isFinite(value) || value < 0 || value > 9999999999999.99) {
        fieldErrors[field] = message('amount');
      } else if (
        (field === 'targetNetSalary' || field === 'baseSalary') &&
        value <= 0
      ) {
        fieldErrors[field] = message('netSalary');
      }
    }

    if (
      check('indemnities') &&
      (newIndemnitiesForm.type || newIndemnitiesForm.amount)
    ) {
      fieldErrors.indemnities = message(
        newIndemnitiesForm.type && newIndemnitiesForm.amount > 0
          ? 'pendingIndemnity'
          : 'invalidIndemnity',
      );
    }

    return fieldErrors;
  };

  const validateStep = (idx: number): boolean => {
    const tab = formTabs[idx];
    const stepFields = fieldsByTab[tab];
    const stepErrors = validateFields(stepFields);
    if (Object.keys(stepErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...stepErrors }));
      setStepBlockedNotice(
        `Étape bloquée : complétez les ${Object.keys(stepErrors).length} champ(s) obligatoire(s) ou corrigez les erreurs indiquées.`,
      );
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }
    setStepBlockedNotice('');
    return true;
  };

  const handleNextStep = () => {
    if (!validateStep(stepIndex)) return;
    const next = Math.min(formTabs.length - 1, stepIndex + 1);
    setStepIndex(next);
    setMaxReachedStep((prev) => Math.max(prev, next));
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrevStep = () => {
    setStepBlockedNotice('');
    setStepIndex((prev) => Math.max(0, prev - 1));
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToStep = (targetIdx: number) => {
    if (targetIdx === stepIndex) return;
    if (targetIdx < stepIndex) {
      setStepBlockedNotice('');
      setStepIndex(targetIdx);
      return;
    }
    // Verrouillage strict : impossible de sauter devant sans valider toutes les étapes intermédiaires
    for (let i = stepIndex; i < targetIdx; i += 1) {
      if (!validateStep(i)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(targetIdx);
    setMaxReachedStep((prev) => Math.max(prev, targetIdx));
  };

  const handleChange = (e: {
    target: { name?: string; value: string; validity?: { badInput?: boolean } };
  }) => {
    const name = e.target.name ?? '';
    const { value, validity } = e.target;
    const actualValue =
      numericFields.includes(name) && validity?.badInput ? NaN : value;
    setFormData((prev: any) => ({
      ...prev,
      [name]: actualValue,
      ...(name === 'targetNetSalary' ? { salaryInputMode: 'NET' } : {}),
      ...(name === 'baseSalary' ? { salaryInputMode: 'BASE' } : {}),
    }));
    setStepBlockedNotice('');
    setErrors((prev) => {
      const next = { ...prev };
      delete next[name];
      if (name === 'birthDate') delete next.hireDate;
      if (name === 'paymentMethod') {
        delete next.bankName;
        delete next.bankAccountNumber;
      }
      return next;
    });
  };

  const showSaveError = (error: unknown) => {
    let key = 'saveFailed';
    const fieldErrors: FormErrors = {};
    if (isAxiosError<{ message?: string | string[] }>(error)) {
      const status = error.response?.status;
      const detail = error.response?.data?.message;
      if (status === 401) key = 'sessionExpired';
      else if (status === 403) key = 'forbidden';
      else if (!error.response) key = 'network';
      else if (error.config?.url?.endsWith('/upload-documents')) {
        key = 'uploadFailed';
        fieldErrors.documents = message('uploadFailed');
      } else if (
        status === 409 &&
        (!employee || (typeof detail === 'string' && /email/i.test(detail)))
      ) {
        key = 'reviewFields';
        fieldErrors.email = message('duplicateEmail');
      } else if (status === 400) {
        key = 'invalidData';
        if (Array.isArray(detail)) {
          for (const issue of detail) {
            if (typeof issue !== 'string') continue;
            const field = issue.split(/[.: ]/, 1)[0];
            if (formTabs.some((tab) => fieldsByTab[tab].includes(field))) {
              fieldErrors[field] = message('invalidField');
            }
          }
        }
      }
    }
    setErrors(fieldErrors);
    const errTabIdx = formTabs.findIndex((tab) =>
      fieldsByTab[tab].some((field) => fieldErrors[field]),
    );
    if (errTabIdx >= 0) setStepIndex(errTabIdx);
    setSubmitError(message(key));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (stepIndex < formTabs.length - 1) {
      handleNextStep();
      return;
    }

    setSubmitError('');
    const allErrors = validateFields();
    if (Object.keys(allErrors).length > 0) {
      setErrors(allErrors);
      const firstErrIdx = formTabs.findIndex((tab) =>
        fieldsByTab[tab].some((field) => allErrors[field]),
      );
      if (firstErrIdx >= 0) setStepIndex(firstErrIdx);
      setStepBlockedNotice(
        'Certains champs obligatoires des étapes précédentes doivent être renseignés.',
      );
      return;
    }

    setIsLoading(true);
    try {
      const dataToSave = {
        ...formData,
        ...Object.fromEntries(
          textFields.map((field) => [field, formData[field]?.trim() ?? '']),
        ),
        bonus: Number(formData.bonus ?? 0),
        baseSalary: Number(formData.baseSalary ?? 0),
        targetNetSalary:
          formData.salaryInputMode === 'NET'
            ? Number(formData.targetNetSalary)
            : undefined,
        numberDependents: Number(formData.numberDependents ?? 0),
        situationMatrimony: formData.situationMatrimony || undefined,
        documents: {
          contract: formData.documents?.contract || null,
          idCard: formData.documents?.idCard || null,
          workPermit: formData.documents?.workPermit || null,
          diplomas: Array.isArray(formData.documents?.diplomas)
            ? formData.documents.diplomas
            : [],
        },
        leaveBalance: {
          annual: formData.leaveBalance?.annual ?? 0,
          sick: formData.leaveBalance?.sick ?? 0,
          personal: formData.leaveBalance?.personal ?? 0,
          maternity: formData.leaveBalance?.maternity ?? 0,
          paternity: formData.leaveBalance?.paternity ?? 0,
          other: formData.leaveBalance?.other ?? 0,
          unpaid: formData.leaveBalance?.unpaid ?? 0,
        },
        leaveRecords: Array.isArray(formData.leaveRecords)
          ? formData.leaveRecords
          : [],
      };

      const saved = await onSave(dataToSave);
      const savedId = (saved as Employee | undefined)?.id ?? employee?.id;
      if (savedId && /^\d{4,8}$/.test(pinInput.trim())) {
        await setEmployeePin(savedId, pinInput.trim());
      }
    } catch (error) {
      showSaveError(error);
    } finally {
      setIsLoading(false);
    }
  };

  const age = useMemo(() => computeAge(formData.birthDate), [formData.birthDate]);
  const totalIndemnities = useMemo(
    () =>
      ((formData.indemnities || []) as any[]).reduce(
        (sum, ind) => sum + (Number(ind.amount) || 0),
        0,
      ),
    [formData.indemnities],
  );
  const effectiveSalaryPreview =
    formData.salaryInputMode === 'NET'
      ? Number(formData.targetNetSalary || 0)
      : Number(formData.baseSalary || 0);

  if (!isOpen) return null;

  const stepsMeta: {
    key: FormTab;
    shortTitle: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      key: 'personal',
      shortTitle: 'Identité',
      subtitle: 'État civil & contact',
      icon: User,
    },
    {
      key: 'professional',
      shortTitle: 'Poste & PIN',
      subtitle: 'Contrat, CNPS & sécurité',
      icon: Briefcase,
    },
    {
      key: 'salary',
      shortTitle: 'Rémunération',
      subtitle: 'Salaire, indemnités & RIB',
      icon: DollarSign,
    },
    {
      key: 'documents',
      shortTitle: 'Dossier RH',
      subtitle: 'Pièces & justificatifs',
      icon: FileText,
    },
    {
      key: 'leaves',
      shortTitle: 'Congés & Bilan',
      subtitle: 'Droits & confirmation',
      icon: Umbrella,
    },
  ];

  const fullName =
    `${formData.firstName || ''} ${formData.lastName || ''}`.trim() ||
    (employee ? `${employee.firstName} ${employee.lastName}` : 'Nouveau collaborateur');

  const generateRandomPin = () => {
    const val = String(Math.floor(1000 + Math.random() * 9000));
    setPinInput(val);
    setShowPin(true);
  };

  return (
    <div
      className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-white border-b border-[var(--border)] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900 truncate">
            {employee ? `${t('hr.editEmployee')} — ${fullName}` : t('hr.addEmployee')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Fermer"
            className="h-8 w-8 rounded-[var(--radius-sm)] text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper horizontal bloquant */}
        <div className="px-5 py-3 bg-slate-50 border-b border-[var(--border)] overflow-x-auto">
          <div className="grid grid-cols-5 gap-2 min-w-[640px]">
            {stepsMeta.map((step, idx) => {
              const StepIcon = step.icon;
              const isCurrent = idx === stepIndex;
              const isCompleted = idx < stepIndex || (employee && idx < maxReachedStep);
              const isLocked = !employee && idx > maxReachedStep + 1;
              const hasStepErrors = fieldsByTab[step.key].some((f) => !!errors[f]);
              return (
                <button
                  key={step.key}
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleJumpToStep(idx)}
                  className={`group text-left rounded-[var(--radius-md)] px-3 py-2 border transition-[background-color,border-color] flex items-center gap-2.5 ${
                    isCurrent
                      ? 'bg-white border-[var(--brand)] shadow-2xs'
                      : hasStepErrors
                        ? 'bg-red-50/70 border-red-200 text-red-800'
                        : isLocked
                          ? 'bg-slate-100/60 border-slate-200 opacity-55 cursor-not-allowed'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span
                    className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                      isCurrent
                        ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                        : hasStepErrors
                          ? 'bg-red-600 text-white'
                          : isCompleted
                            ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[#D9F19C]'
                            : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {isCompleted && !isCurrent && !hasStepErrors ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <StepIcon className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {idx + 1}. {step.shortTitle}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {step.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          {/* Barre de progression fine */}
          <div className="mt-2.5 h-1 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-[var(--brand)] transition-[width] duration-300"
              style={{
                width: `${Math.round(((stepIndex + 1) / formTabs.length) * 100)}%`,
              }}
            />
          </div>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          {/* Bandeau d'erreur bloquant */}
          {(stepBlockedNotice || submitError) && (
            <div
              role="alert"
              className="mx-6 mt-4 rounded-[var(--radius-md)] border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {submitError || stepBlockedNotice}
                </p>
                <p className="text-[11px] text-red-700 mt-0.5">
                  Les champs obligatoires marqués d’un astérisque rouge (*) doivent être valides pour passer à l’étape suivante.
                </p>
              </div>
            </div>
          )}

          {/* Contenu de l'étape active */}
          <div ref={bodyScrollRef} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {/* ÉTAPE 1 : IDENTITÉ & CONTACT */}
            {activeTab === 'personal' && (
              <div className="space-y-5">
                <div className="rounded-[var(--radius-md)] border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Identité civile
                    </h3>
                    {age !== null && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium tabular-nums ${
                          age < 16
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {age} ans {age < 16 ? '· Âge minimum 16 ans requis' : ''}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput
                      label={t('configuration.form.firstName')}
                      name="firstName"
                      value={formData.firstName ?? ''}
                      onChange={handleChange}
                      error={errors.firstName}
                      placeholder="Ex: Jean-Marc"
                      required
                    />
                    <FormInput
                      label={t('configuration.form.lastName')}
                      name="lastName"
                      value={formData.lastName ?? ''}
                      onChange={handleChange}
                      error={errors.lastName}
                      placeholder="Ex: Ndongo"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormInput
                      label={t('configuration.form.birthDate')}
                      name="birthDate"
                      type="date"
                      value={formData.birthDate ?? ''}
                      onChange={handleChange}
                      error={errors.birthDate}
                      required
                    />
                    <FormSelect
                      label={t('configuration.form.gender')}
                      name="gender"
                      value={formData.gender ?? ''}
                      onChange={handleChange}
                      error={errors.gender}
                      required
                      options={Object.entries(Gender).map(([, v]) => ({
                        value: v,
                        label: t(`hr.gender.${v}`),
                      }))}
                    />
                    <FormSelect
                      label={t('hr.maritalStatus')}
                      name="situationMatrimony"
                      value={formData.situationMatrimony ?? ''}
                      onChange={handleChange}
                      error={errors.situationMatrimony}
                      options={[
                        { value: 'SINGLE', label: t('hr.maritalStatusOptions.SINGLE') },
                        { value: 'MARRIED', label: t('hr.maritalStatusOptions.MARRIED') },
                        { value: 'DIVORCED', label: t('hr.maritalStatusOptions.DIVORCED') },
                        { value: 'WIDOWED', label: t('hr.maritalStatusOptions.WIDOWED') },
                      ]}
                    />
                  </div>
                </div>

                <div className="rounded-[var(--radius-md)] border border-slate-200 bg-white p-4 space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Coordonnées & rattachement administratif
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput
                      label={t('configuration.form.email')}
                      name="email"
                      type="email"
                      value={formData.email ?? ''}
                      onChange={handleChange}
                      error={errors.email}
                      helperText="Permet la liaison automatique au compte utilisateur & espace RH"
                      placeholder="prenom.nom@caap.cm"
                      required
                    />
                    <FormInput
                      label={t('configuration.form.phone')}
                      name="phone"
                      type="tel"
                      value={formData.phone ?? ''}
                      onChange={handleChange}
                      error={errors.phone}
                      placeholder="+237 6XX XXX XXX"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <FormInput
                        label={t('configuration.form.nationality')}
                        name="nationality"
                        value={formData.nationality ?? ''}
                        onChange={handleChange}
                        error={errors.nationality}
                        required
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {NATIONALITY_SUGGESTIONS.map((nat) => (
                          <button
                            key={nat}
                            type="button"
                            onClick={() =>
                              setFormData((p: any) => ({ ...p, nationality: nat }))
                            }
                            className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                              formData.nationality === nat
                                ? 'bg-[var(--brand-soft)] border-[#D9F19C] text-[var(--brand-text)] font-semibold'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {nat}
                          </button>
                        ))}
                      </div>
                    </div>
                    <FormInput
                      label={t('configuration.form.ssn')}
                      name="socialSecurityNumber"
                      value={formData.socialSecurityNumber ?? ''}
                      onChange={handleChange}
                      error={errors.socialSecurityNumber}
                      placeholder="N° CNI / Passeport ou Immatriculation"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2">
                      <FormInput
                        label={t('configuration.form.address')}
                        name="address"
                        value={formData.address ?? ''}
                        onChange={handleChange}
                        error={errors.address}
                        placeholder="Quartier, ville (ex: Akwa, Douala)"
                        required
                      />
                    </div>
                    <FormInput
                      label={t('hr.numberDependents')}
                      name="numberDependents"
                      type="number"
                      value={
                        Number.isNaN(formData.numberDependents)
                          ? ''
                          : formData.numberDependents ?? ''
                      }
                      onChange={handleChange}
                      error={errors.numberDependents}
                      helperText="Utilisé pour parts fiscales IRPP"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ÉTAPE 2 : POSTE, CONTRAT, CNPS & SÉCURITÉ */}
            {activeTab === 'professional' && (
              <div className="space-y-5">
                <div className="rounded-[var(--radius-md)] border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Affectation & fonction
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      {formData.contractType === ContractType.CDI
                        ? 'CDI · Période essai légale 3–6 mois'
                        : formData.contractType === ContractType.CDD
                          ? 'CDD · Durée déterminée'
                          : formData.contractType === ContractType.INTERNSHIP
                            ? 'Stage académique / pré-embauche'
                            : 'Prestataire externe'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormInput
                      label={t('configuration.form.position')}
                      name="positions"
                      value={formData.positions ?? ''}
                      onChange={handleChange}
                      error={errors.positions}
                      placeholder="Ex: Conducteur Offset, Commercial Terrain..."
                      required
                    />
                    <div>
                      <FormInput
                        label={t('configuration.form.department')}
                        name="department"
                        value={formData.department ?? ''}
                        onChange={handleChange}
                        error={errors.department}
                        placeholder="Sélectionnez ou saisissez"
                        required
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {DEPARTMENT_SUGGESTIONS.map((dept) => (
                          <button
                            key={dept}
                            type="button"
                            onClick={() => {
                              setFormData((p: any) => ({ ...p, department: dept }));
                              setErrors((prev) => {
                                const n = { ...prev };
                                delete n.department;
                                return n;
                              });
                            }}
                            className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                              formData.department === dept
                                ? 'bg-[var(--brand-soft)] border-[#D9F19C] text-[var(--brand-text)] font-semibold'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {dept}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormInput
                      label={t('configuration.form.hireDate')}
                      name="hireDate"
                      type="date"
                      value={formData.hireDate ?? ''}
                      onChange={handleChange}
                      error={errors.hireDate}
                      required
                    />
                    <FormSelect
                      label={t('configuration.form.contractType')}
                      name="contractType"
                      value={formData.contractType ?? ''}
                      onChange={handleChange}
                      error={errors.contractType}
                      required
                      options={Object.entries(ContractType).map(([, v]) => ({
                        value: v,
                        label: t(`hr.contractType.${v}`),
                      }))}
                    />
                    <FormSelect
                      label={t('configuration.form.employeeStatus')}
                      name="status"
                      value={formData.status ?? ''}
                      onChange={handleChange}
                      error={errors.status}
                      required
                      options={Object.entries(EmployeeStatus).map(([, v]) => ({
                        value: v,
                        label: t(`hr.employeeStatus.${v}`),
                      }))}
                    />
                  </div>

                  <div>
                    <FormInput
                      label={t('configuration.form.workLocation')}
                      name="workLocation"
                      value={formData.workLocation ?? ''}
                      onChange={handleChange}
                      error={errors.workLocation}
                      required
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[
                        subsidiary?.subsidiaryName || 'Siège Douala',
                        'Agence Yaoundé',
                        'Atelier de Production',
                        'Terrain / Hybride',
                      ].map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => {
                            setFormData((p: any) => ({ ...p, workLocation: loc }));
                            setErrors((prev) => {
                              const n = { ...prev };
                              delete n.workLocation;
                              return n;
                            });
                          }}
                          className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                            formData.workLocation === loc
                              ? 'bg-[var(--brand-soft)] border-[#D9F19C] text-[var(--brand-text)] font-semibold'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-[var(--radius-md)] border border-slate-200 bg-white p-4 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Conformité CNPS & DGI Cameroun
                    </h3>
                    <FormInput
                      label="Numéro CNPS"
                      name="cnpsNumber"
                      value={formData.cnpsNumber ?? ''}
                      onChange={handleChange}
                      placeholder="Ex: 321-0123456-A"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FormSelect
                        label="Catégorie CNPS"
                        name="categoryCodeCNPS"
                        value={formData.categoryCodeCNPS ?? ''}
                        onChange={handleChange}
                        options={[
                          { value: 'A', label: 'A — Ouvriers & apprentis' },
                          { value: 'B', label: 'B — Employés & maîtrise' },
                          { value: 'C', label: 'C — Cadres' },
                          { value: 'D', label: 'D — Assimilés' },
                        ]}
                      />
                      <FormInput
                        label="NIU / Identifiant Fiscal"
                        name="taxIdNTif"
                        value={formData.taxIdNTif ?? ''}
                        onChange={handleChange}
                        placeholder="P012345678901A"
                      />
                    </div>
                  </div>

                  <div className="rounded-[var(--radius-md)] border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-slate-500" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                          PIN de pointage sécurisé
                        </h3>
                      </div>
                      {pinSavedMsg && (
                        <span className="text-xs font-semibold text-emerald-700">
                          {pinSavedMsg}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {employee?.hasPin
                        ? 'Un code PIN est déjà actif. Saisissez 4–8 chiffres uniquement pour le modifier.'
                        : 'Optionnel si le pointage PIN est désactivé sur la filiale, recommandé pour sécuriser le badge QR.'}
                    </p>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showPin ? 'text' : 'password'}
                          inputMode="numeric"
                          maxLength={8}
                          value={pinInput}
                          onChange={(e) =>
                            setPinInput(
                              e.target.value.replace(/\D/g, '').slice(0, 8),
                            )
                          }
                          placeholder="PIN (4 à 8 chiffres)"
                          className="h-9 w-full rounded-[var(--radius-md)] border border-slate-300 bg-white pl-3 pr-9 text-sm tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin((v) => !v)}
                          aria-label={showPin ? 'Masquer PIN' : 'Afficher PIN'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          <IconSwap
                            activeKey={showPin ? 'hide' : 'show'}
                            icons={{
                              show: <Eye className="w-4 h-4" />,
                              hide: <EyeOff className="w-4 h-4" />,
                            }}
                          />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={generateRandomPin}
                        className="h-9 px-3 rounded-[var(--radius-md)] border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Générer
                      </button>
                      {employee?.id && (
                        <button
                          type="button"
                          disabled={!/^\d{4,8}$/.test(pinInput)}
                          onClick={async () => {
                            try {
                              await setEmployeePin(employee.id, pinInput);
                              setPinSavedMsg('PIN enregistré');
                              setPinInput('');
                            } catch {
                              setSubmitError('Impossible de mettre à jour le PIN.');
                            }
                          }}
                          className="h-9 rounded-[var(--radius-md)] bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-foreground)] hover:brightness-95 disabled:opacity-40"
                        >
                          Appliquer
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ÉTAPE 3 : RÉMUNÉRATION, INDEMNITÉS & MODE DE PAIEMENT */}
            {activeTab === 'salary' && (
              <div className="space-y-5">
                <div className="rounded-[var(--radius-md)] border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Structure salariale
                    </h3>
                    <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p: any) => ({
                            ...p,
                            salaryInputMode: 'NET',
                          }))
                        }
                        className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                          formData.salaryInputMode === 'NET'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Net cible souhaité
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p: any) => ({
                            ...p,
                            salaryInputMode: 'BASE',
                          }))
                        }
                        className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                          formData.salaryInputMode === 'BASE'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Salaire de base brut
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {formData.salaryInputMode === 'NET' ? (
                      <div>
                        <FormInput
                          label="Salaire net mensuel cible (FCFA)"
                          name="targetNetSalary"
                          type="number"
                          value={
                            Number.isNaN(formData.targetNetSalary)
                              ? ''
                              : formData.targetNetSalary ?? ''
                          }
                          onChange={handleChange}
                          error={errors.targetNetSalary}
                          helperText="Le moteur calcule automatiquement le brut correspondant"
                          required
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {SALARY_PRESETS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => {
                                setFormData((p: any) => ({
                                  ...p,
                                  targetNetSalary: amt,
                                  salaryInputMode: 'NET',
                                }));
                                setErrors((prev) => {
                                  const n = { ...prev };
                                  delete n.targetNetSalary;
                                  return n;
                                });
                              }}
                              className="px-2 py-0.5 rounded-full text-[11px] tabular-nums bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              {amt.toLocaleString('fr-FR')}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <FormInput
                          label="Salaire de base brut mensuel (FCFA)"
                          name="baseSalary"
                          type="number"
                          value={
                            Number.isNaN(formData.baseSalary)
                              ? ''
                              : formData.baseSalary ?? ''
                          }
                          onChange={handleChange}
                          error={errors.baseSalary}
                          helperText="Avant primes, heures sup. et retenues légales"
                          required
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {SALARY_PRESETS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => {
                                setFormData((p: any) => ({
                                  ...p,
                                  baseSalary: amt,
                                  salaryInputMode: 'BASE',
                                }));
                                setErrors((prev) => {
                                  const n = { ...prev };
                                  delete n.baseSalary;
                                  return n;
                                });
                              }}
                              className="px-2 py-0.5 rounded-full text-[11px] tabular-nums bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              {amt.toLocaleString('fr-FR')}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <FormInput
                      label={t('hr.form.salarySection.bonus')}
                      name="bonus"
                      type="number"
                      value={
                        Number.isNaN(formData.bonus) ? '' : formData.bonus ?? ''
                      }
                      onChange={handleChange}
                      error={errors.bonus}
                      helperText={t('hr.form.salarySection.bonusHelper')}
                    />
                  </div>
                </div>

                {/* Indemnités et Primes fixes */}
                <div className="p-4 border border-slate-200 rounded-[var(--radius-md)] bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                        Indemnités & avantages mensuels
                      </h3>
                      <p className="text-xs text-slate-500">
                        Transport, logement, panier repas, représentation…
                      </p>
                    </div>
                    {totalIndemnities > 0 && (
                      <span className="text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full tabular-nums">
                        Total : {formatCurrency(totalIndemnities)}
                      </span>
                    )}
                  </div>

                  {(formData.indemnities || []).length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(formData.indemnities || []).map(
                        (indemnity: any, index: number) => {
                          const indemLabel =
                            indemnitiesOptions.find(
                              (opt) => opt.value === indemnity.type,
                            )?.label || indemnity.type;
                          return (
                            <div
                              key={index}
                              className="px-3 py-2 bg-slate-50 rounded-[var(--radius-sm)] border border-slate-200 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 truncate">
                                  {indemLabel}
                                </p>
                                <p className="text-slate-700 font-semibold tabular-nums">
                                  {formatCurrency(Number(indemnity.amount || 0))}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setFormData({
                                    ...formData,
                                    indemnities: (
                                      formData.indemnities || []
                                    ).filter((_: any, i: number) => i !== index),
                                  });
                                }}
                                className="h-8 w-8 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center shrink-0 transition-colors"
                                title="Supprimer l'indemnité"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        },
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 items-center">
                    <ErpSelect
                      ariaLabel="Type d'indemnité / avantage"
                      value={newIndemnitiesForm.type}
                      onChange={(val) =>
                        setNewIndemnitiesForm({ ...newIndemnitiesForm, type: val })
                      }
                      placeholder="Type d'indemnité"
                      options={[
                        { value: '', label: 'Choisir une indemnité...' },
                        ...indemnitiesOptions,
                      ]}
                      size="md"
                      className="flex-1 min-w-48"
                    />
                    <input
                      type="number"
                      value={newIndemnitiesForm.amount || ''}
                      onChange={(e) =>
                        setNewIndemnitiesForm({
                          ...newIndemnitiesForm,
                          amount: Number(e.target.value),
                        })
                      }
                      placeholder="Montant FCFA"
                      min="0"
                      className="h-9 w-36 px-3 border border-slate-300 rounded-[var(--radius-md)] text-sm tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          newIndemnitiesForm.type &&
                          Number.isFinite(newIndemnitiesForm.amount) &&
                          newIndemnitiesForm.amount > 0
                        ) {
                          setFormData({
                            ...formData,
                            indemnities: [
                              ...(formData.indemnities || []),
                              {
                                type: newIndemnitiesForm.type,
                                amount: newIndemnitiesForm.amount,
                              },
                            ],
                          });
                          setNewIndemnitiesForm({ type: '', amount: 0 });
                          setErrors((prev) => ({ ...prev, indemnities: '' }));
                        } else {
                          setErrors((prev) => ({
                            ...prev,
                            indemnities: message('invalidIndemnity'),
                          }));
                        }
                      }}
                      className="h-9 px-3.5 rounded-[var(--radius-md)] bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold hover:brightness-95 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Ajouter
                    </button>
                  </div>
                  {errors.indemnities && (
                    <p className="text-xs text-red-700">{errors.indemnities}</p>
                  )}
                </div>

                {/* Mode de versement */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  <div className="p-4 border border-slate-200 rounded-[var(--radius-md)] bg-white space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Canal de paiement du salaire
                    </h3>
                    <FormSelect
                      label={t('hr.form.salarySection.paymentMethod')}
                      name="paymentMethod"
                      value={formData.paymentMethod ?? ''}
                      onChange={handleChange}
                      error={errors.paymentMethod}
                      required
                      options={Object.entries(PaymentMethod).map(([, v]) => ({
                        value: v,
                        label: t(`hr.paymentMethod.${v}`),
                      }))}
                    />
                    {formData.paymentMethod === PaymentMethod.BANK_TRANSFER && (
                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        {treasuryAccounts.length > 0 && (
                          <ErpSelect
                            label="Banque d'entreprise liée"
                            value={
                              treasuryAccounts.find(
                                (a) => a.accountName === formData.bankName,
                              )?.id ?? ''
                            }
                            onChange={(val) => {
                              const acc = treasuryAccounts.find(
                                (a) => a.id === val,
                              );
                              setFormData((prev: any) => ({
                                ...prev,
                                bankName: acc?.accountName ?? '',
                              }));
                            }}
                            placeholder="Choisir ou saisir librement ci-dessous"
                            options={[
                              { value: '', label: 'Saisie manuelle' },
                              ...treasuryAccounts.map((acc) => ({
                                value: acc.id,
                                label: `${acc.accountName} ${acc.accountNumber ? `(${acc.accountNumber})` : ''}`,
                              })),
                            ]}
                            size="md"
                            className="w-full"
                          />
                        )}
                        <FormInput
                          label={t('hr.bankName')}
                          name="bankName"
                          value={formData.bankName ?? ''}
                          onChange={handleChange}
                          error={errors.bankName}
                          placeholder="Ex: UBA Cameroun, Afriland First Bank..."
                          required
                        />
                        <FormInput
                          label={t('hr.bankAccountNumber')}
                          name="bankAccountNumber"
                          value={formData.bankAccountNumber ?? ''}
                          onChange={handleChange}
                          error={errors.bankAccountNumber}
                          placeholder="RIB / IBAN complet"
                          required
                        />
                      </div>
                    )}
                  </div>

                  <CameroonPayrollWidget
                    netSalary={effectiveSalaryPreview}
                    bonus={Number(formData.bonus ?? 0) || 0}
                    numberDependents={Number(formData.numberDependents ?? 0) || 0}
                  />
                </div>
              </div>
            )}

            {/* ÉTAPE 4 : DOSSIER & DOCUMENTS */}
            {activeTab === 'documents' && (
              <div className="space-y-4">
                <div className="rounded-[var(--radius-md)] border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
                  Joignez les pièces justificatives du dossier salarié (Contrat signé, CNI / Passeport, Permis de travail, Diplômes). Étape facultative si les originaux sont en cours de remise.
                </div>
                <DocumentUploadSection
                  documents={formData.documents}
                  onUpdate={(documents: any) =>
                    setFormData((prev: any) => ({ ...prev, documents }))
                  }
                />
              </div>
            )}

            {/* ÉTAPE 5 : CONGÉS & BILAN AVANT CRÉATION */}
            {activeTab === 'leaves' && (
              <div className="space-y-5">
                <LeaveManagementSection
                  leaveBalance={formData.leaveBalance}
                  leaveRecords={formData.leaveRecords}
                  onBalanceUpdate={(leaveBalance: any) =>
                    setFormData((prev: any) => ({ ...prev, leaveBalance }))
                  }
                  onRecordsUpdate={(leaveRecords: any) =>
                    setFormData((prev: any) => ({ ...prev, leaveRecords }))
                  }
                />

                {/* Fiche récapitulative finale */}
                <div className="rounded-[var(--radius-lg)] border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Récapitulatif du dossier collaborateur
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="bg-white rounded-[var(--radius-sm)] border border-slate-200 p-3">
                      <p className="text-slate-500">Identité</p>
                      <p className="font-semibold text-slate-900 truncate">
                        {fullName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {formData.email}
                      </p>
                    </div>
                    <div className="bg-white rounded-[var(--radius-sm)] border border-slate-200 p-3">
                      <p className="text-slate-500">Poste & Contrat</p>
                      <p className="font-semibold text-slate-900 truncate">
                        {formData.positions}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {formData.contractType} · {formData.department}
                      </p>
                    </div>
                    <div className="bg-white rounded-[var(--radius-sm)] border border-slate-200 p-3">
                      <p className="text-slate-500">Rémunération</p>
                      <p className="font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(effectiveSalaryPreview)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formData.salaryInputMode === 'NET'
                          ? 'Net cible'
                          : 'Base brute'}{' '}
                        · {t(`hr.paymentMethod.${formData.paymentMethod}`)}
                      </p>
                    </div>
                    <div className="bg-white rounded-[var(--radius-sm)] border border-slate-200 p-3">
                      <p className="text-slate-500">Sécurité & Congés</p>
                      <p className="font-semibold text-slate-900 tabular-nums">
                        {pinInput
                          ? 'Nouveau PIN prêt'
                          : employee?.hasPin
                            ? 'PIN actif'
                            : 'Sans PIN'}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Solde annuel : {formData.leaveBalance?.annual ?? 0} j
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Barre d'actions multi-step */}
          <div className="px-6 py-4 bg-slate-50 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={isLoading}
              >
                {t('hr.cancel')}
              </Button>
              {stepIndex > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handlePrevStep}
                  disabled={isLoading}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                >
                  Précédent
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {stepIndex < formTabs.length - 1 ? (
                <Button
                  type="button"
                  variant="brand"
                  onClick={handleNextStep}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Suivant : {stepsMeta[stepIndex + 1].shortTitle}
                </Button>
              ) : (
                <Button
                  variant="brand"
                  type="submit"
                  isLoading={isLoading}
                  leftIcon={<CheckCircle2 className="w-4 h-4" />}
                >
                  {employee ? t('hr.updateEmployee') : 'Créer le collaborateur'}
                </Button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EmployeeFormModalModern;
