import React, { useEffect, useState } from 'react';
import { Contact } from '../../types';
import { UpdateContactProfilePayload } from '../../services/apiCrm/apicontacts';
import { useI18n } from '../../i18n';

interface ProfileViewProps {
    customer: Contact;
    isSaving?: boolean;
    onUpdateClient: (clientData: UpdateContactProfilePayload) => Promise<void> | void;
}

const ProfileView: React.FC<ProfileViewProps> = ({ customer, isSaving = false, onUpdateClient }) => {
    const { t } = useI18n();
    const [formData, setFormData] = useState({
        contactName: customer.contactName ?? '',
        company: customer.company ?? '',
        email: customer.email ?? '',
        phone: customer.phone ?? '',
        address: customer.address ?? '',
        niu: customer.niu ?? '',
        rccm: customer.rccm ?? '',
    });

    useEffect(() => {
        setFormData({
            contactName: customer.contactName ?? '',
            company: customer.company ?? '',
            email: customer.email ?? '',
            phone: customer.phone ?? '',
            address: customer.address ?? '',
            niu: customer.niu ?? '',
            rccm: customer.rccm ?? '',
        });
    }, [customer]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await onUpdateClient({
            contactName: formData.contactName.trim(),
            company: formData.company.trim(),
            email: formData.email.trim() || undefined,
            phone: formData.phone.trim(),
            address: formData.address.trim(),
            niu: formData.niu.trim(),
            rccm: formData.rccm.trim(),
        });
    };

    return (
        <div>
            <h2 className="text-xl font-bold mb-4 text-slate-900">{t('customerAccount.personalInfo')}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-700">{t('ecommerce.fullName')}</label>
                        <input
                            type="text"
                            name="contactName"
                            value={formData.contactName}
                            onChange={handleChange}
                            required
                            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-slate-700">{t('configuration.form.company')}</label>
                        <input
                            type="text"
                            name="company"
                            value={formData.company}
                            onChange={handleChange}
                            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-700">{t('ecommerce.email')}</label>
                        <input
                            type="email"
                            name="email"
                            value={formData.email}
                            onChange={handleChange}
                            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-slate-700">{t('clients.phone')}</label>
                        <input
                            type="tel"
                            name="phone"
                            value={formData.phone}
                            onChange={handleChange}
                            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-slate-700">{t('ecommerce.deliveryAddress')}</label>
                    <input
                        type="text"
                        name="address"
                        value={formData.address}
                        onChange={handleChange}
                        className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                    />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div>
                        <label className="block text-sm font-medium text-slate-700">NIU</label>
                        <input
                            type="text"
                            name="niu"
                            value={formData.niu}
                            onChange={handleChange}
                            placeholder="M0..."
                            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-slate-700">RCCM</label>
                        <input
                            type="text"
                            name="rccm"
                            value={formData.rccm}
                            onChange={handleChange}
                            placeholder="RC/..."
                            className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                    </div>
                </div>

                <div className="text-right pt-2">
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="px-6 py-2.5 bg-[#c6e911] text-slate-900 font-bold rounded-lg hover:bg-[#adc40f] disabled:opacity-50"
                    >
                        {isSaving ? t('common.saving') : t('customerAccount.saveChanges')}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default ProfileView;
