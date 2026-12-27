import { Network } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface NpmWidgetProps {
  snapshot: ServiceSnapshot;
}

export function NpmWidget({ snapshot }: NpmWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Network className="h-5 w-5" />}
      accentClass="border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
      subtitle="Proxy"
    />
  );
}
