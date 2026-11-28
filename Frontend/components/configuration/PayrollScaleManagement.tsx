import React, { useState, useEffect } from 'react';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { ErpKpiCard, TabBar } from '../ui';
import SmigUpdateModal from './SmigUpdateModal';
import LeaveEntitlementsModal from './LeaveEntitlementsModal';
import CameroonTaxRatesModal from './CameroonTaxRatesModal';
import {
  getFullPayrollConfiguration,
  updatePayrollConfiguration,
  PayrollConfig,
  LeaveEntitlement,
} from '../../services/apihr/apiPayroll';

// `config.minWageEffectiveDate` était affiché brut (ISO) au lieu d'une date localisée.
const fmtDate = (date?: string | null, language = 'fr') => {
  if (!date) return '—';
  const d = new Date(date);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(language);
};

const PayrollScaleManagement: React.FC = () => {
  const { t, language } = useI18n();
  const { subsidiary } = useAuth();
  const [config, setConfig] = useState<PayrollConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState<'overview' | 'minimum' | 'contributions' | 'tax' | 'leaves'>('overview');
  const showSection = (section: typeof activeSection) => activeSection === section;

  const [smigModalOpen, setSmigModalOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [cameroonTaxModalOpen, setCameroonTaxModalOpen] = useState(false);

  const subsidiaryId = subsidiary?.id || '';

  useEffect(() => {
    if (subsidiaryId) {
      loadConfiguration();
    }
  }, [subsidiaryId]);

  const loadConfiguration = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getFullPayrollConfiguration(subsidiaryId);
      setConfig(data);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : t('hr.payroll.error.update');
      setError(errorMsg);
      console.error('Error loading payroll configuration:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSmig = async (data: { minWage: number; minWageEffectiveDate: string }) => {
    setSaving(true);
    try {
      const updated = await updatePayrollConfiguration(subsidiaryId, data);
      setConfig(updated);
      setSuccessMsg(t('hr.payroll.success.updated'));
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      console.error('Full error from backend:', err);
      console.error('Error response:', err.response?.data);
      throw new Error(err instanceof Error ? err.message : t('hr.payroll.error.update'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLeave = async (data: { leaveEntitlements: LeaveEntitlement[] }) => {
    setSaving(true);
    try {
      const updated = await updatePayrollConfiguration(subsidiaryId, { leaveEntitlements: data.leaveEntitlements });
      setConfig(updated);
      setSuccessMsg(t('hr.payroll.success.updated'));
      setTimeout(() => setSuccessMsg(''), 3000);
      setLeaveModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.payroll.error.update'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCameroonTax = async (data: {
    cfcEmployeeRate?: number;
    cfcEmployerRate?: number;
    fneRate?: number;
    cnpsCap?: number;
    professionalExpenseRate?: number;
    fixedAbatementAnnual?: number;
    riskGroupARate?: number;
    riskGroupBRate?: number;
    riskGroupCRate?: number;
  }) => {
    setSaving(true);
    try {
      const updated = await updatePayrollConfiguration(subsidiaryId, data);
      setConfig(updated);
      setSuccessMsg(t('hr.payroll.success.updated'));
      setTimeout(() => setSuccessMsg(''), 3000);
      setCameroonTaxModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.payroll.error.update'));
    } finally {
      setSaving(false);
    }
  };

  if (!subsidiary || loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-[var(--radius-lg)] border border-[var(--border)] bg-white animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-[var(--radius-lg)] p-4">
        <p className="text-xs text-rose-700 font-medium">{error || t('hr.payroll.error.update')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-[var(--radius-md)] px-4 py-3">
          <p className="text-xs font-medium text-emerald-700">{successMsg}</p>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-[var(--radius-md)] px-4 py-3">
          <p className="text-xs font-medium text-rose-700">{error}</p>
        </div>
      )}

      <div className="bg-white px-5 pt-2 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <TabBar<'overview' | 'minimum' | 'contributions' | 'tax' | 'leaves'>
          variant="underline"
          active={activeSection}
          onChange={setActiveSection}
          tabs={[
            { value: 'overview', label: t('hr.payroll.sections.overview') },
            { value: 'minimum', label: t('hr.payroll.sections.minimum') },
            { value: 'contributions', label: t('hr.payroll.sections.contributions') },
            { value: 'tax', label: t('hr.payroll.sections.tax') },
            { value: 'leaves', label: t('hr.payroll.sections.leaves') },
          ]}
        />
      </div>

      {showSection('overview') && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ErpKpiCard
            label={t('hr.payroll.sections.salaryMinimumTitle')}
            value={`${config.minWage?.toLocaleString('fr-FR')} FCFA`}
            tone="lime"
            hint={`${t('hr.payroll.sections.salaryMinimumDetail')} · ${fmtDate(config.minWageEffectiveDate, language)}`}
            actionLabel={t('hr.payroll.sections.manage')}
            onClick={() => setActiveSection('minimum')}
          />
          <ErpKpiCard
            label={t('hr.payroll.sections.employeePensionTitle')}
            value="4,2 %"
            tone="sky"
            hint={t('hr.payroll.sections.employeePensionDetail')}
            actionLabel={t('hr.payroll.sections.manage')}
            onClick={() => setActiveSection('contributions')}
          />
          <ErpKpiCard
            label={t('hr.payroll.sections.employerPensionTitle')}
            value="4,2 % + branches"
            tone="indigo"
            hint={t('hr.payroll.sections.employerPensionDetail')}
            actionLabel={t('hr.payroll.sections.manage')}
            onClick={() => setActiveSection('contributions')}
          />
          <ErpKpiCard
            label={t('hr.payroll.sections.annualLeaveTitle')}
            value={t('hr.payroll.sections.annualLeaveValue')}
            tone="emerald"
            hint={t('hr.payroll.sections.annualLeaveDetail')}
            actionLabel={t('hr.payroll.sections.manage')}
            onClick={() => setActiveSection('leaves')}
          />
        </div>
      )}

      {!showSection('overview') && (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
          <div className="border-b border-[var(--border)] pb-4">
            <h3 className="text-sm font-semibold text-slate-900">{t('hr.payroll.title')}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{t('hr.payroll.taxBracketsDesc')}</p>
          </div>

          <div className="space-y-5">
            {/* SMIG Configuration */}
            {showSection('minimum') && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-5 bg-slate-50/40 flex flex-wrap justify-between items-center gap-4">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">{t('hr.payroll.form.minWage')}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{t('hr.payroll.modal.updateSmigDesc')}</p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xl font-bold tabular-nums text-[#3F5300]">
                      {config.minWage?.toLocaleString('fr-FR')} FCFA
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {fmtDate(config.minWageEffectiveDate, language)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSmigModalOpen(true)}
                    disabled={saving}
                    className="h-9 px-4 bg-[#c6e911] text-slate-900 text-xs rounded-[var(--radius-sm)] font-semibold hover:bg-[#b4d60e] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {t('common.edit')}
                  </button>
                </div>
              </div>
            )}

            {/* CNPS Rates */}
            {showSection('contributions') && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-5 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('payroll.cnpsEmployeeRate')} {t('hr.payroll.form.employeeRate')} & {t('hr.payroll.form.employerRate')}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-4">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.form.employeeRate')}
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">4,20 %</p>
                  </div>
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-4">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.form.employerRate')}
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">4,20 %</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500">{t('hr.payroll.sections.cnpsBreakdown')}</p>
              </div>
            )}

            {/* IRPP Brackets visuels */}
            {showSection('tax') && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-5 space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('hr.payroll.modal.updateIrppTitle')}
                </h4>
                <div className="space-y-3">
                  {[
                    { minSalary: 0, maxSalary: 2000000, rate: 10 },
                    { minSalary: 2000001, maxSalary: 3000000, rate: 15 },
                    { minSalary: 3000001, maxSalary: 5000000, rate: 25 },
                    { minSalary: 5000001, maxSalary: null, rate: 35 },
                  ].map((bracket, idx) => (
                    <div key={idx} className="p-3 rounded-[var(--radius-sm)] bg-slate-50/70 border border-[var(--border)] space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 tabular-nums">
                          {bracket.minSalary.toLocaleString('fr-FR')} FCFA →{' '}
                          {bracket.maxSalary === null
                            ? `${t('hr.payroll.form.above')} ${bracket.minSalary.toLocaleString('fr-FR')} FCFA`
                            : `${bracket.maxSalary.toLocaleString('fr-FR')} FCFA`}
                        </span>
                        <span className="font-bold text-slate-900 tabular-nums">{bracket.rate} %</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#84CC16]"
                          style={{ width: `${Math.min(100, (bracket.rate / 35) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-500">{t('hr.payroll.sections.irppLegalNote')}</p>
              </div>
            )}

            {/* Cameroon Tax Rates */}
            {showSection('contributions') && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-5 space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('hr.payroll.cameroonTaxRates.title')}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-3.5">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.cameroonTaxRates.cfcEmployee')}
                    </p>
                    <p className="text-lg font-bold tabular-nums mt-1 text-slate-900">
                      {((config.cfcEmployeeRate || 0.01) * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-3.5">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.cameroonTaxRates.cfcEmployer')}
                    </p>
                    <p className="text-lg font-bold tabular-nums mt-1 text-slate-900">
                      {((config.cfcEmployerRate || 0.015) * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-3.5">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.cameroonTaxRates.fne')}
                    </p>
                    <p className="text-lg font-bold tabular-nums mt-1 text-slate-900">
                      {((config.fneRate || 0.01) * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-3.5">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.cameroonTaxRates.cnpsCap')}
                    </p>
                    <p className="text-lg font-bold tabular-nums mt-1 text-slate-900">
                      {(config.cnpsCap || 750000).toLocaleString('fr-FR')} FCFA
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-3.5">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.cameroonTaxRates.professionalExpense')}
                    </p>
                    <p className="text-lg font-bold tabular-nums mt-1 text-slate-900">
                      {((config.professionalExpenseRate || 0.3) * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-3.5">
                    <p className="text-[11px] text-slate-500 uppercase font-semibold">
                      {t('hr.payroll.cameroonTaxRates.fixedAbatement')}
                    </p>
                    <p className="text-lg font-bold tabular-nums mt-1 text-slate-900">
                      {(config.fixedAbatementAnnual || 500000).toLocaleString('fr-FR')} FCFA
                    </p>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    {t('hr.payroll.cameroonTaxRates.riskRates')}
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { label: 'Groupe A', val: config.riskGroupARate || 0.0175 },
                      { label: 'Groupe B', val: config.riskGroupBRate || 0.025 },
                      { label: 'Groupe C', val: config.riskGroupCRate || 0.05 },
                    ].map((g) => (
                      <div key={g.label} className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-sm)] p-3 text-center">
                        <p className="text-[11px] text-slate-500 font-semibold">{g.label}</p>
                        <p className="text-sm font-bold tabular-nums mt-0.5 text-slate-900">
                          {(g.val * 100).toFixed(2)}%
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCameroonTaxModalOpen(true)}
                  disabled={saving}
                  className="h-9 px-4 bg-[#c6e911] text-slate-900 text-xs rounded-[var(--radius-sm)] font-semibold hover:bg-[#b4d60e] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {t('common.edit')}
                </button>
              </div>
            )}

            {/* Leave Entitlements */}
            {showSection('leaves') && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-5 space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('hr.payroll.modal.updateLeaveTitle')}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(config.leaveEntitlements?.length
                    ? config.leaveEntitlements
                    : [
                        {
                          type: 'ANNUAL',
                          daysPerYear: 18,
                          isPaid: true,
                          description: '1,5 jour ouvrable par mois de service effectif (Code du travail, art. 89).',
                        },
                      ]
                  ).map((leave, idx) => (
                    <div key={idx} className="bg-slate-50 border border-[var(--border)] rounded-[var(--radius-md)] p-4">
                      <p className="text-xs text-slate-500">
                        {leave.type === 'ANNUAL' ? t('hr.leaveType.annual') : leave.type}{' '}
                        {leave.isPaid ? `(${t('hr.payroll.form.paid')})` : `(${t('hr.payroll.form.unpaid')})`}
                      </p>
                      <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
                        {leave.daysPerYear} {t('hr.payroll.form.daysPerYear')}
                      </p>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setLeaveModalOpen(true)}
                  disabled={saving}
                  className="h-9 px-4 bg-[#c6e911] text-slate-900 text-xs rounded-[var(--radius-sm)] font-semibold hover:bg-[#b4d60e] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {t('common.edit')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="bg-sky-50/70 border border-sky-200 rounded-[var(--radius-md)] px-4 py-3">
        <p className="text-xs text-sky-800">
          <strong>{t('hr.payroll.infoBox.title')} :</strong> {t('hr.payroll.infoBox.text')}
        </p>
      </div>

      {/* Modals */}
      <SmigUpdateModal
        isOpen={smigModalOpen}
        onClose={() => setSmigModalOpen(false)}
        onSave={handleSaveSmig}
        currentValue={config.minWage || 70000}
        currentDate={config.minWageEffectiveDate || new Date().toISOString().split('T')[0]}
        isLoading={saving}
      />

      <LeaveEntitlementsModal
        isOpen={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        onSave={handleSaveLeave}
        entitlements={
          config.leaveEntitlements?.length ? config.leaveEntitlements : [
            { type: 'ANNUAL', daysPerYear: 18, isPaid: true, description: '1,5 jour ouvrable par mois de service effectif (Code du travail, art. 89).' },
          ]
        }
        isLoading={saving}
      />

      <CameroonTaxRatesModal
        isOpen={cameroonTaxModalOpen}
        onClose={() => setCameroonTaxModalOpen(false)}
        onSave={handleSaveCameroonTax}
        cfcEmployeeRate={config.cfcEmployeeRate ?? 0.01}
        cfcEmployerRate={config.cfcEmployerRate ?? 0.015}
        fneRate={config.fneRate ?? 0.01}
        cnpsCap={config.cnpsCap ?? 750000}
        professionalExpenseRate={config.professionalExpenseRate ?? 0.30}
        fixedAbatementAnnual={config.fixedAbatementAnnual ?? 500000}
        riskGroupARate={config.riskGroupARate ?? 0.0175}
        riskGroupBRate={config.riskGroupBRate ?? 0.025}
        riskGroupCRate={config.riskGroupCRate ?? 0.05}
        isLoading={saving}
      />
    </div>
  );
};

export default PayrollScaleManagement;
