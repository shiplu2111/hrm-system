import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Calendar, Check, MessageCircle, MessageSquare } from 'lucide-react';
import { apiClient } from '../../../api/client';
import { ContactRouterForm } from '../../../components/leads/ContactRouterForm';
import { ButtonLink, Container, Section } from '../../../components/marketing';
import { getDictionary, resolveWebsiteLocale } from '../../../i18n';
import { buildWhatsAppHref, fetchPublicSiteSettingsBundle } from '../../../lib/cms-site-settings';
import { buildPageMetadata } from '../../../lib/seo';

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = resolveWebsiteLocale(rawLocale);
  const dict = getDictionary(locale);
  return buildPageMetadata({
    title: dict.leads.contact.metaTitle,
    description: dict.leads.contact.metaDescription,
    path: '/contact',
    locale,
    eyebrow: dict.leads.contact.eyebrow,
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale = resolveWebsiteLocale(rawLocale);
  const dict = getDictionary(locale);
  const copy = dict.leads.contact;
  const [countries, siteSettings] = await Promise.all([
    apiClient.countries.list({ revalidate: 60 }),
    fetchPublicSiteSettingsBundle(),
  ]);
  const whatsappHref = buildWhatsAppHref(
    siteSettings.contact.whatsappNumber || siteSettings.contact.phone,
    locale === 'bn'
      ? 'হ্যালো MONO-HR টিম, আমি ডেমো ও ৯০ দিনের আর্লি অ্যাক্সেস পাইলট সম্পর্কে কথা বলতে চাই।'
      : 'Hello MONO-HR team, I would like to ask about a demo and the 90-day Early Access Pilot.',
  );

  return (
    <Section surface="tinted" rhythm="default" className="relative overflow-hidden">
      <div className="hero-grid absolute inset-0 -z-10 pointer-events-none" aria-hidden="true" />
      <Container>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-5 space-y-6">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full surface text-xs font-semibold text-[rgb(var(--text-secondary))]">
              <MessageSquare className="w-3.5 h-3.5 text-primary-600" aria-hidden="true" />
              <span>{copy.eyebrow}</span>
            </span>

            <h1 className="text-display-md sm:text-display-xl font-bold tracking-tight text-[rgb(var(--text-primary))]">
              {copy.title}
            </h1>

            <p className="text-base sm:text-lead-lg text-[rgb(var(--text-secondary))] leading-relaxed">
              {copy.subtitle}
            </p>

            <ul className="space-y-3 pt-2">
              {copy.asidePoints.map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-2.5 text-sm text-[rgb(var(--text-secondary))]"
                >
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-primary-50 border border-primary-200 flex items-center justify-center shrink-0 text-primary-700">
                    <Check className="w-3 h-3" aria-hidden="true" />
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>

            <div className="surface rounded-2xl p-5 space-y-3 border border-[rgb(var(--border-strong))]">
              <p className="text-sm font-semibold text-[rgb(var(--text-primary))]">
                {copy.quickConnect.heading}
              </p>
              <p className="text-xs text-[rgb(var(--text-secondary))] leading-relaxed">
                {copy.quickConnect.description}
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                {whatsappHref ? (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-success-600 hover:bg-success-700 text-white px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    <span>{copy.quickConnect.whatsappCta}</span>
                  </a>
                ) : null}
                <ButtonLink
                  href="/demo"
                  variant="outline"
                  size="md"
                  leadingIcon={<Calendar className="w-4 h-4" aria-hidden="true" />}
                >
                  {copy.quickConnect.demoCta}
                </ButtonLink>
              </div>
              {siteSettings.contact.phone ? (
                <p className="text-xs text-[rgb(var(--text-muted))] pt-1">
                  {copy.quickConnect.phonePrefix}{' '}
                  <span className="font-mono font-medium text-[rgb(var(--text-primary))]">
                    {siteSettings.contact.whatsappNumber || siteSettings.contact.phone}
                  </span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="lg:col-span-7 min-w-0">
            <Suspense fallback={null}>
              <ContactRouterForm countries={countries} />
            </Suspense>
          </div>
        </div>
      </Container>
    </Section>
  );
}
