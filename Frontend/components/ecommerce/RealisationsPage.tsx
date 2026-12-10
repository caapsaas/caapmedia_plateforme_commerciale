import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  Layers,
  Lightbulb,
  Maximize2,
  Package,
  Palette,
  Printer,
  Scissors,
  Sparkles,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import ECommerceFooter from './ECommerceFooter';
import PublicSiteHeader from './PublicSiteHeader';

type ProjectCategory = 'all' | 'print' | 'signage' | 'merch';

interface RealizationItem {
  src: string;
  altKey: string;
  category: Exclude<ProjectCategory, 'all'>;
  process: string;
}

const realizationPhotos: RealizationItem[] = [
  {
    src: '/realisations/calendrier-personnalise.jpg',
    altKey: 'realizationOne',
    category: 'print',
    process: 'Impression offset / façonnage',
  },
  {
    src: '/realisations/roll-up-kakemono.jpg',
    altKey: 'realizationFive',
    category: 'signage',
    process: 'Grand format haute définition',
  },
  {
    src: '/realisations/backdrop-textile.jpg',
    altKey: 'realizationSix',
    category: 'signage',
    process: 'Impression textile & structure',
  },
  {
    src: '/realisations/sac-tissu-personnalise.jpg',
    altKey: 'realizationThree',
    category: 'merch',
    process: 'Sérigraphie textile',
  },
  {
    src: '/realisations/mug-personnalise.jpg',
    altKey: 'realizationFour',
    category: 'merch',
    process: 'Sublimation couleur',
  },
  {
    src: '/realisations/stylos-publicitaires.jpg',
    altKey: 'realizationTwo',
    category: 'merch',
    process: 'Marquage objet publicitaire',
  },
];

interface ServiceDiscipline {
  id: string;
  title: string;
  description: string;
  equipment: string;
  photo: string;
  icon: LucideIcon;
}

const services: ServiceDiscipline[] = [
  {
    id: 'marketing',
    title: 'Conseil en Marketing',
    description:
      "Nos consultants marketing analysent les possibilités de commercialisation d'un produit et conseillent nos clients dans la stratégie à adopter, du design du logo jusqu'aux supports impactant l'identité de l'entreprise.",
    equipment: 'Audit identité, positionnement supports, plan média print & digital',
    photo: '/realisations/equipe-caapmedia.jpeg',
    icon: Lightbulb,
  },
  {
    id: 'design',
    title: 'Design & Graphisme',
    description:
      "Nos experts en design et graphisme combinent typographie, mise en page et visuels dans vos brochures, catalogues, affiches ou livres pour présenter votre savoir-faire au grand public.",
    equipment: 'Chaîne PAO prépresse, contrôle chromatique & préparation BAT',
    photo: '/realisations/atelier-vue-interieure.jpeg',
    icon: Palette,
  },
  {
    id: 'digital',
    title: 'Impression Numérique',
    description:
      'Directement à partir de vos fichiers numériques, nous imprimons vos besoins urgents ou personnalisés sur des presses de dernière génération avec un rendu fidèle dès le premier exemplaire.',
    equipment: 'Presses numériques haute résolution & découpe de précision',
    photo: '/realisations/presse-impression.jpeg',
    icon: Printer,
  },
  {
    id: 'offset',
    title: 'Impressions Offset',
    description:
      'Nous utilisons des presses allemandes réputées « Heidelberg MO » et « GTO » pour la production en grande série d’ouvrages, flyers, liasses et brochures à coût optimisé.',
    equipment: 'Heidelberg MO & GTO · Massicot & ligne de lamination',
    photo: '/realisations/presse-offset.jpeg',
    icon: Layers,
  },
  {
    id: 'screenprint',
    title: 'Sérigraphie',
    description:
      'Pour imprégner vos t-shirts, tenues de travail et sacs, notre atelier utilise des procédés sérigraphiques offrant une tenue durable et des aplats nets même sur supports complexes.',
    equipment: 'Carrousels sérigraphiques & séchage tunnel',
    photo: '/realisations/sac-tissu-personnalise.jpg',
    icon: Sparkles,
  },
  {
    id: 'largeformat',
    title: 'Grands Formats',
    description:
      'Impression haute visibilité sur bâches, vinyles adhésifs, panneaux rigides, roll-ups et habillages événementiels pour salons, vitrines et campagnes extérieures.',
    equipment: 'Traceurs grand format & finition lamination / œillets',
    photo: '/realisations/roll-up-kakemono.jpg',
    icon: Maximize2,
  },
  {
    id: 'embroidery',
    title: 'Broderie',
    description:
      'La broderie est privilégiée pour un marquage en relief durable sur polos, casquettes, chemises d’entreprise et bagagerie professionnelle.',
    equipment: 'Têtes de broderie multi-fils & piquage numérique',
    photo: '/realisations/atelier-machine-finition.jpeg',
    icon: Scissors,
  },
  {
    id: 'delivery',
    title: 'Livraison',
    description:
      'Conditionnement soigné, contrôle des quantités et livraison assurée dans le respect des délais convenus à Douala et vers l’ensemble du Cameroun.',
    equipment: 'Conditionnement atelier, suivi des expéditions & bordereaux',
    photo: '/realisations/atelier-impression-vue-large.jpeg',
    icon: Truck,
  },
];

