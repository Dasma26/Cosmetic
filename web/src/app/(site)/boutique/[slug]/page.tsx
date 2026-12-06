'use client';

import { use } from 'react';
import { ProductView } from '@/components/site/product-view';

export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <ProductView slug={slug} />;
}
