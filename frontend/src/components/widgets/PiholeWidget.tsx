import { Shield } from 'lucide-react';
import type { ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface PiholeWidgetProps {
  snapshot: ServiceSnapshot;
  pendingAction: string | null;
  feedback: { ok: boolean; message: string } | null;
  onAction: (serviceId: string, actionId: string) => void;
}

export function PiholeWidget({ snapshot, pendingAction, feedback, onAction }: PiholeWidgetProps) {
  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Shield className="h-5 w-5" />}
      accentClass="border-rose-500/25 bg-rose-500/10 text-rose-400"
      subtitle="DNS-filter"
      pendingAction={pendingAction}
      feedback={feedback}
      onAction={(actionId) => onAction(snapshot.id, actionId)}
    />
  );
}
