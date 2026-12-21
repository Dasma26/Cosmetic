import type { Metadata } from 'next';
import { FaqPage } from '@/components/site/content-pages';
import { JsonLd } from '@/components/seo/json-ld';
import { describe, faqJsonLd, pageMetadata } from '@/lib/seo';
import { getFaq } from '@/lib/seo-data';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = await describe('faq');
  return pageMetadata({ title, description, path: '/faq' });
}

export default async function Page() {
  // Questions/réponses lisibles par Google (résultats enrichis « Questions fréquentes »)
  const faq = await getFaq();
  return (
    <>
      <JsonLd data={faqJsonLd(faq)} />
      <FaqPage />
    </>
  );
}
