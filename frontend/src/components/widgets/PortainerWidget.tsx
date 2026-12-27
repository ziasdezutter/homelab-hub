import { Boxes } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface PortainerWidgetProps {
  snapshot: ServiceSnapshot;
}

export function PortainerWidget({ snapshot }: PortainerWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Boxes className="h-5 w-5" />}
      accentClass="border-sky-500/25 bg-sky-500/10 text-sky-400"
      subtitle="Containers"
    />
  );
}
