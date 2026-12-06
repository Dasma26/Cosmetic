'use client';

import { use } from 'react';
import { ProductEditor } from '@/components/admin/product-editor';

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ProductEditor id={id} />;
}
