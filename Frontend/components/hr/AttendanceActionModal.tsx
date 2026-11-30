import React, { useState, useEffect } from 'react';
import { Subsidiary, Employee, AttendanceRecord, AttendanceStatus } from '../../types';
import { useI18n } from '../../i18n';
import SignaturePad from '../common/SignaturePad';
import ErpSelect from '../ui/ErpSelect';

interface AttendanceActionModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (record: Partial<AttendanceRecord>) => void;
    employees: Employee[];
    subsidiary: Subsidiary;
}

const AttendanceActionModal: React.FC<AttendanceActionModalProps> = ({ isOpen, onClose, onSave, employees, subsidiary }) => {
    const { t } = useI18n();
    const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
    const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
    const [status, setStatus] = useState<AttendanceStatus>(AttendanceStatus.PRESENT);
    const [times, setTimes] = useState({
        arrivalTime: '',
        breakStartTime: '',
        breakEndTime: '',
        departureTime: ''
    });
    const [isSigning, setIsSigning] = useState(false);

    const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setTimes(prev => ({ ...prev, [name]: value }));
    };

    const combineDateTime = (dateStr: string, timeStr: string): string | null => {
        if (!dateStr || !timeStr) return null;
        return new Date(`${dateStr}T${timeStr}`).toISOString();
    };

    const handleSaveSignature = (signature: string) => {
        const selectedEmployee = employees.find(e => e.id === selectedEmployeeId);
        if (!selectedEmployee) return;

        const newRecord: Partial<AttendanceRecord> = {
            employeeId: selectedEmployeeId,
            employeeName: `${selectedEmployee.firstName} ${selectedEmployee.lastName}`,
            attendanceDate: new Date(date).toISOString(),
            status,
            arrivalTime: combineDateTime(date, times.arrivalTime),
            breakStartTime: combineDateTime(date, times.breakStartTime),
            breakEndTime: combineDateTime(date, times.breakEndTime),
            departureTime: combineDateTime(date, times.departureTime),
            signature,
            subsidiaryId: subsidiary.id,
        };
        onSave(newRecord);
        setIsSigning(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedEmployeeId || !status) return;
        setIsSigning(true);
    };
    
    if (!isOpen) return null;

    const selectedEmployee = employees.find(e => e.id === selectedEmployeeId);

    return (
        <>
            <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
                <div className="bg-white rounded-lg shadow-xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
                    <form onSubmit={handleSubmit}>
                        <div className="p-6">
                            <h3 className="text-lg font-bold text-slate-900">
                                {t('hr.attendance.record')}
                            </h3>
                            <div className="mt-4 space-y-4 max-h-[70vh] overflow-y-auto pr-2">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-slate-700">{t('hr.attendance.employee')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                        <ErpSelect
                                            ariaLabel={t('hr.attendance.employee')}
                                            required
                                            value={selectedEmployeeId}
                                            onChange={(val) => setSelectedEmployeeId(val)}
                                            placeholder="Select an employee"
                                            options={employees.map(emp => ({ value: emp.id, label: `${emp.firstName} ${emp.lastName}` }))}
                                            size="md"
                                            className="mt-1 w-full"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="attendanceDate" className="block text-sm font-medium text-slate-700">{t('hr.attendance.date')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                        <input type="date" name="attendanceDate" id="attendanceDate" value={date} onChange={e => setDate(e.target.value)} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700">{t('hr.attendance.status')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <ErpSelect<AttendanceStatus>
                                        ariaLabel={t('hr.attendance.status')}
                                        required
                                        value={status}
                                        onChange={(val) => setStatus(val)}
                                        options={[
                                            { value: AttendanceStatus.PRESENT, label: t('hr.attendance.status_PRESENT') },
                                            { value: AttendanceStatus.ABSENT_JUSTIFIED, label: t('hr.attendance.status_ABSENT_JUSTIFIED') },
                                            { value: AttendanceStatus.ABSENT_UNJUSTIFIED, label: t('hr.attendance.status_ABSENT_UNJUSTIFIED') },
                                            { value: AttendanceStatus.HOLIDAY, label: t('hr.attendance.status_HOLIDAY') },
                                        ]}
                                        size="md"
                                        className="mt-1 w-full"
                                    />
                                </div>
                                {status === 'PRESENT' && (
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label htmlFor="arrivalTime" className="block text-sm font-medium text-slate-700">{t('hr.attendance.arrivalTime')}</label>
                                            <input type="time" name="arrivalTime" id="arrivalTime" value={times.arrivalTime} onChange={handleTimeChange} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                        </div>
                                         <div>
                                            <label htmlFor="departureTime" className="block text-sm font-medium text-slate-700">{t('hr.attendance.departureTime')}</label>
                                            <input type="time" name="departureTime" id="departureTime" value={times.departureTime} onChange={handleTimeChange} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                        </div>
                                         <div>
                                            <label htmlFor="breakStartTime" className="block text-sm font-medium text-slate-700">Début Pause</label>
                                            <input type="time" name="breakStartTime" id="breakStartTime" value={times.breakStartTime} onChange={handleTimeChange} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                        </div>
                                        <div>
                                            <label htmlFor="breakEndTime" className="block text-sm font-medium text-slate-700">Fin Pause</label>
                                            <input type="time" name="breakEndTime" id="breakEndTime" value={times.breakEndTime} onChange={handleTimeChange} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
                            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors">{t('common.cancel')}</button>
                            <button type="submit" disabled={!selectedEmployeeId} className="px-4 py-2 bg-[#c6e911] text-slate-800 rounded-md hover:bg-[#adc40f] transition-colors disabled:bg-slate-400">{t('hr.modals.sign.save')}</button>
                        </div>
                    </form>
                </div>
            </div>

            {isSigning && selectedEmployee && (
                <SignaturePad
                    onSave={handleSaveSignature}
                    onClose={() => setIsSigning(false)}
                    title={t('configuration.modal.recordAttendanceTitle', { employeeName: `${selectedEmployee.firstName} ${selectedEmployee.lastName}` })}
                    clearLabel={t('hr.modals.sign.clear')}
                    saveLabel={t('common.save')}
                />
            )}
        </>
    );
};

export default AttendanceActionModal;