import type { StaffDirectoryEntry } from '../../services/apisecretariat/apiStaffDirectory';
import React, { useState, useEffect } from 'react';
import { SecretariatTask, SecretariatTaskStatus, Subsidiary } from '../../types';
import { useI18n } from '../../i18n';
import { SaveSecretariatTaskDto } from '../../services/apisecretariat/apiSecretariat';
import ErpSelect from '../ui/ErpSelect';

interface TaskFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: SaveSecretariatTaskDto) => void;
    task: SecretariatTask | null;
    subsidiary: Subsidiary; 
    employees: StaffDirectoryEntry[];
}

const TaskFormModal: React.FC<TaskFormModalProps> = ({ isOpen, onClose, onSave, task, subsidiary, employees }) => {
    const { t } = useI18n();
    const initialFormState = {
        title: '',
        description: '',
        assignedToId: '',
        dueDate: new Date().toISOString().split('T')[0],
        status: SecretariatTaskStatus.TODO,
    };

    const [formData, setFormData] = useState(initialFormState);

    useEffect(() => {
        if (task) {
            // Convert ISO date to YYYY-MM-DD format for the input
            const dueDateObj = new Date(task.dueDate);
            const dueDate = dueDateObj.toISOString().split('T')[0];

            setFormData({
                title: task.title,
                description: task.description,
                assignedToId: task.assignedToId || '',
                dueDate: dueDate,
                status: task.status,
            });
        } else {
            setFormData(initialFormState);
        }
    }, [task, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | { target: { value: string; name?: string } }) => {
        const { name, value } = e.target;
        if (!name) return;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.status) return;
        // Send date in ISO 8601 format (YYYY-MM-DD)
        const dueDate = formData.dueDate;

        const payload: any = {
            id: task?.id,
            title: formData.title,
            description: formData.description,
            dueDate: dueDate,
            status: formData.status,
        };
        // Only include assignedToId if it's not empty
        if (formData.assignedToId) {
            payload.assignedToId = formData.assignedToId;
        }
        onSave(payload);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
                <form onSubmit={handleSubmit}>
                    <div className="p-6">
                        <h3 className="text-lg font-bold text-slate-900">
                            {task ? t('secretariat.tasks.modal.editTitle') : t('secretariat.tasks.modal.addTitle')}
                        </h3>
                        <div className="mt-4 space-y-4">
                            <div>
                                <label htmlFor="title" className="block text-sm font-medium text-slate-700">{t('secretariat.tasks.table.title')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input type="text" name="title" id="title" value={formData.title} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                            </div>
                             <div>
                                <label htmlFor="description" className="block text-sm font-medium text-slate-700">{t('configuration.form.description')}</label>
                                <textarea name="description" id="description" value={formData.description} onChange={handleChange} rows={3} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm"></textarea>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-slate-700">{t('secretariat.tasks.table.assignedTo')}</label>
                                    <ErpSelect
                                        value={formData.assignedToId}
                                        onChange={(val) => setFormData(prev => ({ ...prev, assignedToId: val }))}
                                        ariaLabel={t('secretariat.tasks.table.assignedTo')}
                                        placeholder="-- Not assigned --"
                                        clearable
                                        className="mt-1 w-full"
                                        options={[
                                            { value: '', label: '-- Not assigned --' },
                                            ...employees.map(emp => ({
                                                value: emp.id,
                                                label: `${emp.firstName} ${emp.lastName}`,
                                            })),
                                        ]}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="dueDate" className="block text-sm font-medium text-slate-700">{t('secretariat.tasks.table.dueDate')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <input type="date" name="dueDate" id="dueDate" value={formData.dueDate} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700">{t('secretariat.tasks.table.status')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <ErpSelect<SecretariatTaskStatus>
                                    value={formData.status}
                                    onChange={(val) => setFormData(prev => ({ ...prev, status: val }))}
                                    ariaLabel={t('secretariat.tasks.table.status')}
                                    required
                                    className="mt-1 w-full"
                                    options={Object.values(SecretariatTaskStatus).map(s => ({
                                        value: s,
                                        label: t(`secretariat.tasks.statuses.${s}`),
                                    }))}
                                />
                            </div>
                        </div>
                    </div>
                    <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
                        <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors">{t('common.cancel')}</button>
                        <button type="submit" className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">{t('common.save')}</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default TaskFormModal;