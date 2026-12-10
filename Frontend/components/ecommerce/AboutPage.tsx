import React from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Building2, CheckCircle2, Layers, MapPin } from 'lucide-react';
import { useI18n } from '../../i18n';
import communicationImage from '../../assets/slide1.jpg';
import ECommerceFooter from './ECommerceFooter';
import PublicSiteHeader from './PublicSiteHeader';

const AboutPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const tPage = (key: string) => t(`publicPages.aboutContent.${key}`);

  const milestones = [
    {
      label: tPage('milestones.since'),
      desc: tPage('milestones.sinceDesc'),
      icon: Building2,
    },
    {
      label: tPage('milestones.integrated'),
      desc: tPage('milestones.integratedDesc'),
      icon: Layers,
    },
    {
      label: tPage('milestones.equipment'),
      desc: tPage('milestones.equipmentDesc'),
      icon: CheckCircle2,
    },
    {
      label: tPage('milestones.coverage'),
      desc: tPage('milestones.coverageDesc'),
      icon: MapPin,
    },
  ];

  const steps = [
    { num: '01', title: tPage('steps.briefTitle'), desc: tPage('steps.briefDesc') },
    { num: '02', title: tPage('steps.designTitle'), desc: tPage('steps.designDesc') },
    { num: '03', title: tPage('steps.productionTitle'), desc: tPage('steps.productionDesc') },
    { num: '04', title: tPage('steps.deliveryTitle'), desc: tPage('steps.deliveryDesc') },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <PublicSiteHeader />

      <main className="flex-1">
        {/* Hero asymétrique sombre signature */}
        <section className="bg-[#141619] text-white">
          <div className="container mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-12 md:py-20">
            <div className="md:col-span-7">
              <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-white md:text-5xl lg:text-[3.25rem]">
                {tPage('title')}
              </h1>

              <p className="mt-5 max-w-[60ch] text-base leading-7 text-slate-300 md:text-lg md:leading-8">
                {tPage('intro')}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/entreprise"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#c6e911] px-6 py-3 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tPage('cta')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/realisations"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-[#c6e911]/60 hover:text-[#c6e911]"
                >
                  <span>{tPage('projectsLink')}</span>
                </Link>
              </div>
            </div>

            <figure className="overflow-hidden rounded-2xl border border-white/10 bg-[#1E2126] md:col-span-5">
              <img
                src={communicationImage}
                alt={tPage('visualAlt')}
                className="aspect-[4/3] w-full object-cover"
              />
              <figcaption className="border-t border-white/10 px-4 py-3 text-xs text-slate-300">
                {tPage('visualCaption')}
              </figcaption>
            </figure>
          </div>

          {/* Repères structurants sans cartes génériques */}
          <div className="border-t border-white/10 bg-[#1A1D21]">
            <div className="container mx-auto grid max-w-6xl divide-y divide-white/10 px-4 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
              {milestones.map(({ label, desc, icon: Icon }) => (
                <div key={label} className="py-5 sm:px-5 first:sm:pl-0 last:sm:pr-0">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#c6e911]">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Histoire & Atelier intégré */}
        <section className="container mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-12 md:py-20">
          <div className="space-y-6 md:col-span-6">
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] text-slate-900">
              {tPage('storyTitle')}
            </h2>
            <p className="max-w-[60ch] text-base leading-7 text-slate-600">
              {tPage('story')}
            </p>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
              <h3 className="text-lg font-bold text-slate-900">{tPage('expertiseTitle')}</h3>
              <p className="mt-2.5 text-sm leading-7 text-slate-600">{tPage('expertise')}</p>
              <div className="mt-5 flex flex-wrap items-center gap-4">
                <Link
                  to="/realisations"
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#4D6100] hover:text-[#3F5000] underline decoration-[#c6e911] decoration-2 underline-offset-4"
                >
                  <span>{tPage('projectsLink')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-950"
                >
                  <span>{tPage('catalogCta')}</span>
                </Link>
              </div>
            </div>
          </div>

          <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 md:col-span-6">
            <img
              src="/realisations/equipe-caapmedia.jpeg"
              alt={t('publicPages.companyContent.teamPhoto')}
              className="aspect-[4/3] w-full object-cover"
            />
            <figcaption className="border-t border-slate-200 bg-white px-5 py-3 text-xs font-medium text-slate-600">
              {t('publicPages.companyContent.teamPhoto')} · Douala, Ange Raphaël
            </figcaption>
          </figure>
        </section>

        {/* Parcours de production chronologique */}
        <section className="border-y border-slate-200 bg-slate-50/80 py-16">
          <div className="container mx-auto max-w-6xl px-4">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] text-slate-900">
                {tPage('processTitle')}
              </h2>
              <p className="mt-3 text-base leading-7 text-slate-600">
                {tPage('processIntro')}
              </p>
            </div>

            <ol className="mt-10 grid gap-6 md:grid-cols-4">
              {steps.map((step) => (
                <li
                  key={step.num}
                  className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between"
                >
                  <div>
                    <span className="font-mono-code inline-flex h-8 items-center rounded-md bg-[#F4FCE3] px-2.5 text-xs font-bold text-[#4D6100]">
                      {step.num}
                    </span>
                    <h3 className="mt-4 text-base font-bold text-slate-900">{step.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Ancrage Douala & passage à l'action */}
        <section className="container mx-auto max-w-6xl px-4 py-16">
          <div className="flex flex-col justify-between gap-8 rounded-3xl bg-[#141619] p-8 text-white md:flex-row md:items-center md:p-12">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em] text-white md:text-3xl">
                {tPage('regionalTitle')}
              </h2>
              <p className="mt-3 text-base leading-7 text-slate-300">{tPage('regional')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/contact"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#c6e911] px-6 py-3 text-sm font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
              >
                <span>{tPage('contactCta')}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-white transition-colors hover:border-[#c6e911]/60 hover:text-[#c6e911]"
              >
                {tPage('catalogCta')}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default AboutPage;
