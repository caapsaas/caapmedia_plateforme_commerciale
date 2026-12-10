import React, { useEffect, useState } from 'react';
import {
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  MapPin,
  Lock,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { isAxiosError } from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useI18n } from '../i18n';
import { submitQrPointage } from '../services/apihr/apiAttendance';
import ErpSelect from '../components/ui/ErpSelect';

function getPointageError(error: unknown) {
  if (
    !isAxiosError<{ code?: string; message?: { code?: string } | string | string[] }>(
      error,
    )
  ) {
    return { key: 'unavailable', distanceMeters: undefined as number | undefined };
  }
  if (!error.response) {
    return {
      key: error.code === 'ERR_NETWORK' ? 'network' : 'unavailable',
      distanceMeters: undefined,
    };
  }

  const { data, status } = error.response;
  const message = data?.message as
    | { code?: string; distanceMeters?: number }
    | string
    | string[]
    | undefined;
  const code =
    data?.code ??
    (message && !Array.isArray(message) && typeof message === 'object'
      ? message.code
      : undefined);
  const distanceMeters =
    message && !Array.isArray(message) && typeof message === 'object'
      ? message.distanceMeters
      : undefined;

  switch (code) {
    case 'QR_EXPIRED':
      return { key: 'invalidQr', distanceMeters };
    case 'QR_REVOKED':
      return { key: 'replacedQr', distanceMeters };
    case 'ALREADY_CHECKED_IN':
      return { key: 'alreadyArrived', distanceMeters };
    case 'INVALID_DEPARTURE':
      return { key: 'invalidDeparture', distanceMeters };
    case 'INVALID_PIN':
      return { key: 'invalidPin', distanceMeters };
    case 'PIN_REQUIRED':
      return { key: 'pinRequired', distanceMeters };
    case 'PIN_NOT_CONFIGURED':
      return { key: 'pinNotConfigured', distanceMeters };
    case 'PIN_LOCKED':
      return { key: 'pinLocked', distanceMeters };
    case 'GEOLOCATION_REQUIRED':
      return { key: 'geolocationRequired', distanceMeters };
    case 'OUTSIDE_GEOFENCE':
      return { key: 'outsideGeofence', distanceMeters };
    case 'MOBILE_REQUIRED':
      return { key: 'mobileRequired', distanceMeters };
    case 'LOW_GPS_ACCURACY':
      return { key: 'lowGpsAccuracy', distanceMeters };
  }

  switch (status) {
    case 400:
      return { key: 'invalidInput', distanceMeters };
    case 401:
    case 403:
      return { key: 'forbidden', distanceMeters };
    case 404:
      return { key: 'employeeNotFound', distanceMeters };
    case 429:
      return { key: 'tooManyAttempts', distanceMeters };
    default:
      return { key: 'unavailable', distanceMeters };
  }
}

export function isDesktopPointageDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (typeof uaData?.mobile === 'boolean') {
    return !uaData.mobile;
  }
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua)) {
    return false;
  }
  return /Windows NT|Macintosh|Mac OS X|X11|Linux x86_64|CrOS/i.test(ua);
}

