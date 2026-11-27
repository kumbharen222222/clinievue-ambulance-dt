import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Ambulance,
  Building2,
  Compass,
  Gauge,
  HeartPulse,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Siren,
  Thermometer,
  Wind,
  Zap,
} from 'lucide-react';
import Ambulance3DScene from './Ambulance3DScene';
import NagpurRouteMap from './NagpurRouteMap';
import {
  AMBULANCE_UNITS,
  DEFAULT_HOSPITALS,
  NAGPUR_PICKUP,
  createInitialTelemetry,
  getFallbackRouteCoords,
  getHotspots,
  resolveHospitalCoords,
  stepTelemetry,
  type CameraPreset,
  type DispatchHospital,
  type HotspotId,
  type TrafficLevel,
} from '../lib/ambulanceTwin';

interface AmbulanceTwinViewProps {
  recommendedHospitals: DispatchHospital[];
  activeHospital: DispatchHospital | null;
  onSelectHospital: (hospital: DispatchHospital) => void;
  isDark: boolean;
}

export default function AmbulanceTwinView({
  recommendedHospitals,
  activeHospital,
  onSelectHospital,
  isDark,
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

  const targetHospital = activeHospital || hospitalList[0];

  const [selectedUnitId, setSelectedUnitId] = useState(AMBULANCE_UNITS[0].id);
  const [isRunning, setIsRunning] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('orbit');
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>('cabin');
  const [telemetry, setTelemetry] = useState(() => createInitialTelemetry(targetHospital));
  const [routeCoords, setRouteCoords] = useState<[number, number][]>(() =>
    getFallbackRouteCoords(targetHospital)
  );

  // Fetch real Nagpur road route via OSRM when target hospital changes
  useEffect(() => {
    setTelemetry(createInitialTelemetry(targetHospital));
    setIsRunning(true);
    const fallback = getFallbackRouteCoords(targetHospital);
    setRouteCoords(fallback);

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
          setRouteCoords(coords.map(([lng, lat]: [number, number]) => [lat, lng]));
        }
      })
      .catch(() => {
        // Keep fallback Nagpur arterial coordinates if offline/rate-limited
      });

    return () => controller.abort();
  }, [targetHospital.id]);

  // Simulation tick (10 Hz for smooth 3D + real Nagpur GPS map motion)
  useEffect(() => {
    const interval = setInterval(() => {
      setTelemetry((prev) => stepTelemetry(prev, targetHospital, isRunning, 0.1, routeCoords));
    }, 100);
    return () => clearInterval(interval);
  }, [targetHospital, isRunning, routeCoords]);

  const hotspots = useMemo(() => getHotspots(telemetry, targetHospital), [telemetry, targetHospital]);
  const activeHotspotInfo = hotspots.find((h) => h.id === selectedHotspot) || hotspots[0];

  const phaseBadge = {
    dispatched: { label: 'Dispatched', cls: 'bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-500/30' },
    en_route: { label: 'En Route', cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30' },
    approaching: { label: 'Approaching ED', cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30' },
    arrived: { label: 'Arrived at ED', cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30' },
  }[telemetry.phase];

  const handleReset = () => {
    setTelemetry(createInitialTelemetry(targetHospital));
    setIsRunning(true);
  };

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
              <div className="flex items-center space-x-2">
                <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">3D Ambulance Digital Twin</h2>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${phaseBadge.cls}`}>
                  {phaseBadge.label}
                </span>
              </div>
              <div className="flex items-center space-x-2 mt-0.5">
                <select
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="text-[11px] font-semibold bg-transparent text-slate-500 dark:text-slate-400 focus:outline-none cursor-pointer"
                >
                  {AMBULANCE_UNITS.map((u) => (
                    <option key={u.id} value={u.id} className="bg-white dark:bg-slate-900">
                      {u.callSign} · {u.type} ({u.plate})
                    </option>
                  ))}
                </select>
              </div>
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
        <div className="relative flex-1 min-h-[300px] p-3">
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
                {telemetry.etaMinutes === 0 ? 'Arrived' : `${telemetry.etaMinutes} min`}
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

      {/* ─── Right 5 Cols: Live Route & Hospital Dispatch Console ─── */}
      <div className="lg:col-span-5 card rounded-3xl flex flex-col min-h-0 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/5 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-teal-50 dark:bg-teal-500/10 rounded-xl border border-teal-100 dark:border-teal-500/20">
              <Navigation size={16} className="text-teal-600 dark:text-teal-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">Live Route & Dispatch</h2>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                GPS: {telemetry.lat}°N, {telemetry.lng}°E · Hdg {telemetry.headingDeg}°
              </p>
            </div>
          </div>
          <span className="flex items-center space-x-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/20">
            <Radio size={11} className="animate-pulse" />
            <span>ED Pre-Alerted</span>
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Active Destination Banner */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-teal-50 to-sky-50 dark:from-teal-950/40 dark:to-sky-950/30 border border-teal-100 dark:border-teal-500/20">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                  Receiving Hospital
                </p>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white mt-0.5">
                  {targetHospital.name}
                </h3>
                <div className="flex items-center space-x-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="flex items-center space-x-1">
                    <MapPin size={11} />
                    <span>{targetHospital.city}</span>
                  </span>
                  <span>·</span>
                  <span>{targetHospital.distanceKm.toFixed(1)} km total</span>
                  {targetHospital.nabh && (
                    <span className="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[9px] font-bold">
                      <ShieldCheck size={9} />
                      <span>NABH</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] text-slate-400 font-semibold">Progress</p>
                <p className="text-base font-extrabold text-teal-600 dark:text-teal-400">
                  {Math.round(telemetry.progress * 100)}%
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Real Nagpur Map (Leaflet + OpenStreetMap + OSRM) */}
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
              onSelectHospital={onSelectHospital}
            />
          </div>

          {/* Dispatch Simulation Controls */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsRunning((r) => !r)}
                className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors shadow-sm"
              >
                {isRunning ? <Pause size={14} /> : <Play size={14} />}
                <span>{isRunning ? 'Pause Route' : 'Resume Route'}</span>
              </button>
              <button
                onClick={handleReset}
                className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                title="Restart Route Simulation"
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setTelemetry((t) => ({ ...t, sirenActive: !t.sirenActive }))}
                className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                  telemetry.sirenActive
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/5'
                }`}
              >
                <Siren size={14} />
                <span>Siren: {telemetry.sirenActive ? 'Code 3' : 'Off'}</span>
              </button>
              <button
                onClick={() => setTelemetry((t) => ({ ...t, greenCorridor: !t.greenCorridor }))}
                className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                  telemetry.greenCorridor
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
                    onClick={() => setTelemetry((t) => ({ ...t, traffic: lvl }))}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold capitalize transition-colors ${
                      telemetry.traffic === lvl
                        ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Hospital Selector (Synced with Clinivue AI Recommendations) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5">
                <Building2 size={13} className="text-indigo-500" />
                <span>Select Receiving Hospital</span>
              </h4>
              {recommendedHospitals.length > 0 && (
                <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                  {recommendedHospitals.length} from AI Chat
                </span>
              )}
            </div>
            <div className="space-y-2">
              {hospitalList.map((hosp) => {
                const isSelected = hosp.id === targetHospital.id;
                const isFromAi = recommendedHospitals.some((r) => r.id === hosp.id);
                return (
                  <button
                    key={hosp.id}
                    onClick={() => onSelectHospital(hosp)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-teal-50/70 dark:bg-teal-500/10 border-teal-300 dark:border-teal-500/40'
                        : 'bg-white dark:bg-slate-900/40 border-slate-100 dark:border-white/5 hover:border-slate-200 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate pr-2">
                        {hosp.name}
                      </span>
                      <span className="text-[11px] font-bold text-teal-600 dark:text-teal-400 shrink-0">
                        {hosp.distanceKm.toFixed(1)} km
                      </span>
                    </div>
                    <div className="flex items-center space-x-2 mt-1">
                      <span className="text-[10px] text-slate-400">{hosp.city}</span>
                      {isFromAi && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[9px] font-bold">
                          AI Recommended
                        </span>
                      )}
                      {hosp.specialty && (
                        <span className="text-[10px] text-slate-400 truncate">· {hosp.specialty}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {telemetry.phase === 'arrived' && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 flex items-center space-x-2">
              <AlertCircle size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Ambulance arrived at {targetHospital.name}. Patient vitals & handover summary synced with Emergency Dept.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