const clients = [
  'Groupe SABC',
  'Hôpital Laquintinie de Douala',
  'Yoomee Mobile',
  'MIGEC',
  'DP',
  'SA',
];

const RealisationsPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const tContent = (key: string) => t(`publicPages.realizationsContent.${key}`);

  const [category, setCategory] = useState<ProjectCategory>('all');
  const [activeServiceId, setActiveServiceId] = useState<string>(services[0].id);

  const filteredRealizations = useMemo(
    () =>
      category === 'all'
        ? realizationPhotos
        : realizationPhotos.filter((item) => item.category === category),
    [category],
  );

  const activeService =
    services.find((service) => service.id === activeServiceId) ?? services[0];
  const ActiveServiceIcon = activeService.icon;

  const filterTabs: { id: ProjectCategory; label: string }[] = [
    { id: 'all', label: tContent('filters.all') },
    { id: 'print', label: tContent('filters.print') },
    { id: 'signage', label: tContent('filters.signage') },
    { id: 'merch', label: tContent('filters.merch') },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <PublicSiteHeader />

      <main className="flex-1">
        {/* Hero orienté réalisations et preuve par l'objet */}
        <section className="bg-[#141619] text-white">
          <div className="container mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-12 md:py-20">
            <div className="md:col-span-7">
              <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-white md:text-5xl">
                {tContent('heroTitle')}
              </h1>
              <p className="mt-5 max-w-[60ch] text-base leading-7 text-slate-300 md:text-lg md:leading-8">
                {tContent('heroIntro')}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/contact"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#c6e911] px-6 py-3 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tContent('heroCta')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-[#c6e911]/60 hover:text-[#c6e911]"
                >
                  <Package className="h-4 w-4" aria-hidden="true" />
                  <span>{tContent('heroSecondary')}</span>
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5 md:col-span-5">
              <figure className="overflow-hidden rounded-2xl border border-white/10 bg-[#1E2126]">
                <img
                  src="/realisations/roll-up-kakemono.jpg"
                  alt={t('publicPages.photoSlots.realizationFive')}
                  className="aspect-[4/5] w-full object-cover"
                />
              </figure>
              <figure className="mt-6 overflow-hidden rounded-2xl border border-white/10 bg-[#1E2126]">
                <img
                  src="/realisations/atelier-impression.jpeg"
                  alt={t('publicPages.companyContent.workshopPhoto')}
                  className="aspect-[4/5] w-full object-cover"
                />
              </figure>
            </div>
          </div>
        </section>

        {/* Galerie filtrable des réalisations */}
        <section className="container mx-auto max-w-6xl px-4 py-16" aria-labelledby="realizations-gallery-title">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div>
              <h2
                id="realizations-gallery-title"
                className="font-display text-3xl font-extrabold tracking-[-0.02em] text-slate-900"
              >
                {t('publicPages.photoSlots.realizationsTitle')}
              </h2>
              <p className="mt-2 max-w-[60ch] text-base text-slate-600">
                {t('publicPages.photoSlots.realizationsIntro')}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2" role="tablist" aria-label={t('publicPages.photoSlots.realizationsTitle')}>
              {filterTabs.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(tab.id)}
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

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredRealizations.map((item) => {
              const title = t(`publicPages.photoSlots.${item.altKey}`);
              return (
                <article
                  key={item.src}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-slate-300"
                >
                  <div className="overflow-hidden bg-slate-100">
                    <img
                      src={item.src}
                      alt={title}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{title}</h3>
                      <p className="mt-1.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">{tContent('techniquesLabel')}</span>{' '}
                        {item.process}
                      </p>
                    </div>
                    <Link
                      to="/contact"
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#4D6100] hover:text-[#3F5000]"
                    >
                      <span>{tContent('quoteSimilar')}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Pôles de prestations — Explorateur Master-Detail */}
        <section className="border-y border-slate-200 bg-slate-50 py-16">
          <div className="container mx-auto max-w-6xl px-4">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] text-slate-900">
                {tContent('servicesTitle')}
              </h2>
              <p className="mt-2.5 text-base leading-7 text-slate-600">
                {tContent('servicesIntro')}
              </p>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-12">
              <div
                className="grid gap-2 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1"
                role="tablist"
                aria-label={tContent('servicesTitle')}
              >
                {services.map((service) => {
                  const Icon = service.icon;
                  const active = service.id === activeService.id;
                  return (
                    <button
                      key={service.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveServiceId(service.id)}
                      className={`flex min-h-[48px] items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                        active
                          ? 'border-[#C6E911] bg-[#F4FCE3] text-[#141A06]'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            active ? 'bg-[#c6e911] text-[#141A06]' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="truncate text-sm font-bold">{service.title}</span>
                      </span>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 transition-transform ${
                          active ? 'translate-x-0.5 text-[#4D6100]' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7 flex flex-col">
                <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
                  <img
                    src={activeService.photo}
                    alt={activeService.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-6 sm:p-8">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4FCE3] text-[#4D6100] border border-[#D9F19C]">
                        <ActiveServiceIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <h3 className="font-display text-2xl font-extrabold text-slate-900">
                        {activeService.title}
                      </h3>
                    </div>
                    <p className="mt-4 text-base leading-7 text-slate-600">
                      {activeService.description}
                    </p>
                    <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                      <span className="font-bold text-slate-800">{tContent('highlightsLabel')} : </span>
                      {activeService.equipment}
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3 pt-4 border-t border-slate-100">
                    <Link
                      to="/contact"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2 text-xs font-bold text-[#141A06] hover:bg-[#b4d60e]"
                    >
                      <span>{tContent('quoteSimilar')}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/entreprise"
                      className="inline-flex min-h-[40px] items-center rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {t('publicPages.company')}
                    </Link>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Références clients */}
        <section className="container mx-auto max-w-6xl px-4 py-16">
          <div className="text-center">
            <h2 className="font-display text-2xl font-extrabold text-slate-900 md:text-3xl">
              {tContent('clientsTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-[55ch] text-sm text-slate-600">
              {tContent('clientsIntro')}
            </p>
          </div>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {clients.map((client) => (
              <li
                key={client}
                className="flex min-h-[60px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-center text-sm font-bold text-slate-700"
              >
                {client}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default RealisationsPage;
