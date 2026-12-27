import { AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { CustomServiceModal } from './components/CustomServiceModal';
import { HeaderBar } from './components/HeaderBar';
import { CraftyWidget } from './components/widgets/CraftyWidget';
import { CustomServiceWidget } from './components/widgets/CustomServiceWidget';
import { HomeAssistantWidget } from './components/widgets/HomeAssistantWidget';
import { ImmichWidget } from './components/widgets/ImmichWidget';
import { NpmWidget } from './components/widgets/NpmWidget';
import { PiholeWidget } from './components/widgets/PiholeWidget';
import { PlaceholderWidget } from './components/widgets/PlaceholderWidget';
import { PortainerWidget } from './components/widgets/PortainerWidget';
import { RouterWidget } from './components/widgets/RouterWidget';
import { TruenasWidget } from './components/widgets/TruenasWidget';
import { useServices } from './hooks/useServices';
import type { CustomServicePayload, ServiceCategory, ServiceSnapshot } from './types/service';

type FilterValue = 'all' | ServiceCategory;

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'Alles' },
  { value: 'network', label: 'Netwerk' },
  { value: 'infra', label: 'Infra' },
  { value: 'media', label: 'Media' },
  { value: 'automation', label: 'Automatisering' },
  { value: 'gaming', label: 'Gaming' },
];

export default function App() {
  const {
    title,
    services,
    checkedAt,
    loading,
    refreshing,
    error,
    autoRefresh,
    pendingAction,
    feedback,
    setAutoRefresh,
    refresh,
    runAction,
    createCustomService,
    updateCustomService,
    deleteCustomService,
  } = useServices();

  const [filter, setFilter] = useState<FilterValue>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceSnapshot | null>(null);

  const handleOpenAdd = () => {
    setEditingService(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (snapshot: ServiceSnapshot) => {
    setEditingService(snapshot);
    setModalOpen(true);
  };

  const handleSaveCustom = async (payload: CustomServicePayload, editingId: string | null) => {
    if (editingId) {
      return updateCustomService(editingId, payload);
    }
    return createCustomService(payload);
  };

  const visibleServices =
    filter === 'all' ? services : services.filter((service) => service.category === filter);

  const renderWidget = (snapshot: ServiceSnapshot) => {
    if (snapshot.custom) {
      return (
        <CustomServiceWidget
          key={snapshot.id}
          snapshot={snapshot}
          onEdit={handleOpenEdit}
          onDelete={deleteCustomService}
        />
      );
    }

    const cardFeedback =
      feedback && feedback.serviceId === snapshot.id
        ? { ok: feedback.ok, message: feedback.message }
        : null;

    switch (snapshot.id) {
      case 'pihole':
        return (
          <PiholeWidget
            key={snapshot.id}
            snapshot={snapshot}
            pendingAction={pendingAction}
            feedback={cardFeedback}
            onAction={(serviceId, actionId) => void runAction(serviceId, actionId)}
          />
        );
      case 'router':
        return <RouterWidget key={snapshot.id} snapshot={snapshot} />;
      case 'homeassistant':
        return <HomeAssistantWidget key={snapshot.id} snapshot={snapshot} />;
      case 'npm':
        return <NpmWidget key={snapshot.id} snapshot={snapshot} />;
      case 'crafty':
        return <CraftyWidget key={snapshot.id} snapshot={snapshot} />;
      case 'immich':
        return <ImmichWidget key={snapshot.id} snapshot={snapshot} />;
      case 'truenas':
        return <TruenasWidget key={snapshot.id} snapshot={snapshot} />;
      case 'portainer':
        return <PortainerWidget key={snapshot.id} snapshot={snapshot} />;
      default:
        return <PlaceholderWidget key={snapshot.id} snapshot={snapshot} />;
    }
  };

  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBar
        title={title}
        services={services}
        checkedAt={checkedAt}
        refreshing={refreshing}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={() => setAutoRefresh((prev) => !prev)}
        onRefresh={refresh}
        onAddService={handleOpenAdd}
      />

      <nav
        aria-label="Filter diensten"
        className="mb-5 flex items-center gap-2 overflow-x-auto pb-1"
      >
        {FILTERS.map((item) => {
          const isActive = filter === item.value;
          const count =
            item.value === 'all'
              ? services.length
              : services.filter((s) => s.category === item.value).length;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                isActive
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`tabular-nums rounded-full px-1.5 py-0.2 text-[10px] ${
                  isActive ? 'bg-sky-500/25 text-sky-200' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </nav>

      {error ? (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div
              key={`skeleton-${
                // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton cards
                index
              }`}
              className="h-52 animate-pulse rounded-2xl border border-slate-800/80 bg-slate-900/50"
            />
          ))}
        </div>
      ) : (
        <main className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleServices.map(renderWidget)}
        </main>
      )}

      <CustomServiceModal
        open={modalOpen}
        editing={editingService}
        onClose={() => {
          setModalOpen(false);
          setEditingService(null);
        }}
        onSave={handleSaveCustom}
      />
    </div>
  );
}
