import React from 'react';
import { EquipmentStatus } from '../../types';

export type EquipmentVisualKind = 'printer' | 'cutter' | 'vehicle' | 'machine';

export function getEquipmentVisualKind(name: string): EquipmentVisualKind {
  const n = name.toLocaleLowerCase();
  if (/camion|truck|van|voiture|véhicule|vehicule|livraison|moto|utilitaire/.test(n)) return 'vehicle';
  if (/massicot|découpe|decoupe|plot|cisaill|cutter|laser|fraiseuse/.test(n)) return 'cutter';
  if (/imprim|traceur|press|offset|numérique|numerique|ricoh|canon|epson|roland|konica|xerox|hp/.test(n)) {
    return 'printer';
  }
  return 'machine';
}

const ACCENT_BY_STATUS: Record<EquipmentStatus, { stroke: string; fill: string; soft: string; text: string }> = {
  [EquipmentStatus.OPERATIONAL]: {
    stroke: '#059669',
    fill: '#10B981',
    soft: '#ECFDF5',
    text: 'text-emerald-700',
  },
  [EquipmentStatus.NEEDS_MAINTENANCE]: {
    stroke: '#D97706',
    fill: '#F59E0B',
    soft: '#FFFBEB',
    text: 'text-amber-700',
  },
  [EquipmentStatus.OUT_OF_SERVICE]: {
    stroke: '#DC2626',
    fill: '#EF4444',
    soft: '#FEF2F2',
    text: 'text-red-700',
  },
};

export const EquipmentIllustration: React.FC<{
  name: string;
  status: EquipmentStatus;
  size?: 'sm' | 'md' | 'lg';
}> = ({ name, status, size = 'md' }) => {
  const kind = getEquipmentVisualKind(name);
  const palette = ACCENT_BY_STATUS[status] ?? ACCENT_BY_STATUS[EquipmentStatus.OPERATIONAL];
  const dims =
    size === 'lg' ? 'w-40 h-28' : size === 'sm' ? 'w-12 h-10' : 'w-20 h-14';

  return (
    <div
      className={`inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] shrink-0 ${
        size === 'lg' ? 'p-4' : size === 'sm' ? 'p-1.5' : 'p-2.5'
      }`}
      style={{ backgroundColor: palette.soft }}
      aria-hidden="true"
    >
      {kind === 'vehicle' && (
        <svg viewBox="0 0 120 72" className={dims} fill="none">
          <rect x="8" y="14" width="66" height="36" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="14" y="20" width="54" height="24" rx="2" fill={palette.fill} fillOpacity="0.16" />
          <path d="M74 22H97L110 35V50H74V22Z" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="2" strokeLinejoin="round" />
          <path d="M80 27H94L103 36H80V27Z" fill={palette.fill} fillOpacity="0.22" />
          <circle cx="28" cy="54" r="9" fill="#1E293B" />
          <circle cx="28" cy="54" r="4" fill="#E2E8F0" />
          <circle cx="92" cy="54" r="9" fill="#1E293B" />
          <circle cx="92" cy="54" r="4" fill="#E2E8F0" />
          <circle cx="18" cy="32" r="3" fill={palette.fill} />
        </svg>
      )}
      {kind === 'printer' && (
        <svg viewBox="0 0 120 72" className={dims} fill="none">
          <rect x="26" y="8" width="68" height="16" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="12" y="22" width="96" height="30" rx="5" fill="#FFFFFF" stroke="#64748B" strokeWidth="2" />
          <rect x="20" y="30" width="54" height="10" rx="2" fill={palette.fill} fillOpacity="0.18" />
          <rect x="28" y="46" width="64" height="18" rx="2" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="2" />
          <line x1="36" y1="53" x2="84" y2="53" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
          <line x1="36" y1="58" x2="70" y2="58" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
          <circle cx="94" cy="35" r="4" fill={palette.fill} />
        </svg>
      )}
      {kind === 'cutter' && (
        <svg viewBox="0 0 120 72" className={dims} fill="none">
          <rect x="14" y="42" width="92" height="18" rx="4" fill="#FFFFFF" stroke="#64748B" strokeWidth="2" />
          <rect x="22" y="14" width="76" height="28" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <path d="M22 28H98" stroke={palette.stroke} strokeWidth="2.5" strokeDasharray="4 3" />
          <path d="M54 14V40L60 44L66 40V14H54Z" fill={palette.fill} fillOpacity="0.25" stroke={palette.stroke} strokeWidth="1.5" />
          <circle cx="94" cy="51" r="3.5" fill={palette.fill} />
        </svg>
      )}
      {kind === 'machine' && (
        <svg viewBox="0 0 120 72" className={dims} fill="none">
          <rect x="16" y="16" width="88" height="42" rx="6" fill="#FFFFFF" stroke="#64748B" strokeWidth="2" />
          <rect x="24" y="24" width="44" height="26" rx="3" fill={palette.fill} fillOpacity="0.16" stroke={palette.stroke} strokeWidth="1.5" />
          <circle cx="46" cy="37" r="7" stroke={palette.stroke} strokeWidth="2" />
          <circle cx="46" cy="37" r="2.5" fill={palette.fill} />
          <rect x="76" y="24" width="20" height="8" rx="2" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
          <circle cx="80" cy="44" r="3.5" fill={palette.fill} />
          <circle cx="92" cy="44" r="3.5" fill="#CBD5E1" />
        </svg>
      )}
    </div>
  );
};

export const MaintenanceCycleBar: React.FC<{
  lastDate: string;
  nextDate: string;
}> = ({ lastDate, nextDate }) => {
  const now = Date.now();
  const last = new Date(lastDate).getTime();
  const next = new Date(nextDate).getTime();
  const validRange = !isNaN(last) && !isNaN(next) && next > last;
  const elapsedPct = validRange
    ? Math.max(0, Math.min(100, Math.round(((now - last) / (next - last)) * 100)))
    : next < now
      ? 100
      : 35;
  const daysLeft = !isNaN(next) ? Math.ceil((next - now) / (1000 * 60 * 60 * 24)) : 0;
  const overdue = daysLeft < 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-500 font-medium">Cycle d&apos;entretien</span>
        <span className={`font-semibold tabular-nums ${overdue ? 'text-red-600' : daysLeft <= 14 ? 'text-amber-600' : 'text-emerald-700'}`}>
          {overdue ? `${Math.abs(daysLeft)} j de retard` : daysLeft === 0 ? "Échéance aujourd'hui" : `Dans ${daysLeft} j`}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            overdue ? 'bg-red-500' : elapsedPct > 80 ? 'bg-amber-400' : 'bg-emerald-500'
          }`}
          style={{ width: `${elapsedPct}%` }}
        />
      </div>
    </div>
  );
};
