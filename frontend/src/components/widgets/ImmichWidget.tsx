import { Image } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface ImmichWidgetProps {
  snapshot: ServiceSnapshot;
}

export function ImmichWidget({ snapshot }: ImmichWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Image className="h-5 w-5" />}
      accentClass="border-indigo-500/25 bg-indigo-500/10 text-indigo-400"
      subtitle="Foto's & video's"
    />
  );
}
