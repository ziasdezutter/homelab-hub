import { Gamepad2, Globe, HardDrive, Home, Image, Router, Server } from 'lucide-react';
import type { ServiceId, ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface PlaceholderWidgetProps {
  snapshot: ServiceSnapshot;
}

const SERVICE_STYLE: Partial<Record<ServiceId, { icon: typeof Server; accent: string }>> = {
  immich: {
    icon: Image,
    accent: 'border-indigo-500/25 bg-indigo-500/10 text-indigo-400',
  },
  truenas: {
    icon: HardDrive,
    accent: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-400',
  },
  router: {
    icon: Router,
    accent: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
  },
  npm: {
    icon: Globe,
    accent: 'border-teal-500/25 bg-teal-500/10 text-teal-400',
  },
  crafty: {
    icon: Gamepad2,
    accent: 'border-violet-500/25 bg-violet-500/10 text-violet-400',
  },
  homeassistant: {
    icon: Home,
    accent: 'border-blue-500/25 bg-blue-500/10 text-blue-400',
  },
};

export function PlaceholderWidget({ snapshot }: PlaceholderWidgetProps) {
  const style = SERVICE_STYLE[snapshot.id];
  const Icon = style?.icon ?? Server;
  const accentClass = style?.accent ?? 'border-slate-700 bg-slate-800 text-slate-300';

  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Icon className="h-5 w-5" />}
      accentClass={accentClass}
      subtitle="Basis health-check"
    />
  );
}
