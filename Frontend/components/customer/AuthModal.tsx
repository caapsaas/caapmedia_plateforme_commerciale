import React, { useEffect, useRef, useState } from 'react';
import {
    AlertCircle,
    ArrowLeft,
    Building2,
    CheckCircle2,
    Loader2,
    Mail,
    MapPin,
    Phone,
    RefreshCw,
    User,
    X,
} from 'lucide-react';
import PasswordInput from '../ui/PasswordInput';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import {
    ContactRegisterData,
    forgotContactPassword,
    resetContactPasswordWithToken,
    verifyContactResetOtp,
} from '../../services/apiCrm/apicontacts';

type SignupFormData = Omit<ContactRegisterData, 'subsidiaryId' | 'since' | 'isVerified'>;
type ModalView = 'login' | 'signup' | 'forgotPassword' | 'verifyOtp' | 'resetPassword';

interface AuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    onLogin: (email: string, password: string) => Promise<'SUCCESS' | 'NOT_VERIFIED' | 'FAILED'>;
    onRegister: (
        data: SignupFormData,
    ) => Promise<'SUCCESS' | 'FAILED' | { status: 'SUCCESS' | 'FAILED'; message?: string }>;
    onAuthSuccess: () => void;
    onVerifyAccount?: (email: string) => void;
    initialView?: 'login' | 'signup';
    initialResetToken?: string | null;
}

const INPUT_CLASS =
    'block w-full border rounded-lg shadow-sm py-2 px-4 text-sm text-slate-900 bg-white placeholder:text-slate-400 border-slate-300 focus:outline-none focus-visible:outline-none focus:border-[#c6e911] focus:ring-2 focus:ring-[#c6e911]/20 transition-colors duration-200';

const LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1';

const OTP_LENGTH = 6;

