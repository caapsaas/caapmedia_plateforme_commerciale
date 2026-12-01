import React, { useState } from 'react';
import { changeContactPassword } from '../../services/apiCrm/apicontacts';
import { useToast } from '../../context/ToastContext';
import PasswordInput from '../ui/PasswordInput';
import { useI18n } from '../../i18n';

const SecurityView: React.FC = () => {
    const { t } = useI18n();
    const toast = useToast();
    const [passwords, setPasswords] = useState({
        current: '',
        new: '',
        confirm: '',
    });
    const [error, setError] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setPasswords(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (passwords.new.length < 8) {
            setError(t('customerAccount.passwordMinLength'));
            return;
        }
        if (passwords.new !== passwords.confirm) {
            setError(t('popups.passwordMismatch'));
            return;
        }
        setIsSaving(true);
        try {
            const res = await changeContactPassword({
                currentPassword: passwords.current,
                newPassword: passwords.new,
            });
            toast.success(t('customerAccount.changePassword'), res.message);
            setPasswords({ current: '', new: '', confirm: '' });
        } catch (err: any) {
            const msg = err?.response?.data?.message || t('customerAccount.passwordChangeError');
            setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div>
            <h2 className="text-xl font-bold mb-4 text-slate-900">{t('customerAccount.changePassword')}</h2>
            <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
                <div>
                    <label className="block text-sm font-medium text-slate-700">{t('customerAccount.currentPassword')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                    <PasswordInput name="current" value={passwords.current} onChange={handleChange} required autoComplete="current-password" className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-3"/>
                </div>
                <div>
                    <label className="block text-sm font-medium text-slate-700">{t('customerAccount.newPassword')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                    <PasswordInput name="new" value={passwords.new} onChange={handleChange} required minLength={8} autoComplete="new-password" className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-3"/>
                </div>
                <div>
                    <label className="block text-sm font-medium text-slate-700">{t('customerAccount.confirmPassword')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                    <PasswordInput name="confirm" value={passwords.confirm} onChange={handleChange} required minLength={8} autoComplete="new-password" className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-3"/>
                </div>
                {error && (
                    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 border border-red-200">
                        {error}
                    </p>
                )}
                <div className="text-right pt-2">
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="px-6 py-2.5 bg-[#c6e911] text-slate-900 font-bold rounded-lg hover:bg-[#adc40f] disabled:opacity-50"
                    >
                        {isSaving ? t('common.saving') : t('customerAccount.changePassword')}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default SecurityView;
