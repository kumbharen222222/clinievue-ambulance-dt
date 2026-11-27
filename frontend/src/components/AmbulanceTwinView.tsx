import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Ambulance,
  Building2,
  CheckCircle2,
  Compass,
  Gauge,
  HeartPulse,
  Lock,
  Loader2,
  MapPin,
  Navigation,
  Pause,
  Phone,
  Play,
  Radio,
  RotateCcw,
  ShieldAlert,
  Siren,
  Thermometer,
  Trash2,
  User as UserIcon,
  Wind,
  XCircle,
  Zap,
} from 'lucide-react';
import Ambulance3DScene from './Ambulance3DScene';
import NagpurRouteMap from './NagpurRouteMap';
import {
  AMBULANCE_UNITS,
  DEFAULT_HOSPITALS,
  NAGPUR_PICKUP,
  getFallbackRouteCoords,
  getHotspots,
  interpolateLatLngRoute,
  resolveHospitalCoords,
  type CameraPreset,
  type DispatchHospital,
  type HotspotId,
  type TelemetrySnapshot,
  type TrafficLevel,
} from '../lib/ambulanceTwin';
import {
  cancelDispatch,
  controlDispatch,
  dismissDispatch,
  fetchMyActiveDispatch,
  flagFraudDispatch,
  requestAmbulanceDispatch,
  type DispatchRecord,
  type HospitalControlPayload,
} from '../lib/dispatchApi';
import type { UserSession } from '../lib/auth';

interface AmbulanceTwinViewProps {
  mode: 'customer' | 'admin';
  user: UserSession;
  recommendedHospitals: DispatchHospital[];
  activeHospital: DispatchHospital | null;
  onSelectHospital: (hospital: DispatchHospital) => void;
  isDark: boolean;
  adminDispatch?: DispatchRecord | null;
  onAdminDispatchUpdated?: (record: DispatchRecord) => void;
  onAdminDeletePermanent?: (dispatchId: string) => Promise<void>;
}

const EMERGENCY_PRESETS = [
  'Cardiac / Chest Pain',
  'Trauma / Road Accident',
  'Stroke / Neurological',
  'Respiratory Distress',
  'Obstetric / Maternal Emergency',
];

