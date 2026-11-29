import { useEffect, useState } from 'react';
import { publicApi } from './api';

export interface PublicPack { assocType: string; billingCycle: string; price: number }

// Prices come from the packs managed in the super admin, so the landing pages
// always show what is sold. Falls back to the built-in prices if the call fails.
export function usePackPrices() {
  const [packs, setPacks] = useState<PublicPack[] | null>(null);
  useEffect(() => { publicApi.getPacks().then((r) => setPacks(r.data)).catch(() => setPacks(null)); }, []);
  const priceOf = (assocType: string, billingCycle = 'MONTHLY'): number | undefined =>
    packs?.find((p) => p.assocType === assocType && p.billingCycle === billingCycle)?.price
    ?? packs?.find((p) => p.assocType === assocType)?.price;
  return { packs, priceOf };
}
