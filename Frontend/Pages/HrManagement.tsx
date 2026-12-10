import React, { useEffect, useState } from 'react';
import { Outlet, useLocation } from '@tanstack/react-router';
import { Employee, PayrollRecord, AbsenceRecord, UserRole, Subsidiary } from '../types';
import { useI18n } from '../i18n';
import AttendanceCards from '../components/hr/AttendanceCards';
import AttendanceHistory from '../components/hr/AttendanceHistory';
import PayrollManagement from '../components/hr/PayrollManagement';
import AbsenceManagement from '../components/hr/AbsenceManagement';
import AttendanceRegularizations from '../components/hr/AttendanceRegularizations';
import LeaveRequestsPanel from '../components/hr/LeaveRequestsPanel';
import AdvancesLoansPanel from '../components/hr/AdvancesLoansPanel';
import EmployeeSelfServicePanel from '../components/hr/EmployeeSelfServicePanel';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getAbsenceRecords, saveAbsenceRecord, deleteAbsenceRecord } from '../services/apihr/apiAbsences';
import { getPayrollRecords, processPayroll, signPayrollRecord } from '../services/apihr/apiPayroll';
import { getEmployees, saveEmployeeWithDocumentsAndLeaves, deleteEmployee, getEmployeeWithRelations } from '../services/apihr/apiEmployees';
import { useAuth } from '../context/AuthContext';
import EmployeeDatabaseModern from '../components/hr/EmployeeDatabaseModern';
import PreHireTrainingManagement from '../components/hr/PreHireTrainingManagement';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import { ErpSelect, ModuleSplitShell, PageHeader } from '../components/ui';
import type { ModuleNavGroup } from '../components/ui';
import {
  Banknote,
  CalendarCheck,
  Clock,
  FileCheck2,
  GraduationCap,
  QrCode,
  UserCheck,
  Users,
  UserX,
  Wallet,
} from 'lucide-react';

type HrView =
  | 'employees'
  | 'pre-hire-training'
  | 'attendance-cards'
  | 'attendance-history'
  | 'regularizations'
  | 'leave-requests'
  | 'absences'
  | 'advances-loans'
  | 'payroll'
  | 'my-space';

// The DAF validates/pays payroll and disburses approved advances; nothing else in HR.
const FINANCE_HR_VIEWS: HrView[] = ['advances-loans', 'payroll'];