export const PointagePage: React.FC = () => {
  const { t } = useI18n();
  const isDesktop = isDesktopPointageDevice();
  const token =
    new URLSearchParams(window.location.search).get('t')?.trim() || '';
  const queryClient = useQueryClient();

  const [matricule, setMatricule] = useState('');
  const [pin, setPin] = useState('');
  const [action, setAction] = useState<'arrival' | 'departure'>('arrival');
  const [loading, setLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{
    key: string;
    distanceMeters?: number;
  } | null>(null);
  const [success, setSuccess] = useState<Awaited<
    ReturnType<typeof submitQrPointage>
  > | null>(null);

  const [gpsStatus, setGpsStatus] = useState<'waiting' | 'ready' | 'denied'>(
    'waiting',
  );
  const [coords, setCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracyMeters: number;
  } | null>(null);

  const detectLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('denied');
      return;
    }
    setGpsStatus('waiting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
        });
        setGpsStatus('ready');
      },
      () => {
        setGpsStatus('denied');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  useEffect(() => {
    if (!isDesktop) {
      detectLocation();
    }
  }, [isDesktop]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    setSuccess(null);
    const employeeId = matricule.trim();
    if (!employeeId || employeeId.length > 100) {
      setErrorInfo({ key: 'invalidEmployeeId' });
      return;
    }

    setLoading(true);
    try {
      const response = await submitQrPointage({
        token,
        matricule: employeeId,
        action,
        ...(pin.trim() ? { pin: pin.trim() } : {}),
        ...(coords
          ? {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracyMeters: coords.accuracyMeters,
            }
          : {}),
      });
      setSuccess(response);
      setMatricule('');
      setPin('');
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
    } catch (err) {
      setErrorInfo(getPointageError(err));
    } finally {
      setLoading(false);
    }
  };

  if (isDesktop) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-sm p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <Smartphone className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {t('qrPointage.desktopBlockedTitle')}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {t('qrPointage.desktopBlockedDesc')}
          </p>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>CaapMedia ERP</span>
            <Link
              to="/dashboard/secretariat"
              className="font-medium text-[var(--brand-text)] hover:underline"
            >
              Secrétariat
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (token.length < 20 || token.length > 128) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-sm p-8 max-w-md w-full">
          <div className="flex items-center justify-center mb-6">
            <AlertCircle className="w-12 h-12 text-red-500" />
          </div>
          <h1 className="text-2xl font-bold text-center text-slate-900 mb-4">
            {t('qrPointage.invalidLinkTitle')}
          </h1>
          <p className="text-center text-slate-600 text-sm">
            {t(
              token
                ? 'qrPointage.errors.invalidQr'
                : 'qrPointage.errors.missingQr',
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-sm p-6 sm:p-8 max-w-md w-full">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="bg-[var(--brand)] w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 shadow-xs">
            <Clock className="w-7 h-7 text-[var(--brand-foreground)]" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Pointage sécurisé</h1>
          <p className="text-xs text-slate-500 mt-1">
            Matricule employé, code PIN et vérification de présence sur site
          </p>
        </div>

        {/* Statut GPS */}
        <div
          className={`mb-5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
            gpsStatus === 'ready' && coords && coords.accuracyMeters <= 200
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : gpsStatus === 'denied' || (gpsStatus === 'ready' && coords && coords.accuracyMeters > 200)
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 shrink-0" />
            <span className="truncate tabular-nums">
              {gpsStatus === 'ready' && coords
                ? coords.accuracyMeters > 200
                  ? t('qrPointage.lowGpsWarning', { meters: coords.accuracyMeters })
                  : t('qrPointage.gpsReady', { meters: coords.accuracyMeters })
                : gpsStatus === 'denied'
                  ? t('qrPointage.gpsDenied')
                  : t('qrPointage.gpsWaiting')}
            </span>
          </div>
          <button
            type="button"
            onClick={detectLocation}
            className="shrink-0 rounded px-2 py-1 font-medium hover:bg-white/70 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            GPS
          </button>
        </div>

        {/* Error Message */}
        {errorInfo && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-[var(--radius-md)] p-4 mb-5"
          >
            <div className="flex items-start gap-2.5">
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="text-xs text-red-800 space-y-1">
                <p className="font-semibold">
                  {t(`qrPointage.errors.${errorInfo.key}`)}
                </p>
                {typeof errorInfo.distanceMeters === 'number' && (
                  <p className="tabular-nums font-medium">
                    {t('qrPointage.outsideBadge', {
                      meters: errorInfo.distanceMeters,
                    })}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Success Message */}
        {success && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-[var(--radius-md)] p-4 mb-5">
            <div className="flex items-center gap-2.5 mb-1">
              <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
              <p className="text-emerald-900 font-semibold text-sm">
                {success.message}
              </p>
            </div>
            <p className="text-emerald-800 text-xs">
              {success.employeeName} · Statut : {success.status}
            </p>
            {typeof success.distanceMeters === 'number' && (
              <p className="text-emerald-700 text-xs mt-1 tabular-nums">
                {t('qrPointage.distanceBadge', {
                  meters: success.distanceMeters,
                })}
              </p>
            )}
            {success.duration && (
              <p className="text-emerald-700 text-xs mt-1 tabular-nums">
                Durée : {success.duration}
              </p>
            )}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="matricule"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Matricule Employé <span className="text-red-600">*</span>
            </label>
            <input
              id="matricule"
              type="text"
              value={matricule}
              onChange={(e) => setMatricule(e.target.value)}
              className="w-full h-10 px-3.5 text-sm border border-slate-300 rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)] focus:border-transparent"
              placeholder="Entrez votre matricule"
              disabled={loading}
              required
              autoFocus
            />
          </div>

          <div>
            <label
              htmlFor="pin"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              {t('qrPointage.pinLabel')}
            </label>
            <input
              id="pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              maxLength={8}
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.replace(/\D/g, '').slice(0, 8))
              }
              className="w-full h-10 px-3.5 text-sm tracking-widest tabular-nums border border-slate-300 rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)] focus:border-transparent"
              placeholder={t('qrPointage.pinPlaceholder')}
              disabled={loading}
            />
          </div>

          <div>
            <ErpSelect<'arrival' | 'departure'>
              label="Type de pointage"
              value={action}
              onChange={(val) => setAction(val)}
              options={[
                { value: 'arrival', label: t('qrPointage.arrival') },
                { value: 'departure', label: t('qrPointage.departure') },
              ]}
              disabled={loading}
              size="md"
              className="w-full"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !matricule.trim()}
            className="w-full h-11 bg-[var(--brand)] hover:brightness-95 text-[var(--brand-foreground)] font-semibold rounded-[var(--radius-md)] shadow-xs transition-[filter,transform] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-[var(--brand-foreground)] border-t-transparent rounded-full animate-spin" />
                Traitement...
              </>
            ) : (
              <>
                <CheckCircle className="w-4 h-4" />
                Pointer ma présence
              </>
            )}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>CaapMedia ERP</span>
          <Link
            to="/dashboard/hr"
            className="font-medium text-[var(--brand-text)] hover:underline"
          >
            {t('qrPointage.regularizeLink')}
          </Link>
        </div>
      </div>
    </div>
  );
};

export default PointagePage;
