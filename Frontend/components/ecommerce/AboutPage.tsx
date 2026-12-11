import React, { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Building2, CheckCircle2, Code2, Layers, MapPin } from 'lucide-react';
import { useI18n } from '../../i18n';
import communicationImage from '../../assets/slide1.jpg';
import ECommerceFooter from './ECommerceFooter';
import PublicSiteHeader from './PublicSiteHeader';
import { DigitalAtelierLab, Reveal } from './PublicMotionPrimitives';

const AboutPage: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const tPage = (key: string) => t(`publicPages.aboutContent.${key}`);
  const [activeStepIndex, setActiveStepIndex] = useState(0);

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
      label: tPage('milestones.digital'),
      desc: tPage('milestones.digitalDesc'),
      icon: Code2,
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
        {/* Hero clair, sobre et spacieux */}
        <section className="border-b border-slate-200/80 bg-slate-50/50">
          <div className="container mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-12 md:py-16">
            <Reveal immediate className="md:col-span-7">
              <h1 className="text-3xl font-semibold leading-[1.18] tracking-[-0.02em] text-slate-900 md:text-4xl">
                {tPage('title')}
              </h1>

              <p className="mt-4 max-w-[56ch] text-[15px] leading-7 text-slate-600 md:text-base">
                {tPage('intro')}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/entreprise"
                  className="group inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2.5 text-sm font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tPage('cta')}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/realisations"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  <span>{tPage('projectsLink')}</span>
                </Link>
              </div>
            </Reveal>

            <Reveal immediate delayMs={80} as="figure" className="group overflow-hidden rounded-2xl border border-slate-200 bg-white md:col-span-5">
              <div className="overflow-hidden">
                <img
                  src={communicationImage}
                  alt={tPage('visualAlt')}
                  className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <figcaption className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                {tPage('visualCaption')}
              </figcaption>
            </Reveal>
          </div>

          {/* Repères structurants légers */}
          <div className="border-t border-slate-200/80 bg-white">
            <div className="container mx-auto grid max-w-6xl divide-y divide-slate-200/70 px-4 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-5">
              {milestones.map(({ label, desc, icon: Icon }) => (
                <div key={label} className="py-5 sm:px-5 first:sm:pl-0 last:sm:pr-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#4D6100]">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-slate-600">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Histoire & Atelier intégré */}
        <section className="container mx-auto grid max-w-6xl items-center gap-12 px-4 py-12 md:grid-cols-12 md:py-16">
          <Reveal className="space-y-5 md:col-span-6">
            <h2 className="text-2xl font-semibold tracking-[-0.015em] text-slate-900 md:text-[1.75rem]">
              {tPage('storyTitle')}
            </h2>
            <p className="max-w-[58ch] text-[15px] leading-7 text-slate-600">
              {tPage('story')}
            </p>

            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-6">
              <h3 className="text-base font-semibold text-slate-900">{tPage('expertiseTitle')}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{tPage('expertise')}</p>
              <div className="mt-5 flex flex-wrap items-center gap-5">
                <Link
                  to="/realisations"
                  className="group inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D6100] underline decoration-[#c6e911] decoration-2 underline-offset-4 hover:text-[#3F5000]"
                >
                  <span>{tPage('projectsLink')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950"
                >
                  <span>{tPage('catalogCta')}</span>
                </Link>
              </div>
            </div>
          </Reveal>

          <Reveal delayMs={80} as="figure" className="group overflow-hidden rounded-2xl border border-slate-200 bg-white md:col-span-6">
            <div className="overflow-hidden">
              <img
                src="/realisations/equipe-caapmedia.jpeg"
                alt={t('publicPages.companyContent.teamPhoto')}
                className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </div>
            <figcaption className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              {t('publicPages.companyContent.teamPhoto')} · Douala, Ange Raphaël
            </figcaption>
          </Reveal>
        </section>

        {/* Pôle Applications & Solutions Web */}
        <section className="container mx-auto max-w-6xl px-4 pb-12 md:pb-16">
          <Reveal>
            <DigitalAtelierLab />
          </Reveal>
        </section>

        {/* Parcours de projet sobre et interactif */}
        <section className="border-y border-slate-200/80 bg-slate-50/50 py-12 md:py-16">
          <div className="container mx-auto max-w-6xl px-4">
            <Reveal className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-[-0.015em] text-slate-900 md:text-[1.75rem]">
                {tPage('processTitle')}
              </h2>
              <p className="mt-2 text-[15px] leading-7 text-slate-600">
                {tPage('processIntro')}
              </p>
            </Reveal>

            <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, index) => {
                const isActive = index === activeStepIndex;
                return (
                  <Reveal key={step.num} delayMs={index * 45} as="li" className="pub-card-host">
                    <button
                      type="button"
                      onMouseEnter={() => setActiveStepIndex(index)}
                      onFocus={() => setActiveStepIndex(index)}
                      onClick={() => setActiveStepIndex(index)}
                      className={`pub-card-surface flex h-full w-full flex-col justify-between rounded-2xl border p-5 text-left transition-colors ${
                        isActive
                          ? 'border-slate-300 bg-white shadow-xs'
                          : 'border-slate-200/80 bg-white/70 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold transition-colors ${
                              isActive ? 'text-[#4D6100]' : 'text-slate-400'
                            }`}
                          >
                            {step.num}
                          </span>
                          <span
                            className={`h-1 w-8 rounded-full transition-colors ${
                              isActive ? 'bg-[#c6e911]' : 'bg-slate-200'
                            }`}
                          />
                        </div>
                        <h3 className="mt-3 text-[15px] font-semibold text-slate-900">{step.title}</h3>
                        <p className="mt-2 text-sm leading-6 text-slate-600">{step.desc}</p>
                      </div>
                    </button>
                  </Reveal>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Ancrage Douala & passage à l'action (clair) */}
        <section className="container mx-auto max-w-6xl px-4 py-12 md:py-16">
          <Reveal>
            <div className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-slate-50/70 p-7 md:flex-row md:items-center md:p-10">
              <div className="max-w-2xl">
                <h2 className="text-xl font-semibold tracking-[-0.015em] text-slate-900 md:text-2xl">
                  {tPage('regionalTitle')}
                </h2>
                <p className="mt-2 text-[15px] leading-7 text-slate-600">{tPage('regional')}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <Link
                  to="/contact"
                  className="group inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#c6e911] px-5 py-2 text-sm font-semibold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                >
                  <span>{tPage('contactCta')}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/"
                  className="inline-flex min-h-[42px] items-center rounded-full border border-slate-200 bg-white px-5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  {tPage('catalogCta')}
                </Link>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <ECommerceFooter onBackToShop={() => navigate({ to: '/' })} />
    </div>
  );
};

export default AboutPage;
