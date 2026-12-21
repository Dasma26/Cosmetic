import type { Metadata } from 'next';
import { ContactPage } from '@/components/site/content-pages';
import { describe, pageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = await describe('contact');
  return pageMetadata({ title, description, path: '/contact' });
}

export default function Page() {
  return <ContactPage />;
}
