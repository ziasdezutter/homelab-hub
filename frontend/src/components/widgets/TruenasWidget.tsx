import { HardDrive } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface TruenasWidgetProps {
  snapshot: ServiceSnapshot;
}

export function TruenasWidget({ snapshot }: TruenasWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<HardDrive className="h-5 w-5" />}
      accentClass="border-cyan-500/25 bg-cyan-500/10 text-cyan-400"
      subtitle="NAS & opslag"
    />
  );
}
