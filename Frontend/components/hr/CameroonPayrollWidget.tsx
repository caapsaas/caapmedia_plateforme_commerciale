import React from 'react';
import Card, { CardBody, CardHeader } from '../ui/Card';
import Badge from '../ui/Badge';
import { useI18n } from '../../i18n';
import { AlertTriangle } from '../ui/Icons';

interface CameroonPayrollWidgetProps {
  netSalary: number | string;
  bonus?: number | string;
  numberDependents?: number;
}

const SMIG_CAMEROON = 43969; // FCFA (référence légale DGI/CNPS)
const CNPS_CAP = 750000;
const CNPS_EMPLOYEE_RATE = 0.042; // 4.2% pension vieillesse plafonné à 750 000 FCFA
const CFC_EMPLOYEE_RATE = 0.01; // 1% Crédit Foncier du Cameroun
const CNPS_EMPLOYER_RATE = 0.1295; // ~4.2% + 7% PF + 1.75% AT (groupe A)

const CameroonPayrollWidget: React.FC<CameroonPayrollWidgetProps> = ({
  netSalary,
  bonus = 0,
  numberDependents = 0,
}) => {
  const { t } = useI18n();
  const salaryNum =
    typeof netSalary === 'number' ? netSalary : Number(netSalary) || 0;
  const bonusNum = typeof bonus === 'number' ? bonus : Number(bonus) || 0;
  const totalGross = salaryNum + bonusNum;
  const cnpsBasis = Math.min(totalGross, CNPS_CAP);
  const cnpsEmployee = Math.round(cnpsBasis * CNPS_EMPLOYEE_RATE);
  const cfcEmployee = Math.round(totalGross * CFC_EMPLOYEE_RATE);
  const employerContribution = Math.round(cnpsBasis * CNPS_EMPLOYER_RATE);
  const isBelowSMIG = totalGross > 0 && totalGross < SMIG_CAMEROON;

  return (
    <Card>
      <CardHeader gradient>
        <h3 className="font-semibold text-slate-900">
          {t('hr.payrollInfo.cameroonPayroll')}
        </h3>
      </CardHeader>
      <CardBody>
        <div className="space-y-3">
          {isBelowSMIG && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <p className="text-sm font-semibold text-red-700 flex items-center gap-2">
                <AlertTriangle size={18} className="text-red-600" />
                {t('hr.payrollInfo.belowSmig')}
              </p>
              <p className="text-xs text-red-600 tabular-nums">
                Actuel : {totalGross.toLocaleString('fr-FR')}{' '}
                {t('hr.payrollInfo.fcfa')} | {t('hr.payrollInfo.smig')} :{' '}
                {SMIG_CAMEROON.toLocaleString('fr-FR')}{' '}
                {t('hr.payrollInfo.fcfa')}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase">
                Base brute estimée
              </p>
              <p className="text-lg font-bold text-slate-900 tabular-nums">
                {totalGross.toLocaleString('fr-FR')}
              </p>
              <p className="text-xs text-slate-500">
                {t('hr.payrollInfo.fcfa')}/mois
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase">
                {t('hr.payrollInfo.smig')}
              </p>
              <p className="text-lg font-bold text-slate-900 tabular-nums">
                {SMIG_CAMEROON.toLocaleString('fr-FR')}
              </p>
              <Badge variant={isBelowSMIG ? 'danger' : 'success'} size="sm">
                {isBelowSMIG ? 'Sous SMIG' : 'Conforme SMIG'}
              </Badge>
            </div>
          </div>

          <hr className="border-slate-200" />

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-600 uppercase">
              {t('hr.payrollInfo.deductions')}
            </p>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">CNPS salarié (4,2 % · plaf. 750 k)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {cnpsEmployee.toLocaleString('fr-FR')} {t('hr.payrollInfo.fcfa')}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">CFC salarié (1 %)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {cfcEmployee.toLocaleString('fr-FR')} {t('hr.payrollInfo.fcfa')}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-500 pt-1">
              <span>{t('hr.payrollInfo.cnpsEmployer')} (base ~12,95 %)</span>
              <span className="font-semibold tabular-nums">
                {employerContribution.toLocaleString('fr-FR')}{' '}
                {t('hr.payrollInfo.fcfa')}
              </span>
            </div>
          </div>

          {numberDependents > 0 && (
            <div className="pt-1 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-600 uppercase">
                {t('hr.payrollInfo.taxInfo')}
              </p>
              <p className="text-sm text-slate-700">
                {t('hr.payrollInfo.dependents')} :{' '}
                <span className="font-semibold tabular-nums">
                  {numberDependents}
                </span>
              </p>
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
};

export default CameroonPayrollWidget;
