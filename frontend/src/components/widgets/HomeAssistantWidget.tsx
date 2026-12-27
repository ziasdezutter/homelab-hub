import { Home } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface HomeAssistantWidgetProps {
  snapshot: ServiceSnapshot;
}

export function HomeAssistantWidget({ snapshot }: HomeAssistantWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Home className="h-5 w-5" />}
      accentClass="border-sky-500/25 bg-sky-500/10 text-sky-400"
      subtitle="Domotica"
    />
  );
}
