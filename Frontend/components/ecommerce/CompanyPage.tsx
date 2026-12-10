import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Compass, Layers, MapPin, Printer, Truck } from 'lucide-react';
import { useI18n } from '../../i18n';
import ECommerceFooter from './ECommerceFooter';
import PublicSiteHeader from './PublicSiteHeader';

type WorkshopZone = 'all' | 'press' | 'finishing' | 'team';

interface WorkshopPhoto {
  src: string;
  captionKey: string;
  zone: Exclude<WorkshopZone, 'all'>;
}

const workshopPhotos: WorkshopPhoto[] = [
  { src: '/realisations/atelier-impression.jpeg', captionKey: 'workshopPhoto', zone: 'press' },
  { src: '/realisations/presse-offset.jpeg', captionKey: 'printingPressPhoto', zone: 'press' },
  { src: '/realisations/presse-impression.jpeg', captionKey: 'printingPressPhoto', zone: 'press' },
  { src: '/realisations/machine-impression-detail.jpeg', captionKey: 'machineDetailPhoto', zone: 'press' },
  { src: '/realisations/machine-decoupe.jpeg', captionKey: 'cuttingMachinePhoto', zone: 'finishing' },
  { src: '/realisations/atelier-lamination.jpeg', captionKey: 'laminationPhoto', zone: 'finishing' },
  { src: '/realisations/atelier-machine-finition.jpeg', captionKey: 'finishingMachinePhoto', zone: 'finishing' },
  { src: '/realisations/atelier-impression-vue-large.jpeg', captionKey: 'wideWorkshopPhoto', zone: 'team' },
  { src: '/realisations/atelier-vue-interieure.jpeg', captionKey: 'premisesPhoto', zone: 'team' },
  { src: '/realisations/equipe-caapmedia.jpeg', captionKey: 'teamPhoto', zone: 'team' },
];

const CompanyPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const tPage = (key: string) => t(`publicPages.companyContent.${key}`);
  const [zone, setZone] = useState<WorkshopZone>('all');
  const [selectedSrc, setSelectedSrc] = useState<string>(workshopPhotos[0].src);

  const visiblePhotos = useMemo(
    () => (zone === 'all' ? workshopPhotos : workshopPhotos.filter((p) => p.zone === zone)),
    [zone],
  );

  const activePhoto =
    visiblePhotos.find((p) => p.src === selectedSrc) ?? visiblePhotos[0] ?? workshopPhotos[0];

  const zoneTabs: { id: WorkshopZone; label: string }[] = [
    { id: 'all', label: tPage('filters.all') },
    { id: 'press', label: tPage('filters.press') },
    { id: 'finishing', label: tPage('filters.finishing') },
    { id: 'team', label: tPage('filters.team') },
  ];

  const pillars = [
    { key: 'production', icon: Printer },
    { key: 'services', icon: Layers },
    { key: 'reach', icon: Truck },
  ] as const;

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <PublicSiteHeader />

      <main className="flex-1">
        {/* Hero lumière naturelle avec double composition atelier */}
        <section className="border-b border-slate-200 bg-slate-50/70">
          <div className="container mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-12 md:py-20">
            <div className="md:col-span-6">
              <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-slate-950 md:text-5xl">
                {tPage('title')}
              </h1>

              <p className="mt-5 max-w-[58ch] text-base leading-7 text-slate-600 md:text-lg md:leading-8">
                {tPage('intro')}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/contact"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#c6e911] px-6 py-3 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tPage('visitCta')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/realisations"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                >
                  {tPage('realizationsCta')}
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-4 md:col-span-6">
              <figure className="col-span-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <img
                  src="/realisations/atelier-impression.jpeg"
                  alt={tPage('workshopPhoto')}
                  className="aspect-[4/3] w-full object-cover"
                />
              </figure>
              <figure className="col-span-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <img
                  src="/realisations/equipe-caapmedia.jpeg"
                  alt={tPage('teamPhoto')}
                  className="h-full w-full object-cover"
                />
              </figure>
            </div>
          </div>
        </section>

        {/* Visite guidée interactive de l'atelier & des machines */}
        <section className="container mx-auto max-w-6xl px-4 py-16">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] text-slate-900">
                {tPage('premisesGalleryTitle')}
              </h2>
              <p className="mt-2 max-w-[62ch] text-base text-slate-600">
                {tPage('premisesGalleryIntro')}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2" role="tablist" aria-label={tPage('premisesGalleryTitle')}>
              {zoneTabs.map((tab) => {
                const active = zone === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setZone(tab.id);
                      const first =
                        tab.id === 'all'
                          ? workshopPhotos[0]
                          : workshopPhotos.find((p) => p.zone === tab.id);
                      if (first) setSelectedSrc(first.src);
                    }}
                    className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#C6E911] bg-[#F4FCE3] text-[#141A06]'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            {/* Vue principale active */}
            <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 lg:col-span-7">
              <img
                src={activePhoto.src}
                alt={tPage(activePhoto.captionKey)}
                className="aspect-[16/11] w-full object-cover"
              />
              <figcaption className="flex items-center justify-between gap-4 border-t border-white/10 bg-[#141619] px-5 py-3.5 text-sm text-white">
                <span className="font-medium">{tPage(activePhoto.captionKey)}</span>
                <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-[#c6e911]">
                  {tPage(`filters.${activePhoto.zone}`)}
                </span>
              </figcaption>
            </figure>

            {/* Sélecteur de vignettes */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-2 lg:content-start">
              {visiblePhotos.map((photo) => {
                const isCurrent = photo.src === activePhoto.src;
                return (
                  <button
                    key={photo.src}
                    type="button"
                    onClick={() => setSelectedSrc(photo.src)}
                    className={`group overflow-hidden rounded-xl border text-left transition-all ${
                      isCurrent
                        ? 'border-[#C6E911] ring-2 ring-[#C6E911]/35'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img
                      src={photo.src}
                      alt={tPage(photo.captionKey)}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <p className="truncate bg-white px-2.5 py-2 text-xs font-medium text-slate-700">
                      {tPage(photo.captionKey)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Triptyque architectural sombre sans cartes uniformes factices */}
        <section className="bg-[#141619] py-16 text-white">
          <div className="container mx-auto max-w-6xl px-4">
            <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em] text-white md:text-3xl">
              {tPage('pillarsHeading')}
            </h2>

            <div className="mt-10 grid divide-y divide-white/10 border-y border-white/10 md:grid-cols-3 md:divide-y-0 md:divide-x">
              {pillars.map(({ key, icon: Icon }) => (
                <article key={key} className="py-7 md:px-7 first:md:pl-0 last:md:pr-0">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-[#c6e911]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-lg font-bold text-white">{tPage(`${key}Title`)}</h3>
                  <p className="mt-2.5 text-sm leading-7 text-slate-300">{tPage(key)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Visite & localisation Ange Raphaël */}
        <section className="container mx-auto max-w-6xl px-4 py-14 md:py-18">
          <div className="flex flex-col justify-between gap-6 rounded-3xl border border-slate-200 bg-slate-50 p-8 md:flex-row md:items-center md:p-10">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#4D6100]">
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>{tPage('visitLabel')}</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold text-slate-900">
                {t('footer.address')}
              </h2>
              <p className="max-w-[55ch] text-sm leading-6 text-slate-600">{tPage('visitNote')}</p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <a
                href="https://www.google.com/maps/search/?api=1&query=Ange+Raphael%2C+Douala%2C+Cameroun"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#c6e911] px-6 py-3 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                <span>{tPage('directions')}</span>
              </a>
              <Link
                to="/contact"
                className="inline-flex min-h-[44px] items-center rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                {tPage('visitCta')}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default CompanyPage;