export default function AmbulanceTwinView({
  mode,
  user,
  recommendedHospitals,
  activeHospital,
  onSelectHospital,
  isDark,
  adminDispatch = null,
  onAdminDispatchUpdated,
  onAdminDeletePermanent,
}: AmbulanceTwinViewProps) {
  const hospitalList = useMemo(() => {
    const merged = [...recommendedHospitals];
    for (const def of DEFAULT_HOSPITALS) {
      if (!merged.some((h) => h.id === def.id || h.name.toLowerCase() === def.name.toLowerCase())) {
        merged.push(def);
      }
    }
    return merged;
  }, [recommendedHospitals]);

  // Customer mode backend-synced active dispatch
  const [customerDispatch, setCustomerDispatch] = useState<DispatchRecord | null>(null);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  // Customer request form state
  const [pickupLabel, setPickupLabel] = useState(NAGPUR_PICKUP.label);
  const [locatingPickup, setLocatingPickup] = useState(false);
  const [pickupLocationError, setPickupLocationError] = useState<string | null>(null);
  const [emergencyType, setEmergencyType] = useState(EMERGENCY_PRESETS[0]);
  const [patientName, setPatientName] = useState(user.name);
  const [patientPhone, setPatientPhone] = useState('');
  const [notes, setNotes] = useState('');

  // Admin control UI state
  const [adminUnitId, setAdminUnitId] = useState(AMBULANCE_UNITS[0].id);
  const [controlBusy, setControlBusy] = useState(false);
  const [showFraudPrompt, setShowFraudPrompt] = useState(false);
  const [fraudReason, setFraudReason] = useState('Duplicate / prank / unverified emergency request');

  // 3D Camera & Hotspot UI state
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('orbit');
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>('cabin');
  const [routeMap, setRouteMap] = useState<Record<string, [number, number][]>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastSyncAt, setLastSyncAt] = useState(() => Date.now());

  const activeRecord = mode === 'admin' ? adminDispatch : customerDispatch;

  // Poll customer's active dispatch every 1.2s so Hospital Admin permission & controls appear live
  useEffect(() => {
    if (mode !== 'customer') return;
    let cancelled = false;

    const load = async () => {
      const rec = await fetchMyActiveDispatch();
      if (!cancelled) {
        setCustomerDispatch(rec);
        setLastSyncAt(Date.now());
      }
    };

    load();
    const timer = setInterval(load, 1200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [mode]);

  // Update sync timestamp whenever adminDispatch updates from parent
  useEffect(() => {
    if (mode === 'admin' && adminDispatch) {
      const id = setTimeout(() => setLastSyncAt(Date.now()), 0);
      return () => clearTimeout(id);
    }
  }, [mode, adminDispatch]);

  // Smooth local animation clock (5 Hz)
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);

  // Determine target hospital for map & route
  const targetHospital: DispatchHospital = useMemo(() => {
    if (activeRecord) {
      const found = hospitalList.find(
        (h) =>
          h.id === activeRecord.hospital_id ||
          h.name.toLowerCase() === activeRecord.hospital_name.toLowerCase()
      );
      if (found) return found;
      return {
        id: activeRecord.hospital_id,
        name: activeRecord.hospital_name,
        city: activeRecord.hospital_city,
        distanceKm: activeRecord.distance_km,
        nabh: activeRecord.nabh,
        priceTier: activeRecord.price_tier || 'mid',
        specialty: activeRecord.specialty || undefined,
      };
    }
    return activeHospital || hospitalList[0];
  }, [activeRecord, activeHospital, hospitalList]);

  // Fetch real Nagpur road route via OSRM
  useEffect(() => {
    if (routeMap[targetHospital.id]) return;
    const dest = resolveHospitalCoords(targetHospital);
    const controller = new AbortController();
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${NAGPUR_PICKUP.lng},${NAGPUR_PICKUP.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`,
      { signal: controller.signal }
    )
      .then((res) => res.json())
      .then((data) => {
        const coords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length > 1) {
          const mapped: [number, number][] = coords.map(([lng, lat]: [number, number]) => [lat, lng]);
          setRouteMap((prev) => ({ ...prev, [targetHospital.id]: mapped }));
        }
      })
      .catch(() => {
        // Keep fallback Nagpur arterial coordinates if offline/rate-limited
      });
    return () => controller.abort();
  }, [targetHospital, routeMap]);

  const routeCoords = useMemo(
    () => routeMap[targetHospital.id] || getFallbackRouteCoords(targetHospital),
    [routeMap, targetHospital]
  );

  // Build real-time synchronized TelemetrySnapshot from backend DispatchRecord
  const telemetry: TelemetrySnapshot = useMemo(() => {
    const isRunning = Boolean(activeRecord?.is_running);
    const baseProgress = activeRecord ? activeRecord.progress : 0;
    const speedKmh = activeRecord ? activeRecord.speed_kmh : 0;
    const totalKm = Math.max(1.2, activeRecord ? activeRecord.distance_km : targetHospital.distanceKm);
    const elapsedSec = isRunning ? Math.min(3.0, Math.max(0, (nowMs - lastSyncAt) / 1000)) : 0;
    const simMultiplier = totalKm > 8 ? 14 : 6;
    const liveProgress = isRunning
      ? Math.min(1, baseProgress + ((speedKmh / 3600) * elapsedSec * simMultiplier) / totalKm)
      : baseProgress;

    const pt = interpolateLatLngRoute(routeCoords, liveProgress);
    const remainingKm = Math.max(0, Number(((1 - liveProgress) * totalKm).toFixed(2)));
    const etaMinutes =
      !activeRecord || activeRecord.status === 'pending'
        ? Math.max(2, Math.round(totalKm / 0.85))
        : liveProgress >= 1 || activeRecord.status === 'arrived'
        ? 0
        : Math.max(1, Math.ceil((remainingKm / Math.max(18, speedKmh)) * 60));

    const phase: TelemetrySnapshot['phase'] =
      !activeRecord || activeRecord.status === 'pending' || activeRecord.status === 'dispatched'
        ? 'dispatched'
        : activeRecord.status === 'arrived' || liveProgress >= 1
        ? 'arrived'
        : activeRecord.status === 'approaching' || liveProgress > 0.82
        ? 'approaching'
        : 'en_route';

    const t = nowMs / 1000;
    const activeMovement = Boolean(activeRecord?.permission_granted && activeRecord.status !== 'arrived');

    return {
      progress: liveProgress,
      speedKmh: activeMovement ? speedKmh : 0,
      distanceRemainingKm: remainingKm,
      etaMinutes,
      sirenActive: activeRecord ? activeRecord.siren_active : false,
      greenCorridor: activeRecord ? activeRecord.green_corridor : false,
      traffic: activeRecord ? activeRecord.traffic : 'moderate',
      engineRpm: activeMovement && isRunning ? Math.round(1100 + speedKmh * 28 + Math.sin(t * 3) * 60) : 760,
      coolantTempC: Number((87 + Math.sin(t * 0.2) * 1.2).toFixed(1)),
      fuelPercent: 86,
      batteryVoltage: 14.1,
      oxygenPercent: Number(Math.max(40, 96 - liveProgress * 12).toFixed(1)),
      oxygenPsi: Math.round(1960 - liveProgress * 220),
      cabinTempC: Number((21.2 + Math.sin(t * 0.3) * 0.3).toFixed(1)),
      heartRateBpm: Math.round(88 + Math.sin(t * 1.1) * 4),
      spo2Percent: Math.min(100, Math.max(94, Math.round(97 + Math.sin(t * 0.4) * 1))),
      bpSystolic: 128,
      bpDiastolic: 82,
      tirePressurePsi: 44,
      signalStrengthDbm: -61,
      edPreAlertSent: Boolean(activeRecord?.permission_granted),
      lat: pt.lat,
      lng: pt.lng,
      headingDeg: pt.headingDeg,
      phase,
    };
  }, [activeRecord, targetHospital, nowMs, lastSyncAt, routeCoords]);

  const hotspots = useMemo(() => getHotspots(telemetry, targetHospital), [telemetry, targetHospital]);
  const activeHotspotInfo = hotspots.find((h) => h.id === selectedHotspot) || hotspots[0];

  const handleUseCurrentLocation = () => {
    setPickupLocationError(null);
    if (!navigator.geolocation) {
      setPickupLocationError('Location access is not supported by this browser.');
      return;
    }

    setLocatingPickup(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const { latitude, longitude, accuracy } = coords;
        const gpsDetails = `GPS ${latitude.toFixed(5)}, ${longitude.toFixed(5)} (±${Math.round(accuracy)} m)`;
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${latitude}&lon=${longitude}`
          );
          if (!response.ok) throw new Error('Address lookup failed.');
          const data: { address?: Record<string, string>; display_name?: string } =
            await response.json();
          const address = data.address ?? {};
          const parts = [
            address.house_number,
            address.road,
            address.neighbourhood ?? address.suburb ?? address.village,
            address.city ?? address.town ?? address.city_district ?? address.municipality,
            address.state,
          ].filter((part): part is string => Boolean(part?.trim()));
          const label = [...new Set(parts)].join(', ') || data.display_name;
          if (!label) throw new Error('No address found for these coordinates.');
          setPickupLabel(`${label} · ${gpsDetails}`);
        } catch {
          setPickupLabel(gpsDetails);
          setPickupLocationError('Address lookup failed; pickup location was filled with GPS coordinates.');
        } finally {
          setLocatingPickup(false);
        }
      },
      (error) => {
        setPickupLocationError(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Allow location access and try again.'
            : 'Could not get your current location. Please try again or enter it manually.'
        );
        setLocatingPickup(false);
      },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
    );
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRequest(true);
    setRequestError(null);
    try {
      const created = await requestAmbulanceDispatch({
        hospital_id: targetHospital.id,
        hospital_name: targetHospital.name,
        hospital_city: targetHospital.city,
        distance_km: targetHospital.distanceKm,
        nabh: Boolean(targetHospital.nabh),
        price_tier: targetHospital.priceTier,
        specialty: targetHospital.specialty,
        pickup_label: pickupLabel,
        emergency_type: emergencyType,
        patient_name: patientName,
        patient_phone: patientPhone,
        notes,
      });
      setCustomerDispatch(created);
      setLastSyncAt(Date.now());
    } catch (err: unknown) {
      setRequestError(err instanceof Error ? err.message : 'Failed to submit emergency request');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleCustomerCancel = async () => {
    if (!customerDispatch) return;
    try {
      const updated = await cancelDispatch(customerDispatch.id);
      setCustomerDispatch(updated);
    } catch (err: unknown) {
      setRequestError(err instanceof Error ? err.message : 'Could not cancel request');
    }
  };

  const handleCustomerDismiss = async () => {
    if (!customerDispatch) return;
    try {
      await dismissDispatch(customerDispatch.id);
      setCustomerDispatch(null);
    } catch (err: unknown) {
      setRequestError(err instanceof Error ? err.message : 'Could not dismiss card');
    }
  };

  const handleAdminControl = async (payload: HospitalControlPayload) => {
    if (!adminDispatch) return;
    setControlBusy(true);
    try {
      const updated = await controlDispatch(adminDispatch.id, payload);
      setLastSyncAt(Date.now());
      onAdminDispatchUpdated?.(updated);
    } finally {
      setControlBusy(false);
    }
  };

  const handleAdminFraud = async () => {
    if (!adminDispatch) return;
    setControlBusy(true);
    try {
      const updated = await flagFraudDispatch(adminDispatch.id, fraudReason);
      setShowFraudPrompt(false);
      onAdminDispatchUpdated?.(updated);
    } finally {
      setControlBusy(false);
    }
  };

  const statusBadge = (() => {
    if (!activeRecord) {
      return {
        label: mode === 'admin' ? 'Standby' : 'Ready to Request',
        cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10',
      };
    }
    switch (activeRecord.status) {
      case 'pending':
        return {
          label: 'Awaiting Hospital Permission',
          cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
        };
      case 'dispatched':
        return {
          label: 'Permission Granted · Dispatched',
          cls: 'bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-500/30',
        };
      case 'en_route':
        return {
          label: 'En Route',
          cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
        };
      case 'approaching':
        return {
          label: 'Approaching ED',
          cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
        };
      case 'arrived':
        return {
          label: 'Arrived at ED',
          cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
        };
      case 'rejected_fraud':
        return {
          label: 'Removed (Fraudulent)',
          cls: 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 border-red-200 dark:border-red-500/30',
        };
      default:
        return {
          label: 'Cancelled',
          cls: 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-white/10',
        };
    }
  })();

  const assignedUnit =
    AMBULANCE_UNITS.find((u) => u.id === (activeRecord?.unit_id || adminUnitId)) || AMBULANCE_UNITS[0];

  return (
    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-0">
      {/* ─── Left 7 Cols: 3D Digital Twin Viewport & Telemetry HUD ─── */}
      <div className="lg:col-span-7 card rounded-3xl flex flex-col min-h-0 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/5 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-rose-50 dark:bg-rose-500/10 rounded-xl border border-rose-100 dark:border-rose-500/20">
              <Ambulance size={18} className="text-rose-500" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  3D Ambulance Digital Twin
                </h2>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                {assignedUnit.callSign} · {assignedUnit.type} ({assignedUnit.plate})
              </p>
            </div>
          </div>

          {/* Camera View Presets */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800/70 rounded-xl p-1 border border-slate-200/70 dark:border-white/5">
            {(['orbit', 'chase', 'top', 'cabin'] as CameraPreset[]).map((preset) => (
              <button
                key={preset}
                onClick={() => setCameraPreset(preset)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-all ${
                  cameraPreset === preset
                    ? 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* 3D Canvas + Floating Telemetry HUD */}
        <div className="relative flex-1 min-h-[290px] p-3">
          <Ambulance3DScene
            speedKmh={telemetry.speedKmh}
            sirenActive={telemetry.sirenActive}
            greenCorridor={telemetry.greenCorridor}
            hotspots={hotspots}
            selectedHotspot={selectedHotspot}
            onSelectHotspot={setSelectedHotspot}
            cameraPreset={cameraPreset}
            isDark={isDark}
          />

          {/* Top-Left Live Speed & ETA HUD */}
          <div className="pointer-events-none absolute top-5 left-5 flex items-center space-x-2.5">
            <div className="px-3.5 py-2 rounded-2xl bg-white/90 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-sm">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Speed</p>
              <p className="text-lg font-extrabold text-slate-800 dark:text-white leading-tight">
                {telemetry.speedKmh} <span className="text-[11px] font-semibold text-slate-400">km/h</span>
              </p>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-white/90 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-sm">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">ETA</p>
              <p className="text-lg font-extrabold text-teal-600 dark:text-teal-400 leading-tight">
                {activeRecord?.status === 'pending'
                  ? 'Pending'
                  : telemetry.etaMinutes === 0 && activeRecord?.status === 'arrived'
                  ? 'Arrived'
                  : `${telemetry.etaMinutes} min`}
              </p>
            </div>
            <div className="hidden sm:block px-3.5 py-2 rounded-2xl bg-white/90 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-sm">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Remaining</p>
              <p className="text-lg font-extrabold text-slate-800 dark:text-white leading-tight">
                {telemetry.distanceRemainingKm} <span className="text-[11px] font-semibold text-slate-400">km</span>
              </p>
            </div>
          </div>

          {/* Bottom-Right Selected Hotspot Telemetry Inspector */}
          {activeHotspotInfo && (
            <div className="absolute bottom-5 right-5 w-64 sm:w-72 rounded-2xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-lg p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                    {activeHotspotInfo.subsystem}
                  </p>
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">{activeHotspotInfo.label}</h4>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                    activeHotspotInfo.status === 'warning'
                      ? 'bg-amber-500/15 text-amber-500'
                      : activeHotspotInfo.status === 'active'
                      ? 'bg-rose-500/15 text-rose-500'
                      : 'bg-emerald-500/15 text-emerald-500'
                  }`}
                >
                  {activeHotspotInfo.status}
                </span>
              </div>
              <div className="space-y-1 my-2">
                {activeHotspotInfo.metrics.map((m) => (
                  <div key={m.label} className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 dark:text-slate-500">{m.label}</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">{m.value}</span>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug border-t border-slate-100 dark:border-white/5 pt-1.5">
                {activeHotspotInfo.description}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Live Vitals & Vehicle Strip */}
        <div className="px-4 py-3 border-t border-slate-100 dark:border-white/5 grid grid-cols-2 sm:grid-cols-5 gap-2.5 flex-shrink-0 bg-slate-50/60 dark:bg-slate-900/30">
          <div className="flex items-center space-x-2">
            <HeartPulse size={15} className="text-rose-500 shrink-0" />
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-400">Patient HR</p>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{telemetry.heartRateBpm} bpm</p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <Activity size={15} className="text-sky-500 shrink-0" />
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-400">SpO2 / BP</p>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {telemetry.spo2Percent}% · {telemetry.bpSystolic}/{telemetry.bpDiastolic}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <Wind size={15} className="text-teal-500 shrink-0" />
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-400">Main O2</p>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {telemetry.oxygenPercent}% ({telemetry.oxygenPsi} PSI)
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <Gauge size={15} className="text-indigo-500 shrink-0" />
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-400">Engine</p>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{telemetry.engineRpm} rpm</p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <Thermometer size={15} className="text-amber-500 shrink-0" />
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-400">Cabin Temp</p>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{telemetry.cabinTempC} °C</p>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Right 5 Cols: Role-Aware Dispatch & Route Console ─── */}
      <div className="lg:col-span-5 card rounded-3xl flex flex-col min-h-0 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/5 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-teal-50 dark:bg-teal-500/10 rounded-xl border border-teal-100 dark:border-teal-500/20">
              <Navigation size={16} className="text-teal-600 dark:text-teal-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {mode === 'admin' ? 'Hospital Dispatch Control' : 'Emergency Ambulance Request'}
              </h2>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                GPS: {telemetry.lat}°N, {telemetry.lng}°E · Hdg {telemetry.headingDeg}°
              </p>
            </div>
          </div>
          <span className="flex items-center space-x-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/20">
            <Radio size={11} className="animate-pulse" />
            <span>{activeRecord?.ed_status || 'Hospital Sync'}</span>
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ─── ADMIN STANDBY STATE ─── */}
          {mode === 'admin' && !adminDispatch && (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 text-center">
              <Ambulance size={28} className="mx-auto text-slate-400 mb-2" />
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">No Emergency Selected</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                Select a request from the Hospital Queue on the left to inspect, grant permission to dispatch, or remove fraud requests.
              </p>
            </div>
          )}

          {/* ─── FRAUD REJECTED BANNER (CUSTOMER OR ADMIN) ─── */}
          {activeRecord?.status === 'rejected_fraud' && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 space-y-2.5">
              <div className="flex items-start space-x-2.5">
                <ShieldAlert size={18} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-extrabold text-red-700 dark:text-red-300 uppercase tracking-wide">
                    Emergency Request Removed (Fraud / Invalid)
                  </h3>
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                    {activeRecord.fraud_reason || 'Flagged and removed by Hospital Admin.'}
                  </p>
                </div>
              </div>
              {mode === 'customer' ? (
                <button
                  onClick={handleCustomerDismiss}
                  className="w-full py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors"
                >
                  Acknowledge & Submit New Request
                </button>
              ) : (
                onAdminDeletePermanent && (
                  <button
                    onClick={() => onAdminDeletePermanent(activeRecord.id)}
                    className="w-full flex items-center justify-center space-x-1.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors"
                  >
                    <Trash2 size={13} />
                    <span>Delete Record Permanently</span>
                  </button>
                )
              )}
            </div>
          )}

          {/* ─── CANCELLED BANNER (CUSTOMER) ─── */}
          {mode === 'customer' && activeRecord?.status === 'cancelled' && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-white/10 space-y-2.5">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Your emergency dispatch request was cancelled.
              </p>
              <button
                onClick={handleCustomerDismiss}
                className="w-full py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors"
              >
                Start New Emergency Request
              </button>
            </div>
          )}

          {/* ─── CUSTOMER REQUEST FORM (WHEN NO ACTIVE DISPATCH) ─── */}
          {mode === 'customer' && !activeRecord && (
            <form onSubmit={handleCustomerSubmit} className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-rose-50 to-amber-50 dark:from-rose-950/30 dark:to-amber-950/20 border border-rose-200/80 dark:border-rose-500/20">
                <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center space-x-1.5">
                  <Siren size={13} />
                  <span>Hospital Permission Required Before Dispatch</span>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  Submit your emergency details below. The Hospital Admin will verify and authorize ambulance dispatch.
                </p>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Destination Hospital
                </label>
                <select
                  value={targetHospital.id}
                  onChange={(e) => {
                    const found = hospitalList.find((h) => h.id === e.target.value);
                    if (found) onSelectHospital(found);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {hospitalList.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.distanceKm.toFixed(1)} km)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Emergency Type
                </label>
                <select
                  value={emergencyType}
                  onChange={(e) => setEmergencyType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {EMERGENCY_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Patient Name
                  </label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="tel"
                    required
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="pickup-location" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Pickup Location
                  </label>
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    disabled={locatingPickup}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-teal-700 hover:bg-teal-50 disabled:cursor-wait disabled:opacity-60 dark:text-teal-300 dark:hover:bg-teal-900/30"
                  >
                    {locatingPickup ? <Loader2 size={12} className="animate-spin" /> : <MapPin size={12} />}
                    <span>{locatingPickup ? 'Getting location...' : 'Use current location'}</span>
                  </button>
                </div>
                <input
                  id="pickup-location"
                  type="text"
                  required
                  value={pickupLabel}
                  onChange={(e) => setPickupLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-100"
                />
                {pickupLocationError && (
                  <p role="status" className="mt-1 text-[10px] text-amber-700 dark:text-amber-400">
                    {pickupLocationError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Symptoms / Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Severe chest pain, conscious, needs cardiac ICU"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-100"
                />
              </div>

              {requestError && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 p-2.5 rounded-xl border border-red-200 dark:border-red-500/20">
                  {requestError}
                </p>
              )}

              <button
                type="submit"
                disabled={submittingRequest}
                className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60"
              >
                <Ambulance size={15} />
                <span>{submittingRequest ? 'Sending Emergency Request...' : 'Request Emergency Ambulance'}</span>
              </button>
            </form>
          )}

          {/* ─── ACTIVE REQUEST / DISPATCH BANNER ─── */}
          {activeRecord && activeRecord.status !== 'rejected_fraud' && activeRecord.status !== 'cancelled' && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-teal-50 to-sky-50 dark:from-teal-950/40 dark:to-sky-950/30 border border-teal-100 dark:border-teal-500/20 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                    {activeRecord.emergency_type}
                  </p>
                  <h3 className="text-sm font-extrabold text-slate-800 dark:text-white mt-0.5">
                    {activeRecord.hospital_name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center space-x-1">
                      <UserIcon size={11} />
                      <span>{activeRecord.patient_name}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <Phone size={11} />
                      <span>{activeRecord.patient_phone}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <MapPin size={11} />
                      <span>{activeRecord.pickup_label}</span>
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] text-slate-400 font-semibold">Progress</p>
                  <p className="text-base font-extrabold text-teal-600 dark:text-teal-400">
                    {Math.round(telemetry.progress * 100)}%
                  </p>
                </div>
              </div>
              {activeRecord.notes && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-white/70 dark:bg-slate-900/50 rounded-lg px-2.5 py-1.5">
                  Note: {activeRecord.notes}
                </p>
              )}
            </div>
          )}

          {/* ─── CUSTOMER PENDING WAIT & CANCEL ─── */}
          {mode === 'customer' && activeRecord?.status === 'pending' && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center space-x-1.5">
                  <Radio size={13} className="animate-pulse" />
                  <span>Waiting for Hospital Admin Approval...</span>
                </span>
                <button
                  onClick={handleCustomerCancel}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-500/40 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-100 transition-colors"
                >
                  Cancel
                </button>
              </div>
              <p className="text-[11px] text-amber-700/80 dark:text-amber-400/90">
                Once the hospital verifies your request and gives permission, the ambulance will depart and live telemetry will stream here.
              </p>
            </div>
          )}

          {/* ─── INTERACTIVE REAL NAGPUR MAP ─── */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-950/60 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center space-x-1.5">
                <Compass size={13} className="text-teal-500" />
                <span>Nagpur Live Route Map</span>
              </span>
              <span className="text-[10px] font-semibold text-slate-400 capitalize">
                Traffic: {telemetry.traffic}
              </span>
            </div>

            <NagpurRouteMap
              hospitals={hospitalList}
              activeHospital={targetHospital}
              routeCoords={routeCoords}
              ambulanceLat={telemetry.lat}
              ambulanceLng={telemetry.lng}
              greenCorridor={telemetry.greenCorridor}
              isDark={isDark}
              onSelectHospital={mode === 'customer' && !activeRecord ? onSelectHospital : () => {}}
            />
          </div>

          {/* ─── CUSTOMER READ-ONLY HOSPITAL STATUS STRIP ─── */}
          {mode === 'customer' &&
            activeRecord &&
            activeRecord.status !== 'pending' &&
            activeRecord.status !== 'rejected_fraud' &&
            activeRecord.status !== 'cancelled' && (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/10 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Lock size={13} className="text-teal-500" />
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Controlled by Hospital Emergency Desk
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                    Unit {activeRecord.unit_call_sign}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div
                    className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border ${
                      activeRecord.siren_active
                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-400 border-slate-200 dark:border-white/5'
                    }`}
                  >
                    <Siren size={14} />
                    <span>Siren: {activeRecord.siren_active ? 'Code 3' : 'Off'}</span>
                  </div>
                  <div
                    className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border ${
                      activeRecord.green_corridor
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-400 border-slate-200 dark:border-white/5'
                    }`}
                  >
                    <Zap size={14} />
                    <span>Green Corridor: {activeRecord.green_corridor ? 'On' : 'Off'}</span>
                  </div>
                </div>

                {activeRecord.status === 'arrived' && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-2">
                    <div className="flex items-center space-x-2">
                      <AlertCircle size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Ambulance arrived at {activeRecord.hospital_name}. Handover synced with Emergency Dept.
                      </p>
                    </div>
                    <button
                      onClick={handleCustomerDismiss}
                      className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                    >
                      Done · New Request
                    </button>
                  </div>
                )}
              </div>
            )}

          {/* ─── HOSPITAL ADMIN CONTROLS ─── */}
          {mode === 'admin' && adminDispatch && adminDispatch.status !== 'rejected_fraud' && (
            <div className="space-y-3">
              {/* Unit Assignment */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/10">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center space-x-1.5">
                  <Building2 size={13} className="text-teal-500" />
                  <span>Assign Unit</span>
                </span>
                <select
                  disabled={controlBusy}
                  value={adminDispatch.unit_id || adminUnitId}
                  onChange={(e) => {
                    const unit = AMBULANCE_UNITS.find((u) => u.id === e.target.value);
                    setAdminUnitId(e.target.value);
                    if (unit) {
                      handleAdminControl({ unit_id: unit.id, unit_call_sign: unit.callSign });
                    }
                  }}
                  className="text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1 text-slate-700 dark:text-slate-200"
                >
                  {AMBULANCE_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.callSign} · {u.type}
                    </option>
                  ))}
                </select>
              </div>

              {/* Permission Grant (if Pending) OR Live Motion Controls */}
              {adminDispatch.status === 'pending' ? (
                <button
                  disabled={controlBusy}
                  onClick={() => {
                    const unit = AMBULANCE_UNITS.find((u) => u.id === adminUnitId) || AMBULANCE_UNITS[0];
                    handleAdminControl({
                      action: 'approve_dispatch',
                      unit_id: unit.id,
                      unit_call_sign: unit.callSign,
                    });
                  }}
                  className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60"
                >
                  <CheckCircle2 size={15} />
                  <span>Give Permission & Dispatch Ambulance (Go)</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    disabled={controlBusy || adminDispatch.status === 'arrived'}
                    onClick={() =>
                      handleAdminControl({ action: adminDispatch.is_running ? 'pause' : 'resume' })
                    }
                    className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors shadow-sm disabled:opacity-50"
                  >
                    {adminDispatch.is_running ? <Pause size={14} /> : <Play size={14} />}
                    <span>{adminDispatch.is_running ? 'Pause Route' : 'Resume Route'}</span>
                  </button>
                  <button
                    disabled={controlBusy}
                    onClick={() => handleAdminControl({ action: 'reset' })}
                    className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                  >
                    <RotateCcw size={14} />
                    <span>Reset</span>
                  </button>
                  <button
                    disabled={controlBusy || adminDispatch.status === 'arrived'}
                    onClick={() => handleAdminControl({ action: 'mark_arrived' })}
                    className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    <span>Arrived</span>
                  </button>
                </div>
              )}

              {/* Siren & Green Corridor */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={controlBusy}
                  onClick={() => handleAdminControl({ siren_active: !adminDispatch.siren_active })}
                  className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                    adminDispatch.siren_active
                      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/5'
                  }`}
                >
                  <Siren size={14} />
                  <span>Siren: {adminDispatch.siren_active ? 'Code 3' : 'Off'}</span>
                </button>
                <button
                  disabled={controlBusy}
                  onClick={() => handleAdminControl({ green_corridor: !adminDispatch.green_corridor })}
                  className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                    adminDispatch.green_corridor
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/5'
                  }`}
                >
                  <Zap size={14} />
                  <span>Green Corridor</span>
                </button>
              </div>

              {/* Traffic Simulator */}
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-white/5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 pl-1">Traffic Load</span>
                <div className="flex items-center space-x-1">
                  {(['clear', 'moderate', 'heavy'] as TrafficLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      disabled={controlBusy}
                      onClick={() => handleAdminControl({ traffic: lvl })}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold capitalize transition-colors ${
                        adminDispatch.traffic === lvl
                          ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Remove Fraud Request Action */}
              <div className="pt-1 border-t border-slate-100 dark:border-white/5">
                {!showFraudPrompt ? (
                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => setShowFraudPrompt(true)}
                    className="w-full flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/30 text-xs font-bold transition-colors"
                  >
                    <ShieldAlert size={14} />
                    <span>Flag & Remove Fraud Request</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 space-y-2">
                    <p className="text-[11px] font-bold text-red-700 dark:text-red-300">
                      Confirm Fraud Removal Reason
                    </p>
                    <input
                      type="text"
                      value={fraudReason}
                      onChange={(e) => setFraudReason(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-500/30 text-xs text-slate-700 dark:text-slate-200"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={controlBusy}
                        onClick={handleAdminFraud}
                        className="flex-1 flex items-center justify-center space-x-1 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                      >
                        <XCircle size={13} />
                        <span>Remove Fraud Request</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowFraudPrompt(false)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold border border-slate-200 dark:border-white/10"
                      >
                        Back
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