const OtpCodeInput: React.FC<{
    value: string;
    onChange: (next: string) => void;
    disabled?: boolean;
}> = ({ value, onChange, disabled }) => {
    const refs = useRef<Array<HTMLInputElement | null>>([]);
    const digits = Array.from({ length: OTP_LENGTH }, (_, idx) => value[idx] ?? '');

    const updateDigit = (index: number, raw: string) => {
        const clean = raw.replace(/\D/g, '');
        if (!clean) {
            const next = digits.map((d, i) => (i === index ? '' : d)).join('');
            onChange(next);
            return;
        }
        if (clean.length > 1) {
            const pasted = clean.slice(0, OTP_LENGTH);
            onChange(pasted);
            refs.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
            return;
        }
        const arr = [...digits];
        arr[index] = clean;
        onChange(arr.join(''));
        if (index < OTP_LENGTH - 1) {
            refs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && !digits[index] && index > 0) {
            refs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowLeft' && index > 0) {
            refs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
            refs.current[index + 1]?.focus();
        }
    };

    return (
        <div
            className="grid grid-cols-6 gap-2"
            onPaste={(e) => {
                const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
                if (pasted) {
                    e.preventDefault();
                    onChange(pasted);
                    refs.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
                }
            }}
        >
            {digits.map((digit, index) => (
                <input
                    key={index}
                    ref={(el) => {
                        refs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    maxLength={OTP_LENGTH}
                    value={digit}
                    disabled={disabled}
                    autoFocus={index === 0}
                    aria-label={`Chiffre ${index + 1}`}
                    onChange={(e) => updateDigit(index, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(index, e)}
                    className="h-12 w-full rounded-lg border border-slate-300 bg-white shadow-sm text-center text-lg font-bold tracking-wider text-slate-900 transition-colors duration-200 focus:outline-none focus-visible:outline-none focus:border-[#c6e911] focus:ring-2 focus:ring-[#c6e911]/20 disabled:bg-slate-50 disabled:opacity-60"
                />
            ))}
        </div>
    );
};

const OtpStepIndicator: React.FC<{ step: 1 | 2 | 3 }> = ({ step }) => (
    <div className="flex items-center gap-1.5">
        {[1, 2, 3].map((idx) => (
            <span
                key={idx}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                    idx <= step ? 'bg-[#c6e911]' : 'bg-slate-200'
                }`}
            />
        ))}
    </div>
);

const AuthModal: React.FC<AuthModalProps> = ({
    isOpen,
    onClose,
    onLogin,
    onRegister,
    onAuthSuccess,
    onVerifyAccount,
    initialView = 'login',
    initialResetToken = null,
}) => {
    const { t } = useI18n();
    const toast = useToast();
    const [view, setView] = useState<ModalView>(initialResetToken ? 'resetPassword' : initialView);
    const [error, setError] = useState('');
    const [infoBanner, setInfoBanner] = useState('');
    const [showVerificationPrompt, setShowVerificationPrompt] = useState(false);
    const [resetEmail, setResetEmail] = useState('');
    const [isBusy, setIsBusy] = useState(false);
    const [resendCooldown, setResendCooldown] = useState(0);
    const [resetToken, setResetToken] = useState(initialResetToken ?? '');
    const [resetNewPassword, setResetNewPassword] = useState('');
    const [resetConfirmPassword, setResetConfirmPassword] = useState('');

    const [loginData, setLoginData] = useState({ email: '', password: '' });
    const [signupData, setSignupData] = useState({
        contactName: '',
        company: '',
        email: '',
        phone: '',
        password: '',
        confirmPassword: '',
        address: '',
    });

    useEffect(() => {
        if (initialResetToken) {
            setResetToken(initialResetToken);
            setView('resetPassword');
        } else if (isOpen) {
            setError('');
            setInfoBanner('');
            setShowVerificationPrompt(false);
            setView(initialView);
        }
    }, [initialResetToken, isOpen, initialView]);

    useEffect(() => {
        if (resendCooldown <= 0) return;
        const timer = window.setInterval(() => {
            setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [resendCooldown]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isBusy) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, isBusy, onClose]);

    const handleLoginChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setLoginData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSignupChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSignupData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const switchView = (nextView: ModalView) => {
        setError('');
        setInfoBanner('');
        setShowVerificationPrompt(false);
        setView(nextView);
    };

    const handleLoginSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setInfoBanner('');
        setShowVerificationPrompt(false);
        setIsBusy(true);
        try {
            const result = await onLogin(loginData.email.trim(), loginData.password);
            if (result === 'SUCCESS') {
                toast.success('Connexion réussie !', 'Redirection vers votre espace client...');
                onAuthSuccess();
            } else if (result === 'NOT_VERIFIED') {
                toast.warning('Compte non vérifié', 'Veuillez vérifier votre compte avant de vous connecter.');
                setShowVerificationPrompt(true);
            } else {
                const msg = t('login.errorIncorrectCredentials');
                setError(msg);
                toast.error('Erreur de connexion', msg);
            }
        } finally {
            setIsBusy(false);
        }
    };

    const handleSignupSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setInfoBanner('');
        if (signupData.password.length < 8) {
            setError(t('customerAccount.passwordMinLength'));
            return;
        }
        if (signupData.password !== signupData.confirmPassword) {
            setError(t('popups.passwordMismatch'));
            return;
        }
        setIsBusy(true);
        try {
            const { confirmPassword: _confirm, ...payload } = signupData;
            const result = await onRegister(payload);
            const status = typeof result === 'string' ? result : result.status;
            if (status === 'SUCCESS') {
                toast.success('Compte créé !', 'Bienvenue dans votre espace client.');
                onAuthSuccess();
            } else {
                const errMsg =
                    (typeof result === 'object' && result.message) ||
                    "Une erreur est survenue lors de l'inscription. Veuillez réessayer.";
                setError(errMsg);
                toast.error("Erreur d'inscription", errMsg);
            }
        } finally {
            setIsBusy(false);
        }
    };

    const handleVerifyClick = () => {
        if (onVerifyAccount) {
            onVerifyAccount(loginData.email);
            setShowVerificationPrompt(false);
            toast.success('Compte vérifié !', 'Vous pouvez maintenant vous connecter.');
        }
    };

    const sendOtpToEmail = async (email: string) => {
        const cleaned = email.trim();
        const res = await forgotContactPassword(cleaned);
        setResetEmail(cleaned);
        setResetToken('');
        setInfoBanner(t('customerAccount.otpSentBanner', { email: cleaned }));
        setResendCooldown(60);
        setView('verifyOtp');
        toast.info(t('customerAccount.otpForgotTitle'), res.message);
    };

    const handleForgotPassword = () => {
        setError('');
        setInfoBanner('');
        setResetEmail(loginData.email.trim());
        setResetToken('');
        setView('forgotPassword');
    };

    // Étape 1 : saisir l'email et envoyer le code OTP
    const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setIsBusy(true);
        try {
            await sendOtpToEmail(resetEmail);
        } catch (err: any) {
            setError(err?.response?.data?.message || t('quoteRequest.sendError'));
        } finally {
            setIsBusy(false);
        }
    };

    const handleResendOtp = async () => {
        if (!resetEmail.trim() || resendCooldown > 0 || isBusy) return;
        setError('');
        setIsBusy(true);
        try {
            await sendOtpToEmail(resetEmail);
        } catch (err: any) {
            setError(err?.response?.data?.message || t('quoteRequest.sendError'));
        } finally {
            setIsBusy(false);
        }
    };

    // Étape 2 : valider le code OTP à 6 chiffres avant de demander le mot de passe
    const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const cleanCode = resetToken.trim();
        if (cleanCode.length !== OTP_LENGTH) {
            setError(t('customerAccount.otpInvalidLength'));
            return;
        }
        setIsBusy(true);
        try {
            await verifyContactResetOtp({ email: resetEmail.trim(), code: cleanCode });
            setInfoBanner('');
            setResetNewPassword('');
            setResetConfirmPassword('');
            setView('resetPassword');
        } catch (err: any) {
            setError(err?.response?.data?.message || t('customerAccount.passwordChangeError'));
        } finally {
            setIsBusy(false);
        }
    };

    // Étape 3 : définir le nouveau mot de passe et sa confirmation
    const handleResetPasswordSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (resetNewPassword.length < 8) {
            setError(t('customerAccount.passwordMinLength'));
            return;
        }
        if (resetNewPassword !== resetConfirmPassword) {
            setError(t('popups.passwordMismatch'));
            return;
        }
        setIsBusy(true);
        try {
            const cleanCode = resetToken.trim();
            const payload = /^\d{6}$/.test(cleanCode)
                ? { email: resetEmail.trim(), code: cleanCode, newPassword: resetNewPassword }
                : { token: cleanCode, newPassword: resetNewPassword };
            const res = await resetContactPasswordWithToken(payload);
            toast.success(t('customerAccount.changePassword'), res.message || t('customerAccount.passwordResetSuccessToast'));
            setLoginData((prev) => ({ ...prev, email: resetEmail.trim() || prev.email, password: '' }));
            setResetNewPassword('');
            setResetConfirmPassword('');
            setResetToken('');
            setInfoBanner(t('customerAccount.passwordResetSuccessToast'));
            setView('login');
        } catch (err: any) {
            setError(err?.response?.data?.message || t('customerAccount.passwordChangeError'));
        } finally {
            setIsBusy(false);
        }
    };

    if (!isOpen) return null;

    const isWide = view === 'signup';
    const isAuthTabView = view === 'login' || view === 'signup';

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
        >
            <div
                className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-modal-in transition-[max-width] duration-200 ${
                    isWide ? 'max-w-xl' : 'max-w-md'
                }`}
            >
                {/* Header avec Logo CaapMedia */}
                <div className="flex items-start justify-between border-b border-slate-100 bg-slate-50/70 px-6 pb-4 pt-5">
                    <div className="flex items-center gap-3">
                        <img
                            src="/CaaMedia.png"
                            alt="CaapMedia Logo"
                            className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-white object-cover shadow-sm"
                        />
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                CAAP Media · {t('customerAccount.myAccount')}
                            </p>
                            <h3 className="text-lg font-bold leading-tight text-slate-900">
                                {view === 'login' && t('customerAccount.loginTitle')}
                                {view === 'signup' && t('customerAccount.signupTitle')}
                                {view === 'forgotPassword' && t('customerAccount.otpForgotTitle')}
                                {view === 'verifyOtp' && t('customerAccount.verifyOtpTitle')}
                                {view === 'resetPassword' && t('customerAccount.resetPasswordTitle')}
                            </h3>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isBusy}
                        aria-label={t('common.close')}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-50"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Onglets Connexion / Créer un compte */}
                {isAuthTabView && (
                    <div className="px-6 pt-4">
                        <p className="mb-3 text-xs text-slate-500">{t('customerAccount.portalSubtitle')}</p>
                        <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                            <button
                                type="button"
                                onClick={() => switchView('login')}
                                className={`rounded-lg py-2 text-sm font-semibold transition-colors duration-150 ${
                                    view === 'login'
                                        ? 'bg-white text-slate-900 shadow-sm'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                {t('customerAccount.login')}
                            </button>
                            <button
                                type="button"
                                onClick={() => switchView('signup')}
                                className={`rounded-lg py-2 text-sm font-semibold transition-colors duration-150 ${
                                    view === 'signup'
                                        ? 'bg-white text-slate-900 shadow-sm'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                {t('customerAccount.signup')}
                            </button>
                        </div>
                    </div>
                )}

                {/* Connexion */}
                {view === 'login' && (
                    <form onSubmit={handleLoginSubmit} className="space-y-4 p-6 pt-4">
                        {infoBanner && (
                            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                <span>{infoBanner}</span>
                            </div>
                        )}
                        <div>
                            <label className={LABEL_CLASS}>
                                {t('customerAccount.email')} <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="email"
                                    name="email"
                                    value={loginData.email}
                                    onChange={handleLoginChange}
                                    required
                                    autoComplete="email"
                                    placeholder="client@entreprise.cm"
                                    className={`${INPUT_CLASS} pl-10`}
                                />
                            </div>
                        </div>
                        <div>
                            <div className="mb-1 flex items-center justify-between">
                                <label className="text-sm font-medium text-slate-700">
                                    {t('customerAccount.password')} <span className="text-red-500">*</span>
                                </label>
                                <button
                                    type="button"
                                    onClick={handleForgotPassword}
                                    className="text-xs font-semibold text-slate-600 underline decoration-[#84CC16] underline-offset-2 hover:text-slate-900"
                                >
                                    {t('login.forgotPassword')}
                                </button>
                            </div>
                            <PasswordInput
                                name="password"
                                value={loginData.password}
                                onChange={handleLoginChange}
                                required
                                autoComplete="current-password"
                                className={INPUT_CLASS}
                            />
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                            >
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        {showVerificationPrompt && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center text-xs text-amber-900">
                                <p>Votre compte n'est pas activé.</p>
                                <button type="button" onClick={handleVerifyClick} className="mt-1 font-bold underline">
                                    Cliquez ici pour vérifier votre compte.
                                </button>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isBusy}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#c6e911] px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-[#b5d60e] disabled:opacity-60"
                        >
                            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                            <span>{t('customerAccount.loginAction')}</span>
                        </button>
                    </form>
                )}

                {/* Inscription */}
                {view === 'signup' && (
                    <form onSubmit={handleSignupSubmit} className="max-h-[72vh] space-y-3.5 overflow-y-auto p-6 pt-4">
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <div>
                                <label className={LABEL_CLASS}>
                                    {t('customerAccount.name')} <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        name="contactName"
                                        value={signupData.contactName}
                                        onChange={handleSignupChange}
                                        required
                                        className={`${INPUT_CLASS} pl-10`}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className={LABEL_CLASS}>
                                    {t('configuration.form.company')} <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        name="company"
                                        value={signupData.company}
                                        onChange={handleSignupChange}
                                        required
                                        className={`${INPUT_CLASS} pl-10`}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className={LABEL_CLASS}>
                                    {t('customerAccount.email')} <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="email"
                                        name="email"
                                        value={signupData.email}
                                        onChange={handleSignupChange}
                                        required
                                        autoComplete="email"
                                        className={`${INPUT_CLASS} pl-10`}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className={LABEL_CLASS}>
                                    {t('configuration.form.phone')} <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="tel"
                                        name="phone"
                                        value={signupData.phone}
                                        onChange={handleSignupChange}
                                        required
                                        className={`${INPUT_CLASS} pl-10`}
                                    />
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className={LABEL_CLASS}>
                                {t('customerAccount.address')} <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    name="address"
                                    value={signupData.address}
                                    onChange={handleSignupChange}
                                    required
                                    className={`${INPUT_CLASS} pl-10`}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <div>
                                <label className={LABEL_CLASS}>
                                    {t('customerAccount.password')} <span className="text-red-500">*</span>
                                </label>
                                <PasswordInput
                                    name="password"
                                    value={signupData.password}
                                    onChange={handleSignupChange}
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                    placeholder={t('customerAccount.passwordHintMin')}
                                    className={INPUT_CLASS}
                                />
                            </div>
                            <div>
                                <label className={LABEL_CLASS}>
                                    {t('customerAccount.confirmPassword')} <span className="text-red-500">*</span>
                                </label>
                                <PasswordInput
                                    id="confirmPassword"
                                    name="confirmPassword"
                                    value={signupData.confirmPassword}
                                    onChange={handleSignupChange}
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                    className={INPUT_CLASS}
                                />
                            </div>
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                            >
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isBusy}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#c6e911] px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-[#b5d60e] disabled:opacity-60"
                        >
                            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                            <span>{t('customerAccount.signupAction')}</span>
                        </button>
                    </form>
                )}

                {/* Étape 1/3 : Définir l'e-mail pour recevoir l'OTP */}
                {view === 'forgotPassword' && (
                    <form onSubmit={handleForgotPasswordSubmit} className="space-y-4 p-6">
                        <OtpStepIndicator step={1} />
                        <p className="text-sm text-slate-600">{t('customerAccount.otpForgotSubtitle')}</p>
                        <div>
                            <label className={LABEL_CLASS}>
                                {t('customerAccount.email')} <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="email"
                                    name="email"
                                    value={resetEmail}
                                    onChange={(e) => setResetEmail(e.target.value)}
                                    required
                                    autoFocus
                                    placeholder="client@entreprise.cm"
                                    className={`${INPUT_CLASS} pl-10`}
                                />
                            </div>
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                            >
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isBusy}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#c6e911] px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-[#b5d60e] disabled:opacity-60"
                        >
                            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                            <span>{t('customerAccount.sendOtpButton')}</span>
                        </button>

                        <div className="pt-1 text-center text-xs">
                            <button
                                type="button"
                                onClick={() => switchView('login')}
                                className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                <span>{t('forgotPassword.backToLogin')}</span>
                            </button>
                        </div>
                    </form>
                )}

                {/* Étape 2/3 : Saisir et valider le code OTP à 6 chiffres */}
                {view === 'verifyOtp' && (
                    <form onSubmit={handleVerifyOtpSubmit} className="space-y-4 p-6">
                        <OtpStepIndicator step={2} />
                        {infoBanner && (
                            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                <span>{infoBanner}</span>
                            </div>
                        )}
                        <p className="text-sm text-slate-600">
                            {t('customerAccount.verifyOtpSubtitle', { email: resetEmail })}
                        </p>

                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <label className="text-sm font-medium text-slate-700">
                                    {t('customerAccount.resetCodeLabel')}
                                </label>
                                <button
                                    type="button"
                                    disabled={resendCooldown > 0 || isBusy}
                                    onClick={handleResendOtp}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <RefreshCw className="h-3 w-3" />
                                    <span>
                                        {resendCooldown > 0
                                            ? t('customerAccount.resendOtpIn', { seconds: resendCooldown })
                                            : t('customerAccount.resendOtp')}
                                    </span>
                                </button>
                            </div>
                            <OtpCodeInput value={resetToken} onChange={setResetToken} disabled={isBusy} />
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                            >
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isBusy}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#c6e911] px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-[#b5d60e] disabled:opacity-60"
                        >
                            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                            <span>{t('customerAccount.verifyOtpButton')}</span>
                        </button>

                        <div className="flex items-center justify-between pt-1 text-xs">
                            <button
                                type="button"
                                onClick={() => switchView('forgotPassword')}
                                className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                <span>{t('customerAccount.changeResetEmail')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => switchView('login')}
                                className="font-semibold text-slate-500 hover:text-slate-900"
                            >
                                {t('forgotPassword.backToLogin')}
                            </button>
                        </div>
                    </form>
                )}

                {/* Étape 3/3 : Définir le nouveau mot de passe après validation de l'OTP */}
                {view === 'resetPassword' && (
                    <form onSubmit={handleResetPasswordSubmit} className="space-y-4 p-6">
                        <OtpStepIndicator step={3} />
                        <p className="text-sm text-slate-600">{t('customerAccount.newPasswordSubtitle')}</p>

                        <div>
                            <label className={LABEL_CLASS}>
                                {t('customerAccount.newPassword')} <span className="text-red-500">*</span>
                            </label>
                            <PasswordInput
                                value={resetNewPassword}
                                onChange={(e) => setResetNewPassword(e.target.value)}
                                required
                                autoFocus
                                minLength={8}
                                autoComplete="new-password"
                                placeholder={t('customerAccount.passwordHintMin')}
                                className={INPUT_CLASS}
                            />
                        </div>

                        <div>
                            <label className={LABEL_CLASS}>
                                {t('customerAccount.confirmPassword')} <span className="text-red-500">*</span>
                            </label>
                            <PasswordInput
                                value={resetConfirmPassword}
                                onChange={(e) => setResetConfirmPassword(e.target.value)}
                                required
                                minLength={8}
                                autoComplete="new-password"
                                className={INPUT_CLASS}
                            />
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                            >
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isBusy}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#c6e911] px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-[#b5d60e] disabled:opacity-60"
                        >
                            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                            <span>{t('customerAccount.resetPasswordButton')}</span>
                        </button>

                        <div className="pt-1 text-center text-xs">
                            <button
                                type="button"
                                onClick={() => switchView('login')}
                                className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                <span>{t('forgotPassword.backToLogin')}</span>
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
};

export default AuthModal;
