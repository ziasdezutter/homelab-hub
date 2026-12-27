import { Gamepad2 } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface CraftyWidgetProps {
  snapshot: ServiceSnapshot;
}

export function CraftyWidget({ snapshot }: CraftyWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Gamepad2 className="h-5 w-5" />}
      accentClass="border-lime-500/25 bg-lime-500/10 text-lime-400"
      subtitle="Minecraft"
    />
  );
}
