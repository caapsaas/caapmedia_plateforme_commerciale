import React, { useState } from 'react';
import { Employee, EmployeeStatus, ContractType } from '../../types';
import Badge from '../ui/Badge';
import { useI18n } from '../../i18n';
import ErpSelect from '../ui/ErpSelect';

interface EmployeeFiltersProps {
  employees: Employee[];
  selectedStatus: EmployeeStatus | null;
  selectedContract: ContractType | null;
  selectedDepartment: string | null;
  onStatusChange: (status: EmployeeStatus | null) => void;
  onContractChange: (contract: ContractType | null) => void;
  onDepartmentChange: (department: string | null) => void;
  onSortChange: (sort: 'name-asc' | 'name-desc' | 'hire-date' | 'salary') => void;
}

const EmployeeFilters: React.FC<EmployeeFiltersProps> = ({
  employees,
  selectedStatus,
  selectedContract,
  selectedDepartment,
  onStatusChange,
  onContractChange,
  onDepartmentChange,
  onSortChange,
}) => {
  const { t } = useI18n();
  const [sortBy, setSortBy] = useState<'name-asc' | 'name-desc' | 'hire-date' | 'salary'>('name-asc');

  const departments = [...new Set(employees.map((e) => e.department))].sort();
  const statuses = Object.values(EmployeeStatus);
  const contracts = Object.values(ContractType);

  return (
    <div className="bg-white rounded-lg border border-slate-200 p-4 mb-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Status Filter */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">Status</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onStatusChange(null)}
              className={`px-2 py-0.5 text-xs font-semibold rounded-full cursor-pointer hover:opacity-80 transition-opacity ${
                selectedStatus === null
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                  : 'bg-slate-100 text-slate-800'
              }`}
            >
              All
            </button>
            {statuses.map((status) => (
              <button
                key={status}
                onClick={() => onStatusChange(selectedStatus === status ? null : status)}
                className={`px-2 py-0.5 text-xs font-semibold rounded-full cursor-pointer hover:opacity-80 transition-opacity ${
                  selectedStatus === status
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                    : 'bg-slate-100 text-slate-800'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Contract Filter */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">Contract</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onContractChange(null)}
              className={`px-2 py-0.5 text-xs font-semibold rounded-full cursor-pointer hover:opacity-80 transition-opacity ${
                selectedContract === null
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                  : 'bg-slate-100 text-slate-800'
              }`}
            >
              All
            </button>
            {contracts.map((contract) => (
              <button
                key={contract}
                onClick={() => onContractChange(selectedContract === contract ? null : contract)}
                className={`px-2 py-0.5 text-xs font-semibold rounded-full cursor-pointer hover:opacity-80 transition-opacity ${
                  selectedContract === contract
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                    : 'bg-slate-100 text-slate-800'
                }`}
              >
                {contract}
              </button>
            ))}
          </div>
        </div>

        {/* Department Filter */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">Department</label>
          <ErpSelect
            ariaLabel="Department"
            value={selectedDepartment || ''}
            onChange={(val) => onDepartmentChange(val || null)}
            placeholder="All Departments"
            options={[
              { value: '', label: 'All Departments' },
              ...departments.map((dept) => ({ value: dept, label: dept })),
            ]}
            size="md"
            className="w-full"
          />
        </div>

        {/* Sort */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">Sort By</label>
          <ErpSelect<'name-asc' | 'name-desc' | 'hire-date' | 'salary'>
            ariaLabel="Sort By"
            value={sortBy}
            onChange={(val) => {
              setSortBy(val);
              onSortChange(val);
            }}
            options={[
              { value: 'name-asc', label: 'Name (A-Z)' },
              { value: 'name-desc', label: 'Name (Z-A)' },
              { value: 'hire-date', label: 'Hire Date' },
              { value: 'salary', label: 'Salary' },
            ]}
            size="md"
            className="w-full"
          />
        </div>

        {/* View Toggle */}
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">View</label>
          <div className="flex gap-2">
            <button className="flex-1 h-9 px-3 bg-[var(--brand)] text-[var(--brand-foreground)] rounded font-semibold text-sm hover:brightness-95">
              Table
            </button>
            <button className="flex-1 px-3 py-2 bg-slate-200 text-slate-700 rounded font-semibold text-sm hover:bg-slate-300">
              📇 Cards
            </button>
          </div>
        </div>
      </div>

      {/* Active Filters */}
      {(selectedStatus || selectedContract || selectedDepartment) && (
        <div className="mt-4 pt-4 border-t border-slate-200">
          <p className="text-sm text-slate-600 mb-2">Active filters:</p>
          <div className="flex gap-2 flex-wrap">
            {selectedStatus && (
              <Badge variant="primary" size="sm">
                {selectedStatus} ✕
              </Badge>
            )}
            {selectedContract && (
              <Badge variant="primary" size="sm">
                {selectedContract} ✕
              </Badge>
            )}
            {selectedDepartment && (
              <Badge variant="primary" size="sm">
                {selectedDepartment} ✕
              </Badge>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeFilters;
