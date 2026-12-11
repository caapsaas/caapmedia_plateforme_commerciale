import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, ChevronLeft, ChevronRight, Code2, Compass, Layers, MapPin, Printer, Truck } from 'lucide-react';
import { useI18n } from '../../i18n';
import ECommerceFooter from './ECommerceFooter';
import PublicSiteHeader from './PublicSiteHeader';
import { Reveal } from './PublicMotionPrimitives';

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

  const activeIndex = Math.max(
    visiblePhotos.findIndex((p) => p.src === activePhoto.src),
    0,
  );
  const handlePrevPhoto = () => {
    if (visiblePhotos.length === 0) return;
    const prevIdx = (activeIndex - 1 + visiblePhotos.length) % visiblePhotos.length;
    setSelectedSrc(visiblePhotos[prevIdx].src);
  };
  const handleNextPhoto = () => {
    if (visiblePhotos.length === 0) return;
    const nextIdx = (activeIndex + 1) % visiblePhotos.length;
    setSelectedSrc(visiblePhotos[nextIdx].src);
  };

  const zoneTabs: { id: WorkshopZone; label: string }[] = [
    { id: 'all', label: tPage('filters.all') },
    { id: 'press', label: tPage('filters.press') },
    { id: 'finishing', label: tPage('filters.finishing') },
    { id: 'team', label: tPage('filters.team') },
  ];

  const pillars = [
    { key: 'production', icon: Printer },
    { key: 'digital', icon: Code2 },
    { key: 'services', icon: Layers },
    { key: 'reach', icon: Truck },
  ] as const;

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <PublicSiteHeader />

      <main className="flex-1">
        {/* Hero lumière naturelle */}
        <section className="border-b border-slate-200/80 bg-slate-50/50">
          <div className="container mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-12 md:py-16">
            <Reveal immediate className="md:col-span-6">
              <h1 className="text-3xl font-semibold leading-[1.18] tracking-[-0.02em] text-slate-900 md:text-4xl">
                {tPage('title')}
              </h1>

              <p className="mt-4 max-w-[56ch] text-[15px] leading-7 text-slate-600 md:text-base">
                {tPage('intro')}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/contact"
                  className="group inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2.5 text-sm font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tPage('visitCta')}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/realisations"
                  className="inline-flex min-h-[42px] items-center rounded-full border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  {tPage('realizationsCta')}
                </Link>
              </div>
            </Reveal>

            <Reveal immediate delayMs={80} className="grid grid-cols-12 gap-4 md:col-span-6">
              <figure className="group col-span-8 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <img
                  src="/realisations/atelier-impression.jpeg"
                  alt={tPage('workshopPhoto')}
                  className="aspect-[16/11] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </figure>
              <figure className="group col-span-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <img
                  src="/realisations/equipe-caapmedia.jpeg"
                  alt={tPage('teamPhoto')}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </figure>
            </Reveal>
          </div>
        </section>

        {/* Visite guidée interactive de l'atelier */}
        <section className="container mx-auto max-w-6xl px-4 py-12 md:py-16">
          <Reveal className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.015em] text-slate-900 md:text-[1.75rem]">
                {tPage('premisesGalleryTitle')}
              </h2>
              <p className="mt-2 max-w-[60ch] text-[15px] leading-6 text-slate-600">
                {tPage('premisesGalleryIntro')}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-1.5" role="tablist" aria-label={tPage('premisesGalleryTitle')}>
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
                    className={`min-h-[36px] rounded-full border px-4 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#D9F19C] bg-[#F4FCE3] text-[#3F5000]'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </Reveal>

          {/* Scène principale équilibrée (image + fiche contexte) puis ruban horizontal de vignettes */}
          <div className="mt-8 grid items-stretch gap-5 lg:grid-cols-12">
            <figure className="overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-50 lg:col-span-8">
              <div key={activePhoto.src} className="pub-panel-swap h-full w-full">
                <img
                  src={activePhoto.src}
                  alt={tPage(activePhoto.captionKey)}
                  className="aspect-[16/10] h-full w-full object-cover"
                />
              </div>
            </figure>

            <aside className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-slate-50/70 p-6 lg:col-span-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex rounded-full border border-[#D9F19C] bg-[#F4FCE3] px-3 py-1 text-xs font-medium text-[#4D6100]">
                    {tPage(`filters.${activePhoto.zone}`)}
                  </span>
                  <span className="text-xs font-medium text-slate-400 tabular-nums">
                    {String(activeIndex + 1).padStart(2, '0')} / {String(visiblePhotos.length).padStart(2, '0')}
                  </span>
                </div>

                <div key={`info-${activePhoto.src}`} className="pub-panel-swap mt-5">
                  <h3 className="text-lg font-semibold leading-snug text-slate-900">
                    {tPage(activePhoto.captionKey)}
                  </h3>
                  <p className="mt-2.5 text-sm leading-6 text-slate-600">
                    {tPage(`zoneNotes.${activePhoto.zone}`)}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-200/80 pt-4">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrevPhoto}
                    aria-label={t('common.previous')}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextPhoto}
                    aria-label={t('common.next')}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <Link
                  to="/contact"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D6100] transition-colors hover:text-[#3F5000]"
                >
                  <span>{tPage('visitCta')}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </aside>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {visiblePhotos.map((photo) => {
              const isCurrent = photo.src === activePhoto.src;
              return (
                <button
                  key={photo.src}
                  type="button"
                  onClick={() => setSelectedSrc(photo.src)}
                  className={`group overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow] duration-200 ${
                    isCurrent
                      ? 'border-[#B4D60E] bg-[#F4FCE3]/40 ring-2 ring-[#C6E911]/35'
                      : 'border-slate-200/90 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="overflow-hidden bg-slate-100">
                    <img
                      src={photo.src}
                      alt={tPage(photo.captionKey)}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <p className={`truncate px-2.5 py-2 text-xs font-medium ${isCurrent ? 'text-[#3F5000]' : 'text-slate-700'}`}>
                    {tPage(photo.captionKey)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Piliers d'activité en tonalité claire et sobre */}
        <section className="border-y border-slate-200/80 bg-slate-50/60 py-12 md:py-16">
          <div className="container mx-auto max-w-6xl px-4">
            <Reveal>
              <h2 className="text-2xl font-semibold tracking-[-0.015em] text-slate-900 md:text-[1.75rem]">
                {tPage('pillarsHeading')}
              </h2>
            </Reveal>

            <div className="mt-8 grid divide-y divide-slate-200/80 border-y border-slate-200/80 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              {pillars.map(({ key, icon: Icon }, idx) => (
                <Reveal key={key} delayMs={idx * 45} as="article" className="py-6 sm:px-6 first:lg:pl-0 last:lg:pr-0">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4FCE3] text-[#4D6100]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-slate-900">{tPage(`${key}Title`)}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{tPage(key)}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Visite & localisation Ange Raphaël */}
        <section className="container mx-auto max-w-6xl px-4 py-12 md:py-16">
          <Reveal className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-white p-7 md:flex-row md:items-center md:p-9">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4D6100]">
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>{tPage('visitLabel')}</span>
              </div>
              <h2 className="text-xl font-semibold text-slate-900 md:text-2xl">
                {t('footer.address')}
              </h2>
              <p className="max-w-[55ch] text-sm leading-6 text-slate-600">{tPage('visitNote')}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <a
                href="https://www.google.com/maps/search/?api=1&query=Ange+Raphael%2C+Douala%2C+Cameroun"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2 text-sm font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                <span>{tPage('directions')}</span>
              </a>
              <Link
                to="/contact"
                className="inline-flex min-h-[42px] items-center rounded-full border border-slate-200 bg-white px-5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                {tPage('visitCta')}
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default CompanyPage;