const HrManagement: React.FC = () => {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { subsidiary, user } = useAuth();
  const isPreHireOnly = (user?.activeRole ?? user?.userRole) === UserRole.PRE_HIRE_MANAGER;
  const isPayrollOnly = (user?.activeRole ?? user?.userRole) === UserRole.FINANCIAL_DIRECTOR;
  const [activeTab, setActiveTab] = useState<HrView>(isPayrollOnly ? 'payroll' : 'employees');
  const [selectedSubsidiaryId, setSelectedSubsidiaryId] = useState('');
  const location = useLocation();
  const isSuperAdmin =
    user?.userRole === UserRole.SUPER_ADMIN ||
    user?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;

  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries'],
    queryFn: getSubsidiaries,
    enabled: isSuperAdmin,
  });

  useEffect(() => {
    if (!isSuperAdmin && subsidiary?.id) setSelectedSubsidiaryId(subsidiary.id);
    if (isSuperAdmin && !selectedSubsidiaryId && subsidiaries.length > 0) {
      setSelectedSubsidiaryId(subsidiary?.id || subsidiaries[0].id);
    }
  }, [isSuperAdmin, subsidiary?.id, selectedSubsidiaryId, subsidiaries]);

  const isChildRoute =
    location.pathname.includes('/dashboard/hr/') &&
    location.pathname !== '/dashboard/hr';

  const effectiveSubsidiaryId = isSuperAdmin ? selectedSubsidiaryId : subsidiary?.id;
  const activeSubsidiary =
    (isSuperAdmin
      ? subsidiaries.find((item) => item.id === effectiveSubsidiaryId)
      : subsidiary) ?? subsidiary;

  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ['employees', effectiveSubsidiaryId],
    queryFn: () => getEmployees(true, effectiveSubsidiaryId),
    enabled: !!effectiveSubsidiaryId && !isPreHireOnly,
  });
  const { data: absences = [], isLoading: isLoadingAbsences } = useQuery<AbsenceRecord[]>({
    queryKey: ['absences', effectiveSubsidiaryId],
    queryFn: () => getAbsenceRecords(effectiveSubsidiaryId),
    enabled: !!effectiveSubsidiaryId && !isPreHireOnly && !isPayrollOnly,
  });
  const { data: payrolls = [], isLoading: isLoadingPayrolls } = useQuery<PayrollRecord[]>({
    queryKey: ['payrolls', effectiveSubsidiaryId],
    queryFn: () => getPayrollRecords(effectiveSubsidiaryId),
    enabled: !!effectiveSubsidiaryId && !isPreHireOnly,
  });

  const saveEmployeeWithCompleteData = async (employeeData: any) => {
    const savedEmployee = await saveEmployeeWithDocumentsAndLeaves(employeeData);
    return getEmployeeWithRelations(savedEmployee.id);
  };

  const { mutateAsync: onSaveEmployee } = useMutation({
    mutationFn: saveEmployeeWithCompleteData,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['employees', effectiveSubsidiaryId] }),
  });
  const { mutate: onDeleteEmployee } = useMutation({
    mutationFn: deleteEmployee,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['employees', effectiveSubsidiaryId] }),
  });
  const { mutate: onSaveAbsence } = useMutation({
    mutationFn: saveAbsenceRecord,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['absences', effectiveSubsidiaryId] }),
  });
  const { mutate: onDeleteAbsence } = useMutation({
    mutationFn: deleteAbsenceRecord,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['absences', effectiveSubsidiaryId] }),
  });
  const { mutate: onProcessPayroll } = useMutation({
    mutationFn: processPayroll,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['payrolls', effectiveSubsidiaryId] }),
  });
  const { mutate: onSaveSignature } = useMutation({
    mutationFn: ({ payrollId, signature }: { payrollId: string; signature: string }) =>
      signPayrollRecord(payrollId, signature),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['payrolls', effectiveSubsidiaryId] }),
  });

  if (!activeSubsidiary || !effectiveSubsidiaryId) {
    return <CrmListSkeleton columns={7} />;
  }

  const allNavGroups: ModuleNavGroup<HrView>[] = [
    {
      title: t('hrLot7.groups.personnel'),
      items: [
        {
          value: 'employees',
          label: t('hr.tabs.employees'),
          icon: <Users className="w-4 h-4" />,
        },
        {
          value: 'pre-hire-training',
          label: t('hr.tabs.preHireTraining'),
          icon: <GraduationCap className="w-4 h-4" />,
        },
      ],
    },
    {
      title: t('hrLot7.groups.time'),
      items: [
        {
          value: 'attendance-cards',
          label: t('hr.tabs.attendance_cards'),
          icon: <QrCode className="w-4 h-4" />,
        },
        {
          value: 'attendance-history',
          label: t('hr.tabs.attendance_history'),
          icon: <Clock className="w-4 h-4" />,
        },
        {
          value: 'regularizations',
          label: t('hrLot7.tabs.regularizations'),
          icon: <FileCheck2 className="w-4 h-4" />,
        },
        {
          value: 'leave-requests',
          label: t('hrLot7.tabs.leaveRequests'),
          icon: <CalendarCheck className="w-4 h-4" />,
        },
        {
          value: 'absences',
          label: t('hr.tabs.absences'),
          icon: <UserX className="w-4 h-4" />,
        },
      ],
    },
    {
      title: t('hrLot7.groups.payroll'),
      items: [
        {
          value: 'advances-loans',
          label: t('hrLot7.tabs.advancesLoans'),
          icon: <Wallet className="w-4 h-4" />,
        },
        {
          value: 'payroll',
          label: t('hr.tabs.payroll'),
          icon: <Banknote className="w-4 h-4" />,
        },
      ],
    },
    {
      title: t('hrLot7.groups.selfService'),
      items: [
        {
          value: 'my-space',
          label: t('hrLot7.tabs.mySpace'),
          icon: <UserCheck className="w-4 h-4" />,
        },
      ],
    },
  ];
  const navGroups = isPayrollOnly
    ? allNavGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => FINANCE_HR_VIEWS.includes(item.value)),
        }))
        .filter((group) => group.items.length > 0)
    : allNavGroups;

  const renderActiveView = () => {
    switch (activeTab) {
      case 'employees':
        return (
          <EmployeeDatabaseModern
            subsidiary={activeSubsidiary!}
            subsidiaryFilterId={effectiveSubsidiaryId}
            onSave={onSaveEmployee}
            onDelete={onDeleteEmployee}
          />
        );
      case 'pre-hire-training':
        return (
          <PreHireTrainingManagement
            subsidiaryId={effectiveSubsidiaryId!}
            onConverted={() => setActiveTab('employees')}
          />
        );
      case 'attendance-cards':
        return <AttendanceCards subsidiary={activeSubsidiary!} />;
      case 'attendance-history':
        return <AttendanceHistory />;
      case 'regularizations':
        return (
          <AttendanceRegularizations
            subsidiary={activeSubsidiary!}
            employees={employees}
          />
        );
      case 'leave-requests':
        return (
          <LeaveRequestsPanel
            subsidiary={activeSubsidiary!}
            employees={employees}
          />
        );
      case 'absences':
        return (
          <AbsenceManagement
            subsidiary={activeSubsidiary!}
            employees={employees}
            absences={absences}
            isLoading={isLoadingAbsences}
            onSave={onSaveAbsence}
            onDelete={onDeleteAbsence}
          />
        );
      case 'advances-loans':
        return (
          <AdvancesLoansPanel
            subsidiary={activeSubsidiary!}
            employees={employees}
          />
        );
      case 'payroll':
        return (
          <PayrollManagement
            subsidiary={activeSubsidiary!}
            employees={employees}
            payrolls={payrolls}
            isLoading={isLoadingPayrolls}
            onProcessPayroll={onProcessPayroll}
            onSaveSignature={onSaveSignature}
          />
        );
      case 'my-space':
        return <EmployeeSelfServicePanel />;
    }
  };

  return (
    <div className="space-y-5">
      {!isChildRoute && (
        <>
          <PageHeader
            breadcrumbs={[
              { label: 'RH, Projets & Secrétariat' },
              { label: t('hr.title') },
            ]}
            title={t('hr.title')}
            subtitle={`${t('hr.activeSubsidiary')} : ${activeSubsidiary?.subsidiaryName || activeSubsidiary?.name}`}
            actions={
              isSuperAdmin ? (
                <ErpSelect
                  ariaLabel={t('hr.activeSubsidiary')}
                  value={selectedSubsidiaryId}
                  onChange={setSelectedSubsidiaryId}
                  placeholder={t('hr.selectSubsidiary')}
                  options={subsidiaries.map((item) => ({
                    value: item.id,
                    label: item.subsidiaryName || item.name || item.id,
                  }))}
                  className="min-w-52"
                />
              ) : undefined
            }
          />

          <ModuleSplitShell<HrView>
            groups={navGroups}
            active={activeTab}
            onChange={setActiveTab}
          >
            {renderActiveView()}
          </ModuleSplitShell>
        </>
      )}

      <Outlet />
    </div>
  );
};

export default HrManagement;
