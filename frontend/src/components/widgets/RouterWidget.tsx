import { Router } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface RouterWidgetProps {
  snapshot: ServiceSnapshot;
}

export function RouterWidget({ snapshot }: RouterWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Router className="h-5 w-5" />}
      accentClass="border-amber-500/25 bg-amber-500/10 text-amber-400"
      subtitle="Gateway"
    />
  );
}
