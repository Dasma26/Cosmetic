import { use } from 'react';
import { ResellerDetail } from '@/components/admin/reseller/reseller-detail';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ResellerDetail id={id} />;
}
