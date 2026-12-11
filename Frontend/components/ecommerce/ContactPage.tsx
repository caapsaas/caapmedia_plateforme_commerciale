import React, { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Clock, Code2, Layers, Mail, MapPin, Navigation, Phone, Printer, Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n';
import ECommerceFooter from './ECommerceFooter';
import ContactModal from './ContactModal';
import PublicSiteHeader from './PublicSiteHeader';
import { Reveal } from './PublicMotionPrimitives';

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
  const [selectedTopic, setSelectedTopic] = useState('');

  const topics = [
    { key: 'print', icon: Printer, label: t('publicPages.contactContent.topics.print') },
    { key: 'signage', icon: Layers, label: t('publicPages.contactContent.topics.signage') },
    { key: 'app', icon: Code2, label: t('publicPages.contactContent.topics.app') },
    { key: 'branding', icon: Sparkles, label: t('publicPages.contactContent.topics.branding') },
  ];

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
    <div className="flex min-h-screen flex-col bg-slate-50/70 text-slate-900">
      <PublicSiteHeader />

      <main className="container mx-auto grid flex-1 max-w-6xl items-start gap-10 px-4 py-10 md:grid-cols-[1.15fr_0.85fr] md:py-14">
        <Reveal immediate as="section">
          <h1 className="text-3xl font-semibold tracking-[-0.02em] text-slate-900 md:text-4xl">
            {t('publicPages.contactContent.title')}
          </h1>
          <p className="mt-3 max-w-[58ch] text-[15px] leading-7 text-slate-600 md:text-base">
            {t('publicPages.contactContent.intro')}
          </p>

          {/* Sélecteur rapide de nature de besoin */}
          <div className="mt-6">
            <p className="mb-2.5 text-xs font-medium text-slate-500">
              {t('publicPages.contactContent.topicPrompt')}
            </p>
            <div className="flex flex-wrap gap-2">
              {topics.map(({ key, icon: Icon, label }) => {
                const active = selectedTopic === label;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedTopic(label)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#D9F19C] bg-[#F4FCE3] text-[#3F5000]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon
                      className="h-3.5 w-3.5 text-[#4D6100]"
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-slate-500">
              {t('publicPages.contactContent.exploreOtherPages')}
            </span>
            <Link
              to="/a-propos"
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 transition-colors hover:border-slate-300"
            >
              {t('publicPages.about')}
            </Link>
            <Link
              to="/entreprise"
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 transition-colors hover:border-slate-300"
            >
              {t('publicPages.company')}
            </Link>
            <Link
              to="/realisations"
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 transition-colors hover:border-slate-300"
            >
              {t('footer.realisations')}
            </Link>
          </div>

          <div className="mt-7">
            <ContactModal isOpen onClose={() => {}} variant="page" initialSubject={selectedTopic} />
          </div>
        </Reveal>

        <Reveal immediate delayMs={80} className="md:sticky md:top-24">
          <aside className="rounded-2xl border border-slate-200 bg-white p-7 md:p-8">
            <h2 className="text-xl font-semibold text-slate-900">
              {t('publicPages.contactContent.visitTitle')}
            </h2>

            <div className="mt-5 space-y-4 text-sm">
              <p className="flex items-start gap-3 leading-6 text-slate-700">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#4D6100]" aria-hidden="true" />
                <span>{t('footer.address')}</span>
              </p>
              <p className="flex items-start gap-3 leading-6 text-slate-600">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#4D6100]" aria-hidden="true" />
                <span>{t('publicPages.contactContent.hoursValue')}</span>
              </p>
            </div>

            <p className="mt-3 text-sm leading-6 text-slate-500">
              {t('publicPages.contactContent.visitNote')}
            </p>

            <a
              href={directionsUrl()}
              onClick={openDirections}
              referrerPolicy="no-referrer"
              aria-busy={locating}
              className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2.5 text-sm font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span>
                {t(locating ? 'publicPages.contactContent.locating' : 'publicPages.contactContent.directions')}
              </span>
            </a>

            <div className="mt-7 space-y-3 border-t border-slate-100 pt-6">
              <p className="text-xs font-medium text-slate-500">
                {t('publicPages.contactContent.alsoReachUs')}
              </p>
              <a
                className="flex items-center gap-3 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950"
                href={`tel:${t('footer.phone').replace(/\s/g, '')}`}
              >
                <Phone className="h-4 w-4 shrink-0 text-[#4D6100]" aria-hidden="true" />
                <span>{t('footer.phone')}</span>
              </a>
              <a
                className="flex items-center gap-3 text-sm font-medium text-slate-700 transition-colors hover:text-slate-950"
                href={`mailto:${t('footer.email')}`}
              >
                <Mail className="h-4 w-4 shrink-0 text-[#4D6100]" aria-hidden="true" />
                <span>{t('footer.email')}</span>
              </a>
            </div>

            <div className="mt-7 border-t border-slate-100 pt-5">
              <Link
                to="/"
                className="group inline-flex items-center gap-2 text-xs font-semibold text-[#4D6100] hover:underline"
              >
                <span>{t('publicPages.shop')}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </Reveal>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default ContactPage;
