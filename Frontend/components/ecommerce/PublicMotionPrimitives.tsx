import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useInView } from 'react-intersection-observer';
import {
  ArrowRight,
  Check,
  Cpu,
  Globe,
  Layers,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../../i18n';

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  immediate?: boolean;
  as?: 'div' | 'section' | 'article' | 'li' | 'figure';
}

export const Reveal: React.FC<RevealProps> = ({
  children,
  className = '',
  delayMs = 0,
  immediate = false,
  as: Tag = 'div',
}) => {
  const { ref, inView } = useInView({
    triggerOnce: true,
    threshold: 0.05,
    rootMargin: '0px 0px -24px 0px',
    initialInView: immediate,
  });

  const visible = immediate || inView;
  const clampedDelay = Math.min(Math.max(delayMs, 0), 220);

  return (
    <Tag
      ref={ref}
      data-visible={visible ? 'true' : 'false'}
      style={{ '--reveal-delay': `${clampedDelay}ms` } as React.CSSProperties}
      className={`pub-reveal ${className}`}
    >
      {children}
    </Tag>
  );
};

interface DigitalModuleSpec {
  id: 'web' | 'mobile' | 'erp' | 'ui';
  icon: LucideIcon;
  stack: string[];
  deliverables: string[];
}

const DIGITAL_MODULES: DigitalModuleSpec[] = [
  {
    id: 'web',
    icon: Globe,
    stack: ['React', 'TypeScript', 'Interfaces Web', 'API REST'],
    deliverables: ['web.d1', 'web.d2', 'web.d3'],
  },
  {
    id: 'mobile',
    icon: Smartphone,
    stack: ['iOS & Android', 'Applications terrain', 'Géolocalisation'],
    deliverables: ['mobile.d1', 'mobile.d2', 'mobile.d3'],
  },
  {
    id: 'erp',
    icon: Cpu,
    stack: ['Gestion commerciale', 'Stocks & Facturation', 'Multi-sites'],
    deliverables: ['erp.d1', 'erp.d2', 'erp.d3'],
  },
  {
    id: 'ui',
    icon: Layers,
    stack: ['Maquettes UI/UX', 'Design System', 'Accessibilité'],
    deliverables: ['ui.d1', 'ui.d2', 'ui.d3'],
  },
];

export const DigitalAtelierLab: React.FC = () => {
  const { t } = useI18n();
  const [activeId, setActiveId] = useState<DigitalModuleSpec['id']>('web');
  const activeSpec =
    DIGITAL_MODULES.find((item) => item.id === activeId) ?? DIGITAL_MODULES[0];
  const ActiveIcon = activeSpec.icon;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-6 md:p-10">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Présentation sobre + navigation par domaine */}
        <div className="space-y-5 lg:col-span-5">
          <div>
            <p className="text-xs font-medium text-[#4D6100]">
              {t('publicPages.digitalLab.badge')}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-slate-900 md:text-[1.75rem] md:leading-snug">
              {t('publicPages.digitalLab.title')}
            </h2>
            <p className="mt-3 text-[15px] leading-7 text-slate-600">
              {t('publicPages.digitalLab.subtitle')}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={t('publicPages.digitalLab.title')}
            className="flex flex-col gap-1.5"
          >
            {DIGITAL_MODULES.map((mod) => {
              const Icon = mod.icon;
              const selected = mod.id === activeId;
              return (
                <button
                  key={mod.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveId(mod.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                    selected
                      ? 'border-slate-300 bg-white font-medium text-slate-900 shadow-xs'
                      : 'border-transparent bg-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        selected ? 'text-[#4D6100]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{t(`publicPages.digitalLab.tabs.${mod.id}`)}</span>
                  </span>
                  {selected && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#4D6100]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Panneau détaillé clair et respirant */}
        <div className="lg:col-span-7">
          <div
            key={activeSpec.id}
            className="pub-panel-swap rounded-2xl border border-slate-200/90 bg-white p-6 md:p-8"
          >
            <div className="flex items-start gap-3.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4FCE3] text-[#4D6100]">
                <ActiveIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {t(`publicPages.digitalLab.modules.${activeSpec.id}.title`)}
                </h3>
                <p className="mt-1.5 text-[15px] leading-7 text-slate-600">
                  {t(`publicPages.digitalLab.modules.${activeSpec.id}.desc`)}
                </p>
              </div>
            </div>

            <ul className="mt-6 space-y-2.5 border-t border-slate-100 pt-5">
              {activeSpec.deliverables.map((key) => (
                <li
                  key={key}
                  className="flex items-start gap-2.5 text-sm leading-6 text-slate-700"
                >
                  <Check
                    className="mt-1 h-4 w-4 shrink-0 text-[#4D6100]"
                    aria-hidden="true"
                  />
                  <span>{t(`publicPages.digitalLab.modules.${key}`)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
              <div className="flex flex-wrap gap-2">
                {activeSpec.stack.map((tech) => (
                  <span
                    key={tech}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600"
                  >
                    {tech}
                  </span>
                ))}
              </div>

              <Link
                to="/contact"
                className="group inline-flex items-center gap-1.5 rounded-full bg-[#c6e911] px-4 py-2 text-xs font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
              >
                <span>{t('publicPages.digitalLab.cta')}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
