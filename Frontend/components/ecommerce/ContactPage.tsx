import React, { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Clock, Mail, MapPin, Navigation, Phone } from 'lucide-react';
import { useI18n } from '../../i18n';
import ECommerceFooter from './ECommerceFooter';
import ContactModal from './ContactModal';
import PublicSiteHeader from './PublicSiteHeader';

function directionsUrl(origin?: GeolocationCoordinates) {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', '3P4J+CF Douala, Cameroun');
  if (origin) {
    url.searchParams.set('origin', `${origin.latitude},${origin.longitude}`);
  }
  return url.href;
}

const ContactPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [locating, setLocating] = useState(false);

  const openDirections = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !navigator.geolocation) return;
    event.preventDefault();
    if (locating) return;

    setLocating(true);
    const navigateToMaps = (origin?: GeolocationCoordinates) => {
      setLocating(false);
      window.location.assign(directionsUrl(origin));
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => navigateToMaps(coords),
      () => navigateToMaps(),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <PublicSiteHeader />

      <main className="container mx-auto grid flex-1 max-w-6xl items-start gap-10 px-4 py-10 md:grid-cols-[1.15fr_0.85fr] md:py-16">
        <section>
          <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-slate-950">
            {t('publicPages.contactContent.title')}
          </h1>
          <p className="mt-3 max-w-[60ch] text-base leading-7 text-slate-600">
            {t('publicPages.contactContent.intro')}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">
              {t('publicPages.contactContent.exploreOtherPages')}
            </span>
            <Link
              to="/a-propos"
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 hover:border-slate-300"
            >
              {t('publicPages.about')}
            </Link>
            <Link
              to="/entreprise"
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 hover:border-slate-300"
            >
              {t('publicPages.company')}
            </Link>
            <Link
              to="/realisations"
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 hover:border-slate-300"
            >
              {t('footer.realisations')}
            </Link>
          </div>

          <div className="mt-7">
            <ContactModal isOpen onClose={() => {}} variant="page" />
          </div>
        </section>

        <aside className="rounded-3xl bg-[#141619] p-8 text-white md:sticky md:top-28">
          <h2 className="font-display text-2xl font-extrabold text-white">
            {t('publicPages.contactContent.visitTitle')}
          </h2>

          <div className="mt-5 space-y-4 text-sm">
            <p className="flex items-start gap-3 leading-6 text-slate-200">
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#c6e911]" aria-hidden="true" />
              <span>{t('footer.address')}</span>
            </p>
            <p className="flex items-start gap-3 leading-6 text-slate-300">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#c6e911]" aria-hidden="true" />
              <span>{t('publicPages.contactContent.hoursValue')}</span>
            </p>
          </div>

          <p className="mt-3 text-sm leading-6 text-slate-400">
            {t('publicPages.contactContent.visitNote')}
          </p>

          <a
            href={directionsUrl()}
            onClick={openDirections}
            referrerPolicy="no-referrer"
            aria-busy={locating}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-3 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            <span>
              {t(locating ? 'publicPages.contactContent.locating' : 'publicPages.contactContent.directions')}
            </span>
          </a>

          <div className="mt-8 space-y-3 border-t border-white/15 pt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t('publicPages.contactContent.alsoReachUs')}
            </p>
            <a
              className="flex items-center gap-3 text-sm font-medium text-slate-200 transition-colors hover:text-[#c6e911]"
              href={`tel:${t('footer.phone').replace(/\s/g, '')}`}
            >
              <Phone className="h-4 w-4 shrink-0 text-[#c6e911]" aria-hidden="true" />
              <span>{t('footer.phone')}</span>
            </a>
            <a
              className="flex items-center gap-3 text-sm font-medium text-slate-200 transition-colors hover:text-[#c6e911]"
              href={`mailto:${t('footer.email')}`}
            >
              <Mail className="h-4 w-4 shrink-0 text-[#c6e911]" aria-hidden="true" />
              <span>{t('footer.email')}</span>
            </a>
          </div>

          <div className="mt-8 border-t border-white/15 pt-5">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#c6e911] hover:underline"
            >
              <span>{t('publicPages.shop')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </aside>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default ContactPage;
