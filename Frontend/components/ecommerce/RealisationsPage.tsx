import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  Code2,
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
import { DigitalAtelierLab, Reveal } from './PublicMotionPrimitives';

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
    id: 'apps',
    title: 'Applications Web & Mobiles',
    description:
      'Conception et développement de sites web professionnels, boutiques en ligne, outils internes et applications mobiles sur mesure adaptés aux activités de nos clients.',
    equipment: 'Sites web, portails clients, applications mobiles et gestion commerciale',
    photo: '/realisations/equipe-caapmedia.jpeg',
    icon: Code2,
  },
  {
    id: 'marketing',
    title: 'Conseil en Marketing',
    description:
      "Nos consultants analysent le positionnement d'un produit et accompagnent nos clients de la stratégie de marque jusqu'aux supports imprimés et digitaux.",
    equipment: 'Positionnement de marque, plan de communication et conseil produit',
    photo: '/realisations/equipe-caapmedia.jpeg',
    icon: Lightbulb,
  },
  {
    id: 'design',
    title: 'Design & Graphisme',
    description:
      "Nos graphistes associent typographie, mise en page et visuels dans vos brochures, catalogues, interfaces et affiches pour présenter votre savoir-faire avec clarté.",
    equipment: 'Création graphique, préparation prépresse et validation BAT',
    photo: '/realisations/atelier-vue-interieure.jpeg',
    icon: Palette,
  },
  {
    id: 'digital',
    title: 'Impression Numérique',
    description:
      'À partir de vos fichiers numériques, nous imprimons vos commandes rapides ou personnalisées sur des presses récentes avec un rendu fidèle dès le premier exemplaire.',
    equipment: 'Presses numériques haute résolution et découpe de précision',
    photo: '/realisations/presse-impression.jpeg',
    icon: Printer,
  },
  {
    id: 'offset',
    title: 'Impressions Offset',
    description:
      'Nous utilisons des presses allemandes « Heidelberg MO » et « GTO » pour la production en grande série d’ouvrages, flyers, liasses et brochures à coût maîtrisé.',
    equipment: 'Presses Heidelberg MO & GTO, massicot et lamination',
    photo: '/realisations/presse-offset.jpeg',
    icon: Layers,
  },
  {
    id: 'screenprint',
    title: 'Sérigraphie',
    description:
      'Pour le marquage de t-shirts, tenues professionnelles et sacs, notre atelier utilise des procédés sérigraphiques offrant une tenue durable et des aplats nets.',
    equipment: 'Carrousels sérigraphiques et séchage tunnel',
    photo: '/realisations/sac-tissu-personnalise.jpg',
    icon: Sparkles,
  },
  {
    id: 'largeformat',
    title: 'Grands Formats',
    description:
      'Impression sur bâches, vinyles adhésifs, panneaux rigides, roll-ups et habillages événementiels pour salons, vitrines et campagnes extérieures.',
    equipment: 'Traceurs grand format et finition lamination / œillets',
    photo: '/realisations/roll-up-kakemono.jpg',
    icon: Maximize2,
  },
  {
    id: 'embroidery',
    title: 'Broderie',
    description:
      'La broderie offre un marquage en relief durable sur polos, casquettes, chemises d’entreprise et bagagerie professionnelle.',
    equipment: 'Têtes de broderie multi-fils et piquage numérique',
    photo: '/realisations/atelier-machine-finition.jpeg',
    icon: Scissors,
  },
  {
    id: 'delivery',
    title: 'Livraison',
    description:
      'Conditionnement soigné, vérification des quantités et livraison assurée dans les délais convenus à Douala et vers l’ensemble du Cameroun.',
    equipment: 'Conditionnement atelier, suivi des expéditions et bordereaux',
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
        {/* Hero clair et aéré */}
        <section className="border-b border-slate-200/80 bg-slate-50/50">
          <div className="container mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-12 md:py-16">
            <Reveal immediate className="md:col-span-7">
              <h1 className="text-3xl font-semibold leading-[1.18] tracking-[-0.02em] text-slate-900 md:text-4xl">
                {tContent('heroTitle')}
              </h1>
              <p className="mt-4 max-w-[56ch] text-[15px] leading-7 text-slate-600 md:text-base">
                {tContent('heroIntro')}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/contact"
                  className="group inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2.5 text-sm font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tContent('heroCta')}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  <Package className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  <span>{tContent('heroSecondary')}</span>
                </Link>
              </div>
            </Reveal>

            <Reveal immediate delayMs={80} className="grid grid-cols-2 gap-4 md:col-span-5">
              <figure className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <img
                  src="/realisations/roll-up-kakemono.jpg"
                  alt={t('publicPages.photoSlots.realizationFive')}
                  className="aspect-[4/4.5] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </figure>
              <figure className="group mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <img
                  src="/realisations/atelier-impression.jpeg"
                  alt={t('publicPages.companyContent.workshopPhoto')}
                  className="aspect-[4/4.5] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </figure>
            </Reveal>
          </div>
        </section>

        {/* Galerie filtrable des réalisations */}
        <section className="container mx-auto max-w-6xl px-4 py-12 md:py-16" aria-labelledby="realizations-gallery-title">
          <Reveal className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div>
              <h2
                id="realizations-gallery-title"
                className="text-2xl font-semibold tracking-[-0.015em] text-slate-900 md:text-[1.75rem]"
              >
                {t('publicPages.photoSlots.realizationsTitle')}
              </h2>
              <p className="mt-2 max-w-[58ch] text-[15px] leading-6 text-slate-600">
                {t('publicPages.photoSlots.realizationsIntro')}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-1.5" role="tablist" aria-label={t('publicPages.photoSlots.realizationsTitle')}>
              {filterTabs.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(tab.id)}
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

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredRealizations.map((item, idx) => {
              const title = t(`publicPages.photoSlots.${item.altKey}`);
              return (
                <Reveal key={item.src} delayMs={(idx % 3) * 45} className="pub-card-host h-full">
                  <article className="pub-card-surface group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white group-hover:border-slate-300">
                    <div className="aspect-[16/10] overflow-hidden bg-slate-100">
                      <img
                        src={item.src}
                        alt={title}
                        loading="lazy"
                        className="pub-card-media h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
                        <p className="mt-1 text-xs text-slate-500">{item.process}</p>
                      </div>
                      <Link
                        to="/contact"
                        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D6100] transition-colors hover:text-[#3F5000]"
                      >
                        <span>{tContent('quoteSimilar')}</span>
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* Pôles de savoir-faire — Explorateur clair */}
        <section className="border-y border-slate-200/80 bg-slate-50/50 py-12 md:py-16">
          <div className="container mx-auto max-w-6xl px-4">
            <Reveal className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-[-0.015em] text-slate-900 md:text-[1.75rem]">
                {tContent('servicesTitle')}
              </h2>
              <p className="mt-2 text-[15px] leading-7 text-slate-600">
                {tContent('servicesIntro')}
              </p>
            </Reveal>

            <div className="mt-8 grid gap-6 lg:grid-cols-12">
              <div
                className="grid gap-1.5 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1"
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
                      className={`flex min-h-[44px] items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-slate-300 bg-white text-slate-950 shadow-xs'
                          : 'border-transparent bg-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-[#4D6100]' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className={`truncate text-sm ${active ? 'font-semibold' : 'font-medium'}`}>
                          {service.title}
                        </span>
                      </span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                          active ? 'translate-x-0.5 text-slate-900' : 'text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              <article
                key={activeService.id}
                className="pub-panel-swap flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white lg:col-span-7"
              >
                <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
                  <img
                    src={activeService.photo}
                    alt={activeService.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-6 md:p-8">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4FCE3] text-[#4D6100]">
                        <ActiveServiceIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="text-xl font-semibold text-slate-900">
                        {activeService.title}
                      </h3>
                    </div>
                    <p className="mt-3 text-[15px] leading-7 text-slate-600">
                      {activeService.description}
                    </p>
                    <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600">
                      <span className="font-semibold text-slate-800">{tContent('highlightsLabel')} : </span>
                      {activeService.equipment}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
                    <Link
                      to="/contact"
                      className="group inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#c6e911] px-4 py-2 text-xs font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                    >
                      <span>{tContent('quoteSimilar')}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/entreprise"
                      className="inline-flex min-h-[38px] items-center rounded-full border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      {t('publicPages.company')}
                    </Link>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Pôle Développement Web & Applications */}
        <section className="container mx-auto max-w-6xl px-4 pt-12 md:pt-16">
          <Reveal>
            <DigitalAtelierLab />
          </Reveal>
        </section>

        {/* Références clients */}
        <section className="container mx-auto max-w-6xl px-4 py-12 md:py-16">
          <Reveal className="text-center">
            <h2 className="text-xl font-semibold text-slate-900 md:text-2xl">
              {tContent('clientsTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-[55ch] text-sm text-slate-600">
              {tContent('clientsIntro')}
            </p>
          </Reveal>

          <div className="pub-marquee-wrapper relative mt-7 overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50/50 py-3.5">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-white to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-white to-transparent" />
            <ul className="pub-marquee-track items-center gap-3 px-3">
              {clients.map((client) => (
                <li
                  key={client}
                  className="flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white px-5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-950"
                >
                  {client}
                </li>
              ))}
              {clients.map((client) => (
                <li
                  key={`dup-${client}`}
                  aria-hidden="true"
                  className="flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white px-5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-950"
                >
                  {client}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default RealisationsPage;
