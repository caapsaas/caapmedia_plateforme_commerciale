import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Menu, X } from 'lucide-react';
import { useI18n } from '../../i18n';

const PublicSiteHeader: React.FC = () => {
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = [
    { to: '/', label: t('publicPages.shop') },
    { to: '/realisations', label: t('footer.realisations') },
    { to: '/a-propos', label: t('publicPages.about') },
    { to: '/entreprise', label: t('publicPages.company') },
    { to: '/contact', label: t('footer.contact') },
  ] as const;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="container mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-3 rounded-full pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141A06]"
          aria-label={t('publicPages.shop')}
        >
          <img
            src="/CaaMedia.png"
            alt="CaapMedia"
            className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
          />
          <div className="leading-tight">
            <span className="font-display block whitespace-nowrap text-base font-extrabold tracking-tight text-slate-950">
              CaapMedia
            </span>
            <span className="hidden whitespace-nowrap text-[11px] font-medium text-slate-500 sm:block">
              {t('publicPages.brandSubtitle')}
            </span>
          </div>
        </Link>

        <nav
          aria-label={t('publicPages.navigation')}
          className="hidden items-center gap-1 lg:flex"
        >
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              activeOptions={{ exact: link.to === '/' }}
              className="whitespace-nowrap shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 [&.active]:bg-[#F4FCE3] [&.active]:text-[#141A06] [&.active]:ring-1 [&.active]:ring-[#D9F19C]"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/contact"
            className="hidden whitespace-nowrap shrink-0 items-center gap-1.5 rounded-full bg-[#c6e911] px-4 py-2 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e] sm:inline-flex"
          >
            <span>{t('publicPages.requestContact')}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            aria-label={t(mobileOpen ? 'publicPages.closeMenu' : 'publicPages.openMenu')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label={t('publicPages.navigation')}
          className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden"
        >
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                activeOptions={{ exact: link.to === '/' }}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 [&.active]:bg-[#F4FCE3] [&.active]:text-[#141A06]"
              >
                {link.label}
              </Link>
            ))}
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              className="mt-2 flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#c6e911] px-4 text-sm font-bold text-[#141A06]"
            >
              <span>{t('publicPages.requestContact')}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
};

export default PublicSiteHeader;
