import type { Metadata } from 'next';
import { GalleryPage } from '@/components/site/content-pages';
import { describe, pageMetadata } from '@/lib/seo';
import { getGallery } from '@/lib/seo-data';

export async function generateMetadata(): Promise<Metadata> {
  const [{ title, description }, photos] = await Promise.all([describe('gallery'), getGallery(1)]);
  return pageMetadata({ title, description, path: '/galerie', image: photos[0]?.media.jpegUrl ?? photos[0]?.media.url });
}

export default function Page() {
  return <GalleryPage />;
}
