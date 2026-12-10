import PrivateDocumentLink from '../common/PrivateDocumentLink';
import React, { useState, useEffect } from 'react';
import { Star } from 'lucide-react';
import { Employee } from '../../types';
import { useI18n } from '../../i18n';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import {
  Edit,
  User,
  Briefcase,
  DollarSign,
  Umbrella,
  FileText,
  Card as CardIcon,
  Award,
  Shield,
  X,
  Download,
} from '../ui/Icons';
import LeaveBalanceWidget from './LeaveBalanceWidget';
import DocumentCard from './DocumentCard';
import CameroonPayrollWidget from './CameroonPayrollWidget';
import { getEmployeeWithRelations } from '../../services/apihr/apiEmployees';
import { useToast } from '../../context/ToastContext';

interface EmployeeDetailsModalModernProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee | null;
  onEdit?: (employee: Employee) => void;
}

interface CollapsibleSectionProps {
  title: string;
  icon: React.FC<any>;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

const ChevronDown = ({ size = 16, className = '' }: { size?: number; className?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  icon: Icon,
  children,
  defaultOpen = true,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden bg-white">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-4 py-3 bg-slate-50/80 hover:bg-slate-100/70 flex items-center justify-between transition-colors"
      >
        <span className="font-semibold text-slate-900 flex items-center gap-2.5 text-xs uppercase tracking-wider">
          <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
            <Icon size={14} />
          </span>
          {title}
        </span>
        <ChevronDown
          size={16}
          className={`text-slate-500 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen && (
        <div className="px-4 py-4 bg-white border-t border-[var(--border)]">
          {children}
        </div>
      )}
    </div>
  );
};

const DetailRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex justify-between items-baseline py-2 border-b border-slate-100 last:border-b-0 gap-4">
    <span className="text-xs font-medium text-slate-500">{label}</span>
    <span className="text-sm font-medium text-slate-900 text-right tabular-nums">{value || '—'}</span>
  </div>
);

const EmployeeDetailsModalModern: React.FC<EmployeeDetailsModalModernProps> = ({
  isOpen,
  onClose,
  employee,
  onEdit,
}) => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const [employeeData, setEmployeeData] = useState<Employee | null>(employee);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setEmployeeData(employee);
  }, [employee]);

  useEffect(() => {
    if (isOpen && employee?.id) {
      setIsLoading(true);
      getEmployeeWithRelations(employee.id)
        .then((fullEmployee) => {
          setEmployeeData(fullEmployee);
          setIsLoading(false);
        })
        .catch(() => {
          toast.error(t('common.error'), t('hr.employee.detailsLoadFailed'));
          setEmployeeData(employee);
          setIsLoading(false);
        });
    }
  }, [isOpen, employee?.id, toast, t]);

  if (!isOpen || !employeeData) return null;

  const calculateYearsOfService = (hireDate: string | Date): number => {
    try {
      const hire = new Date(hireDate);
      const today = new Date();
      if (isNaN(hire.getTime())) return 0;

      let years = today.getFullYear() - hire.getFullYear();
      const monthDiff = today.getMonth() - hire.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < hire.getDate())) {
        years--;
      }
      return Math.max(0, years);
    } catch {
      return 0;
    }
  };

  const yearsOfService = calculateYearsOfService(employeeData.hireDate);
  const initials = `${(employeeData.firstName || '').charAt(0)}${(employeeData.lastName || '').charAt(0)}`.toUpperCase();

  const statusBadgeVariant = (() => {
    const s = String(employeeData.status || '').toUpperCase();
    if (s === 'ACTIVE') return 'success';
    if (s === 'ON_LEAVE' || s === 'PROBATION') return 'warning';
    if (s === 'TERMINATED' || s === 'SUSPENDED' || s === 'INACTIVE') return 'danger';
    return 'neutral';
  })() as 'success' | 'warning' | 'danger' | 'neutral';

  return (
    <div
      className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête sobre Precision Workspace */}
        <div className="px-6 py-4 bg-white border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-[var(--radius-md)] bg-[var(--brand-soft)] border border-[#D9F19C] text-[var(--brand-text)] flex items-center justify-center font-bold text-sm shrink-0">
              {initials || 'EM'}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 truncate">
                  {employeeData.firstName} {employeeData.lastName}
                </h2>
                <Badge variant={statusBadgeVariant} size="sm">
                  {t(`hr.employeeStatus.${employeeData.status}`)}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {employeeData.positions || '—'}
                {employeeData.department ? ` · ${employeeData.department}` : ''}
                {employeeData.workLocation ? ` · ${employeeData.workLocation}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onEdit && (
              <Button
                variant="brand"
                size="sm"
                onClick={() => onEdit(employeeData)}
                leftIcon={<Edit size={14} />}
              >
                {t('hr.actions.edit')}
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="h-8 w-8 rounded-[var(--radius-sm)] text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Bandeau synthèse rapide */}
        <div className="px-6 py-3 bg-slate-50 border-b border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
          <div className="bg-white border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500">{t('hr.details.contractType')}</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
              {t(`hr.contractType.${employeeData.contractType}`)}
            </p>
          </div>
          <div className="bg-white border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500">{t('hr.details.yearsOfService')}</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5 tabular-nums">
              {yearsOfService} an{yearsOfService > 1 ? 's' : ''}
            </p>
          </div>
          <div className="bg-white border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500">{t('hr.details.phone')}</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5 tabular-nums truncate">
              {employeeData.phone || '—'}
            </p>
          </div>
          <div className="bg-white border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500">{t('hr.details.email')}</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
              {employeeData.email || '—'}
            </p>
          </div>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-white">
          {/* Personal Information */}
          <CollapsibleSection title={t('hr.details.personalInfo')} icon={User} defaultOpen>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
              <div>
                <DetailRow label={t('hr.details.firstName')} value={employeeData.firstName} />
                <DetailRow label={t('hr.details.lastName')} value={employeeData.lastName} />
                <DetailRow
                  label={t('hr.details.birthDate')}
                  value={employeeData.birthDate ? new Date(employeeData.birthDate).toLocaleDateString('fr-FR') : '—'}
                />
                <DetailRow
                  label={t('configuration.form.gender')}
                  value={employeeData.gender ? t(`hr.gender.${employeeData.gender}`) : '—'}
                />
              </div>
              <div>
                <DetailRow label={t('hr.details.nationality')} value={employeeData.nationality} />
                <DetailRow label={t('hr.details.phone')} value={employeeData.phone} />
                <DetailRow label={t('hr.details.email')} value={employeeData.email} />
                <DetailRow label={t('hr.details.address')} value={employeeData.address} />
              </div>
            </div>
          </CollapsibleSection>

          {/* Professional Information */}
          <CollapsibleSection title={t('hr.details.professionalInfo')} icon={Briefcase} defaultOpen>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
              <div>
                <DetailRow label={t('hr.details.department')} value={employeeData.department} />
                <DetailRow label={t('hr.details.position')} value={employeeData.positions} />
                <DetailRow label={t('hr.details.workLocation')} value={employeeData.workLocation} />
                <DetailRow
                  label={t('hr.details.hireDate')}
                  value={employeeData.hireDate ? new Date(employeeData.hireDate).toLocaleDateString('fr-FR') : '—'}
                />
              </div>
              <div>
                <DetailRow
                  label={t('hr.details.contractType')}
                  value={t(`hr.contractType.${employeeData.contractType}`)}
                />
                <DetailRow
                  label={t('hr.details.status')}
                  value={
                    <Badge variant={statusBadgeVariant} size="sm">
                      {t(`hr.employeeStatus.${employeeData.status}`)}
                    </Badge>
                  }
                />
                <DetailRow label={t('hr.details.yearsOfService')} value={yearsOfService} />
              </div>
            </div>
          </CollapsibleSection>

          {/* Salary Information */}
          <CollapsibleSection title={t('hr.details.salary')} icon={DollarSign} defaultOpen>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
              <div>
                {(employeeData as any).salaryInputMode === 'NET' && (employeeData as any).targetNetSalary ? (
                  <>
                    <DetailRow
                      label="Salaire net souhaité"
                      value={formatCurrency(Number((employeeData as any).targetNetSalary) || 0)}
                    />
                    <DetailRow
                      label={t('hr.details.baseSalary')}
                      value={formatCurrency(Number(employeeData.baseSalary) || 0)}
                    />
                  </>
                ) : (
                  <DetailRow
                    label={t('hr.details.baseSalary')}
                    value={formatCurrency(Number(employeeData.baseSalary) || 0)}
                  />
                )}
                <DetailRow
                  label={t('hr.details.bonus')}
                  value={formatCurrency(Number(employeeData.bonus) || 0)}
                />
                <DetailRow
                  label={t('hr.details.paymentMethod')}
                  value={
                    employeeData.paymentMethod
                      ? t(`hr.paymentMethod.${employeeData.paymentMethod}`)
                      : t('common.notAvailable')
                  }
                />
              </div>
              <div>
                <DetailRow
                  label={t('hr.details.lastSalaryAdjustment')}
                  value={
                    employeeData.lastSalaryAdjustmentDate
                      ? new Date(employeeData.lastSalaryAdjustmentDate).toLocaleDateString('fr-FR')
                      : t('common.notAvailable')
                  }
                />
                {employeeData.benefits && employeeData.benefits.length > 0 && (
                  <DetailRow
                    label={t('hr.details.benefits')}
                    value={employeeData.benefits.join(', ')}
                  />
                )}
              </div>
            </div>

            {(employeeData as any).salaryInputMode === 'NET' && (employeeData as any).targetNetSalary && (
              <div className="mt-4 p-3.5 bg-slate-50 rounded-[var(--radius-sm)] border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-2">
                  Salaire saisi en mode Net
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Salaire net souhaité</p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {formatCurrency(Number((employeeData as any).targetNetSalary) || 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Base calculée</p>
                    <p className="text-xs text-slate-700 mt-0.5">
                      Salaire de base calculé automatiquement pour atteindre ce net.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {(employeeData.bankName || employeeData.bankAccountNumber) && (
              <div className="mt-4 p-4 bg-slate-50 rounded-[var(--radius-sm)] border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-2.5 flex items-center gap-2">
                  <CardIcon size={14} />
                  {t('hr.details.bankAccount')}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {employeeData.bankName && (
                    <div>
                      <p className="text-slate-500">{t('hr.details.bankName')}</p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">{employeeData.bankName}</p>
                    </div>
                  )}
                  {employeeData.bankAccountNumber && (
                    <div>
                      <p className="text-slate-500">{t('hr.details.bankAccountNumber')}</p>
                      <p className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                        {employeeData.bankAccountNumber}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="mt-5">
              <CameroonPayrollWidget
                netSalary={(employeeData as any).targetNetSalary || employeeData.baseSalary || 0}
                bonus={employeeData.bonus || 0}
                numberDependents={employeeData.numberDependents || 0}
              />
            </div>
          </CollapsibleSection>

          {/* Leave Information */}
          <CollapsibleSection title={t('hr.details.leaveEntitlements')} icon={Umbrella} defaultOpen>
            {isLoading ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-[var(--radius-sm)]">
                    <div className="h-3 w-16 bg-slate-200 rounded animate-pulse" />
                    <div className="h-6 w-10 bg-slate-200 rounded animate-pulse mt-2" />
                  </div>
                ))}
              </div>
            ) : employeeData?.leaveBalance ? (
              <LeaveBalanceWidget
                leaveBalance={
                  typeof employeeData.leaveBalance === 'object'
                    ? (employeeData.leaveBalance as any)
                    : {
                        annual: 0,
                        sick: 0,
                        personal: 0,
                        maternity: 0,
                        paternity: 0,
                        other: 0,
                        unpaid: 0,
                      }
                }
              />
            ) : (
              <div className="text-center py-4">
                <p className="text-sm text-slate-500">{t('common.notAvailable')}</p>
              </div>
            )}
          </CollapsibleSection>

          {/* Leave Records */}
          {employeeData.leaveRecords && employeeData.leaveRecords.length > 0 && (
            <CollapsibleSection title={t('hr.details.leaveHistory')} icon={Umbrella} defaultOpen>
              <div className="space-y-2">
                {employeeData.leaveRecords.map((record, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-[var(--radius-sm)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">
                        {t(`hr.leaveType.${record.leaveRecordType}`)}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {new Date(record.startDate).toLocaleDateString('fr-FR')} -{' '}
                        {new Date(record.endDate).toLocaleDateString('fr-FR')}
                      </p>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                      {record.days} jours
                    </p>
                  </div>
                ))}
              </div>
            </CollapsibleSection>
          )}

          {/* Position History */}
          {employeeData.positionHistory && employeeData.positionHistory.length > 0 && (
            <CollapsibleSection title={t('hr.details.positionHistory')} icon={Briefcase} defaultOpen>
              <div className="space-y-2.5">
                {employeeData.positionHistory.map((history, index) => (
                  <div key={index} className="border-l-2 border-[#c6e911] pl-3.5 py-1.5">
                    <p className="text-sm font-semibold text-slate-900">{history.position}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{history.department}</p>
                    <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                      {new Date(history.startDate).toLocaleDateString('fr-FR')}
                      {history.endDate
                        ? ` - ${new Date(history.endDate).toLocaleDateString('fr-FR')}`
                        : ' - Actuel'}
                    </p>
                  </div>
                ))}
              </div>
            </CollapsibleSection>
          )}

          {/* Trainings */}
          {employeeData.trainings && employeeData.trainings.length > 0 && (
            <CollapsibleSection title={t('hr.details.trainings')} icon={Award} defaultOpen>
              <div className="space-y-2">
                {employeeData.trainings.map((training, index) => (
                  <div
                    key={index}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-[var(--radius-sm)] flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">{training.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{training.provider}</p>
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums shrink-0">
                      {new Date(training.date).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                ))}
              </div>
            </CollapsibleSection>
          )}

          {/* Performance Reviews */}
          {employeeData.performanceReviews && employeeData.performanceReviews.length > 0 && (
            <CollapsibleSection title={t('hr.details.performanceReviews')} icon={Shield} defaultOpen>
              <div className="space-y-2.5">
                {employeeData.performanceReviews.map((review, index) => (
                  <div
                    key={index}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-[var(--radius-sm)]"
                  >
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">{t('hr.details.reviewer')}</p>
                        <p className="text-xs font-semibold text-slate-900 mt-0.5">{review.reviewer}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-medium text-slate-500">{t('hr.details.rating')}</p>
                        <div className="flex gap-0.5 mt-1 justify-end">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${
                                i < review.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums mb-1.5">
                      {new Date(review.date).toLocaleDateString('fr-FR')}
                    </p>
                    <p className="text-xs text-slate-700">{review.comments}</p>
                  </div>
                ))}
              </div>
            </CollapsibleSection>
          )}

          {/* Documents */}
          <CollapsibleSection title={t('hr.details.documents')} icon={FileText} defaultOpen>
            {isLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="border border-slate-200 rounded-[var(--radius-sm)] p-3.5 flex items-center gap-3"
                  >
                    <div className="h-8 w-8 bg-slate-200 rounded-[var(--radius-sm)] animate-pulse shrink-0" />
                    <div className="flex-1">
                      <div className="h-3.5 w-32 bg-slate-200 rounded animate-pulse" />
                      <div className="h-3 w-20 bg-slate-200 rounded animate-pulse mt-2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : employeeData?.documents ? (
              <div className="space-y-2.5">
                {employeeData.documents.contract && (
                  <div className="border border-slate-200 rounded-[var(--radius-sm)] p-3.5 flex items-center justify-between bg-slate-50 hover:bg-slate-100/70 transition-colors">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="h-8 w-8 rounded-[var(--radius-sm)] bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                        <FileText size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-900">{t('hr.details.contract')}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {employeeData.documents.contract.name}
                        </p>
                      </div>
                    </div>
                    {employeeData.documents.contract.url && (
                      <PrivateDocumentLink
                        href={employeeData.documents.contract.url}
                        download={employeeData.documents.contract.name}
                        className="ml-2 p-2 text-slate-600 hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)] rounded-[var(--radius-sm)] transition-colors shrink-0"
                        title={t('hr.documents.download')}
                      >
                        <Download size={16} />
                      </PrivateDocumentLink>
                    )}
                  </div>
                )}

                {employeeData.documents.idCard && (
                  <div className="border border-slate-200 rounded-[var(--radius-sm)] p-3.5 flex items-center justify-between bg-slate-50 hover:bg-slate-100/70 transition-colors">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="h-8 w-8 rounded-[var(--radius-sm)] bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                        <CardIcon size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-900">{t('hr.details.idCard')}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {employeeData.documents.idCard.name}
                        </p>
                      </div>
                    </div>
                    {employeeData.documents.idCard.url && (
                      <PrivateDocumentLink
                        href={employeeData.documents.idCard.url}
                        download={employeeData.documents.idCard.name}
                        className="ml-2 p-2 text-slate-600 hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)] rounded-[var(--radius-sm)] transition-colors shrink-0"
                        title={t('hr.documents.download')}
                      >
                        <Download size={16} />
                      </PrivateDocumentLink>
                    )}
                  </div>
                )}

                {employeeData.documents.workPermit && (
                  <div className="border border-slate-200 rounded-[var(--radius-sm)] p-3.5 flex items-center justify-between bg-slate-50 hover:bg-slate-100/70 transition-colors">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="h-8 w-8 rounded-[var(--radius-sm)] bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                        <Shield size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-900">{t('hr.details.workPermit')}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {employeeData.documents.workPermit.name}
                        </p>
                      </div>
                    </div>
                    {employeeData.documents.workPermit.url && (
                      <PrivateDocumentLink
                        href={employeeData.documents.workPermit.url}
                        download={employeeData.documents.workPermit.name}
                        className="ml-2 p-2 text-slate-600 hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)] rounded-[var(--radius-sm)] transition-colors shrink-0"
                        title={t('hr.documents.download')}
                      >
                        <Download size={16} />
                      </PrivateDocumentLink>
                    )}
                  </div>
                )}

                {employeeData.documents.diplomas && employeeData.documents.diplomas.length > 0 && (
                  <div className="border border-slate-200 rounded-[var(--radius-sm)] p-3.5 bg-slate-50/70 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-[var(--radius-sm)] bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                        <Award size={14} />
                      </div>
                      <p className="text-xs font-semibold text-slate-900">
                        {t('hr.details.diplomas')} ({employeeData.documents.diplomas.length})
                      </p>
                    </div>
                    <div className="space-y-2">
                      {employeeData.documents.diplomas.map((diploma, index) => (
                        <DocumentCard
                          key={index}
                          labelKey="hr.details.diploma"
                          document={diploma}
                          Icon={Award}
                          bgClass="bg-white border-slate-200"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {!employeeData.documents.contract &&
                  !employeeData.documents.idCard &&
                  !employeeData.documents.workPermit &&
                  (!employeeData.documents.diplomas || employeeData.documents.diplomas.length === 0) && (
                    <div className="p-4 text-center bg-slate-50 border border-slate-200 rounded-[var(--radius-sm)]">
                      <p className="text-xs text-slate-500">{t('hr.documents.noDocuments')}</p>
                    </div>
                  )}
              </div>
            ) : (
              <div className="text-center py-4">
                <p className="text-xs text-slate-500">{t('common.notAvailable')}</p>
              </div>
            )}
          </CollapsibleSection>
        </div>

        {/* Pied de modale sobre */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-[var(--border)] flex justify-end gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.close')}
          </Button>
          {onEdit && (
            <Button
              variant="brand"
              size="sm"
              onClick={() => onEdit(employeeData)}
              leftIcon={<Edit size={14} />}
            >
              {t('hr.actions.edit')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default EmployeeDetailsModalModern;
