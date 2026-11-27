import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Radio,
  ShieldAlert,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import AmbulanceTwinView from './AmbulanceTwinView';
import { AMBULANCE_UNITS, type DispatchHospital } from '../lib/ambulanceTwin';
import {
  controlDispatch,
  deleteDispatchPermanently,
  fetchHospitalQueue,
  flagFraudDispatch,
  type DispatchRecord,
} from '../lib/dispatchApi';
import type { UserSession } from '../lib/auth';

interface HospitalControlCenterProps {
  user: UserSession;
  recommendedHospitals: DispatchHospital[];
  isDark: boolean;
}

type QueueFilter = 'active' | 'pending' | 'completed' | 'fraud';

export default function HospitalControlCenter({
  user,
  recommendedHospitals,
  isDark,
}: HospitalControlCenterProps) {
  const [queue, setQueue] = useState<DispatchRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>('active');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const items = await fetchHospitalQueue(true);
      setQueue(items);
      setError(null);
      setSelectedId((prev) => {
        if (prev && items.some((i) => i.id === prev)) return prev;
        const firstActive = items.find((i) => i.status !== 'rejected_fraud');
        return firstActive?.id || items[0]?.id || null;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dispatch queue');
    }
  }, []);

  useEffect(() => {
    const t0 = setTimeout(() => {
      void loadQueue();
    }, 0);
    const interval = setInterval(() => {
      void loadQueue();
    }, 1200);
    return () => {
      clearTimeout(t0);
      clearInterval(interval);
    };
  }, [loadQueue]);

  const counts = useMemo(() => {
    const pending = queue.filter((q) => q.status === 'pending').length;
    const enRoute = queue.filter((q) =>
      ['dispatched', 'en_route', 'approaching'].includes(q.status)
    ).length;
    const completed = queue.filter((q) => ['arrived', 'cancelled'].includes(q.status)).length;
    const fraud = queue.filter((q) => q.status === 'rejected_fraud').length;
    return { pending, enRoute, completed, fraud, active: pending + enRoute };
  }, [queue]);

  const filteredQueue = useMemo(() => {
    switch (filter) {
      case 'pending':
        return queue.filter((q) => q.status === 'pending');
      case 'completed':
        return queue.filter((q) => ['arrived', 'cancelled'].includes(q.status));
      case 'fraud':
        return queue.filter((q) => q.status === 'rejected_fraud');
      case 'active':
      default:
        return queue.filter((q) =>
          ['pending', 'dispatched', 'en_route', 'approaching', 'arrived'].includes(q.status)
        );
    }
  }, [queue, filter]);

  const selectedDispatch = useMemo(
    () => queue.find((q) => q.id === selectedId) || null,
    [queue, selectedId]
  );

  const handleQuickApprove = async (record: DispatchRecord) => {
    setBusyId(record.id);
    try {
      const unit = AMBULANCE_UNITS[0];
      const updated = await controlDispatch(record.id, {
        action: 'approve_dispatch',
        unit_id: unit.id,
        unit_call_sign: unit.callSign,
      });
      setQueue((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
      setSelectedId(updated.id);
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickRemoveFraud = async (record: DispatchRecord) => {
    setBusyId(record.id);
    try {
      const updated = await flagFraudDispatch(
        record.id,
        'Flagged and removed as fraudulent/invalid request by Hospital Admin.'
      );
      setQueue((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async (dispatchId: string) => {
    setBusyId(dispatchId);
    try {
      await deleteDispatchPermanently(dispatchId);
      setQueue((prev) => prev.filter((q) => q.id !== dispatchId));
      if (selectedId === dispatchId) setSelectedId(null);
    } finally {
      setBusyId(null);
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <div className="h-full grid grid-cols-1 xl:grid-cols-12 gap-5 min-h-0">
      {/* ─── Left 4 Cols: Hospital Emergency Request Queue ─── */}
      <div className="xl:col-span-4 card rounded-3xl flex flex-col min-h-0 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/5 flex items-center justify-between flex-shrink-0 bg-gradient-to-r from-rose-50/70 dark:from-rose-950/30 to-white dark:to-transparent">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-rose-50 dark:bg-rose-500/15 rounded-xl border border-rose-200 dark:border-rose-500/30">
              <Radio size={16} className="text-rose-600 dark:text-rose-400 animate-pulse" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Hospital Emergency Queue
              </h2>
              <p className="text-[11px] text-slate-400 dark:text-slate-400 truncate max-w-[200px]">
                {user.hospital_name || 'Central Hospital Command'}
              </p>
            </div>
          </div>
          {counts.pending > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold animate-pulse">
              {counts.pending} Pending
            </span>
          )}
        </div>

        {/* Filter Pills */}
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/5 flex items-center gap-1.5 overflow-x-auto flex-shrink-0">
          {(
            [
              { key: 'active', label: `Active (${counts.active})` },
              { key: 'pending', label: `Pending (${counts.pending})` },
              { key: 'completed', label: `Done (${counts.completed})` },
              { key: 'fraud', label: `Fraud (${counts.fraud})` },
            ] as { key: QueueFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilter(tab.key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                filter === tab.key
                  ? 'bg-slate-800 dark:bg-teal-500/20 text-white dark:text-teal-300 border border-transparent dark:border-teal-500/30'
                  : 'bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border border-slate-100 dark:border-white/5'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Queue List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 min-h-0">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {filteredQueue.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10">
              <div className="w-12 h-12 rounded-2xl bg-slate-50 dark:bg-slate-800 flex items-center justify-center mb-3 border border-slate-100 dark:border-white/5">
                <Ambulance size={22} className="text-slate-400" />
              </div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                No {filter} requests
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                When a customer requests an emergency ambulance, it will appear here instantly for your approval.
              </p>
            </div>
          ) : (
            filteredQueue.map((item) => {
              const isSelected = item.id === selectedId;
              const isPending = item.status === 'pending';
              const isFraud = item.status === 'rejected_fraud';

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-teal-50/70 dark:bg-teal-500/10 border-teal-300 dark:border-teal-500/40 shadow-sm'
                      : isPending
                      ? 'bg-amber-50/60 dark:bg-amber-500/5 border-amber-200 dark:border-amber-500/25 hover:border-amber-300'
                      : 'bg-white dark:bg-slate-900/40 border-slate-100 dark:border-white/5 hover:border-slate-200 dark:hover:border-white/15'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center space-x-1.5">
                        {isPending && <AlertTriangle size={12} className="text-amber-500 shrink-0" />}
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                          {item.emergency_type}
                        </p>
                      </div>
                      <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 truncate mt-0.5">
                        {item.hospital_name}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase shrink-0 ${
                        isPending
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : isFraud
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                          : item.status === 'arrived'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                      }`}
                    >
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center space-x-1">
                      <UserIcon size={10} />
                      <span>{item.patient_name}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <Phone size={10} />
                      <span>{item.patient_phone}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <Clock size={10} />
                      <span>{formatTime(item.created_at)}</span>
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 flex items-center space-x-1 mt-1 truncate">
                    <MapPin size={10} className="shrink-0" />
                    <span className="truncate">{item.pickup_label}</span>
                  </p>

                  {/* Quick Actions */}
                  {isPending && (
                    <div
                      className="mt-2.5 grid grid-cols-2 gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        disabled={busyId === item.id}
                        onClick={() => handleQuickApprove(item)}
                        className="flex items-center justify-center space-x-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors disabled:opacity-50"
                      >
                        <CheckCircle2 size={11} />
                        <span>Approve & Go</span>
                      </button>
                      <button
                        disabled={busyId === item.id}
                        onClick={() => handleQuickRemoveFraud(item)}
                        className="flex items-center justify-center space-x-1 py-1.5 px-2 rounded-lg bg-red-50 dark:bg-red-500/15 hover:bg-red-100 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/30 text-[10px] font-bold transition-colors disabled:opacity-50"
                      >
                        <ShieldAlert size={11} />
                        <span>Remove Fraud</span>
                      </button>
                    </div>
                  )}

                  {(isFraud || item.status === 'cancelled' || item.status === 'arrived') && (
                    <div className="mt-2 flex justify-end" onClick={(e) => e.stopPropagation()}>
                      <button
                        disabled={busyId === item.id}
                        onClick={() => handlePermanentDelete(item.id)}
                        className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg text-[10px] font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 size={11} />
                        <span>Delete Permanently</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ─── Right 8 Cols: Live 3D Ambulance Twin & Hospital Controls ─── */}
      <div className="xl:col-span-8 min-h-0">
        <AmbulanceTwinView
          mode="admin"
          user={user}
          recommendedHospitals={recommendedHospitals}
          activeHospital={null}
          onSelectHospital={() => {}}
          isDark={isDark}
          adminDispatch={selectedDispatch}
          onAdminDispatchUpdated={(updated) => {
            setQueue((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
          }}
          onAdminDeletePermanent={handlePermanentDelete}
        />
      </div>
    </div>
  );
}
