export type TrafficLevel = 'clear' | 'moderate' | 'heavy';
export type CameraPreset = 'orbit' | 'chase' | 'top' | 'cabin';
export type HotspotId = 'lightbar' | 'engine' | 'gps' | 'cabin' | 'wheels';

export interface DispatchHospital {
  id: string;
  name: string;
  city: string;
  area?: string;
  lat?: number;
  lng?: number;
  distanceKm: number;
  nabh?: boolean;
  priceTier?: string;
  specialty?: string;
  etaBaseMinutes?: number;
}

export interface AmbulanceUnit {
  id: string;
  callSign: string;
  type: string;
  plate: string;
}

export interface HotspotInfo {
  id: HotspotId;
  label: string;
  subsystem: string;
  position: [number, number, number];
  status: 'nominal' | 'active' | 'warning';
  metrics: { label: string; value: string }[];
  description: string;
}

export interface TelemetrySnapshot {
  progress: number; // 0 to 1
  speedKmh: number;
  distanceRemainingKm: number;
  etaMinutes: number;
  sirenActive: boolean;
  greenCorridor: boolean;
  traffic: TrafficLevel;
  engineRpm: number;
  coolantTempC: number;
  fuelPercent: number;
  batteryVoltage: number;
  oxygenPercent: number;
  oxygenPsi: number;
  cabinTempC: number;
  heartRateBpm: number;
  spo2Percent: number;
  bpSystolic: number;
  bpDiastolic: number;
  tirePressurePsi: number;
  signalStrengthDbm: number;
  edPreAlertSent: boolean;
  lat: number;
  lng: number;
  headingDeg: number;
  phase: 'dispatched' | 'en_route' | 'approaching' | 'arrived';
}

export const NAGPUR_PICKUP = {
  label: 'Sitabuldi / Zero Mile Pickup',
  lat: 21.1498,
  lng: 79.0806,
};

export const AMBULANCE_UNITS: AmbulanceUnit[] = [
  { id: 'amb-108', callSign: 'AMB-108', type: 'ALS Cardiac ICU', plate: 'MH-31-EM-1080' },
  { id: 'amb-102', callSign: 'AMB-102', type: 'Trauma Response', plate: 'MH-31-EM-1024' },
  { id: 'amb-204', callSign: 'AMB-204', type: 'Critical Care', plate: 'MH-31-EM-2049' },
];

export const DEFAULT_HOSPITALS: DispatchHospital[] = [
  {
    id: 'hosp-care-nagpur',
    name: 'CARE Hospitals (Ganga CARE)',
    city: 'Nagpur',
    area: 'Panchsheel Square, Wardha Rd, Ramdaspeth',
    lat: 21.1386,
    lng: 79.0787,
    distanceKm: 1.8,
    nabh: true,
    priceTier: 'mid',
    specialty: 'Interventional Cardiology & ICU',
  },
  {
    id: 'hosp-kingsway-nagpur',
    name: 'KIMS-Kingsway Hospitals',
    city: 'Nagpur',
    area: 'Kingsway Rd, Mohan Nagar',
    lat: 21.1547,
    lng: 79.0847,
    distanceKm: 1.4,
    nabh: true,
    priceTier: 'premium',
    specialty: 'Cardiac Cath Lab & Neuro Emergency',
  },
  {
    id: 'hosp-wockhardt-nagpur',
    name: 'Wockhardt Super Speciality Hospital',
    city: 'Nagpur',
    area: 'South Ambazari Rd, Shankar Nagar',
    lat: 21.1290,
    lng: 79.0665,
    distanceKm: 3.1,
    nabh: true,
    priceTier: 'premium',
    specialty: 'Cardiac, Stroke & Trauma Care',
  },
  {
    id: 'hosp-ochri-nagpur',
    name: 'Orange City Hospital & Research Institute',
    city: 'Nagpur',
    area: 'Veer Sawarkar Square, Vivekanand Nagar',
    lat: 21.1132,
    lng: 79.0655,
    distanceKm: 4.9,
    nabh: true,
    priceTier: 'mid',
    specialty: '24/7 Trauma & Multi-Specialty ICU',
  },
  {
    id: 'hosp-aiims-nagpur',
    name: 'AIIMS Nagpur',
    city: 'Nagpur',
    area: 'MIHAN, Wardha Rd',
    lat: 21.0359,
    lng: 79.0267,
    distanceKm: 14.5,
    nabh: true,
    priceTier: 'budget',
    specialty: 'Tertiary Emergency & Trauma Center',
  },
];

export function resolveHospitalCoords(hospital: DispatchHospital): { lat: number; lng: number } {
  if (typeof hospital.lat === 'number' && typeof hospital.lng === 'number') {
    return { lat: hospital.lat, lng: hospital.lng };
  }
  const lower = hospital.name.toLowerCase();
  const match = DEFAULT_HOSPITALS.find(
    (h) =>
      lower.includes('aiims') && h.id.includes('aiims') ||
      lower.includes('kingsway') && h.id.includes('kingsway') ||
      lower.includes('care') && h.id.includes('care') ||
      lower.includes('wockhardt') && h.id.includes('wockhardt') ||
      (lower.includes('orange city') || lower.includes('ochri')) && h.id.includes('ochri')
  );
  if (match && match.lat && match.lng) {
    return { lat: match.lat, lng: match.lng };
  }
  return { lat: 21.1386, lng: 79.0787 };
}

export function getFallbackRouteCoords(hospital: DispatchHospital): [number, number][] {
  const dest = resolveHospitalCoords(hospital);
  const start: [number, number] = [NAGPUR_PICKUP.lat, NAGPUR_PICKUP.lng];
  const mid1: [number, number] = [
    Number((start[0] + (dest.lat - start[0]) * 0.35 + 0.002).toFixed(5)),
    Number((start[1] + (dest.lng - start[1]) * 0.3 - 0.0015).toFixed(5)),
  ];
  const mid2: [number, number] = [
    Number((start[0] + (dest.lat - start[0]) * 0.7 - 0.001).toFixed(5)),
    Number((start[1] + (dest.lng - start[1]) * 0.72 + 0.0012).toFixed(5)),
  ];
  return [start, mid1, mid2, [dest.lat, dest.lng]];
}

export function interpolateLatLngRoute(
  coords: [number, number][],
  progress: number
): { lat: number; lng: number; headingDeg: number } {
  if (coords.length === 0) {
    return { lat: NAGPUR_PICKUP.lat, lng: NAGPUR_PICKUP.lng, headingDeg: 0 };
  }
  if (coords.length === 1) {
    return { lat: coords[0][0], lng: coords[0][1], headingDeg: 0 };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const totalSegments = coords.length - 1;
  const scaled = clamped * totalSegments;
  const idx = Math.min(Math.floor(scaled), totalSegments - 1);
  const t = scaled - idx;

  const p0 = coords[idx];
  const p1 = coords[idx + 1];

  const lat = p0[0] + (p1[0] - p0[0]) * t;
  const lng = p0[1] + (p1[1] - p0[1]) * t;

  const dLat = p1[0] - p0[0];
  const dLng = p1[1] - p0[1];
  const angleRad = Math.atan2(dLng, dLat);
  const headingDeg = ((angleRad * 180) / Math.PI + 360) % 360;

  return {
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    headingDeg: Math.round(headingDeg),
  };
}

export function createInitialTelemetry(hospital: DispatchHospital): TelemetrySnapshot {
  const coords = getFallbackRouteCoords(hospital);
  const pt = interpolateLatLngRoute(coords, 0.08);
  return {
    progress: 0.08,
    speedKmh: 58,
    distanceRemainingKm: Number((hospital.distanceKm * 0.92).toFixed(2)),
    etaMinutes: Math.max(2, Math.round((hospital.distanceKm * 0.92) / 0.85)),
    sirenActive: true,
    greenCorridor: true,
    traffic: 'moderate',
    engineRpm: 2350,
    coolantTempC: 88,
    fuelPercent: 86,
    batteryVoltage: 14.1,
    oxygenPercent: 94,
    oxygenPsi: 1960,
    cabinTempC: 21.4,
    heartRateBpm: 88,
    spo2Percent: 97,
    bpSystolic: 128,
    bpDiastolic: 82,
    tirePressurePsi: 44,
    signalStrengthDbm: -62,
    edPreAlertSent: true,
    lat: pt.lat,
    lng: pt.lng,
    headingDeg: pt.headingDeg,
    phase: 'en_route',
  };
}

export function stepTelemetry(
  prev: TelemetrySnapshot,
  hospital: DispatchHospital,
  isRunning: boolean,
  dtSeconds: number,
  routeCoords?: [number, number][]
): TelemetrySnapshot {
  if (!isRunning || prev.progress >= 1) {
    return {
      ...prev,
      speedKmh: prev.progress >= 1 ? 0 : prev.speedKmh,
      engineRpm: prev.progress >= 1 ? 780 : prev.engineRpm,
      phase: prev.progress >= 1 ? 'arrived' : prev.phase,
    };
  }

  const trafficFactor =
    prev.traffic === 'clear' ? 1.15 : prev.traffic === 'moderate' ? 0.85 : 0.58;
  const priorityBoost = prev.greenCorridor ? 1.25 : prev.sirenActive ? 1.12 : 1.0;

  const targetSpeed = Math.min(
    98,
    Math.max(22, 62 * trafficFactor * priorityBoost + Math.sin(Date.now() / 1400) * 4)
  );
  const speedKmh = Math.round(prev.speedKmh + (targetSpeed - prev.speedKmh) * Math.min(1, dtSeconds * 2.5));

  // Simulation speed scaled so short & long Nagpur routes complete smoothly in ~35-55s
  const simMultiplier = hospital.distanceKm > 8 ? 14 : 6;
  const distanceCoveredKm = (speedKmh / 3600) * dtSeconds * simMultiplier;
  const totalKm = Math.max(1.2, hospital.distanceKm);
  const nextProgress = Math.min(1, prev.progress + distanceCoveredKm / totalKm);
  const distanceRemainingKm = Math.max(0, Number(((1 - nextProgress) * totalKm).toFixed(2)));
  const etaMinutes =
    nextProgress >= 1 ? 0 : Math.max(1, Math.ceil((distanceRemainingKm / Math.max(18, speedKmh)) * 60));

  const coords = routeCoords && routeCoords.length > 1 ? routeCoords : getFallbackRouteCoords(hospital);
  const pt = interpolateLatLngRoute(coords, nextProgress);

  const phase: TelemetrySnapshot['phase'] =
    nextProgress >= 1
      ? 'arrived'
      : nextProgress > 0.82
      ? 'approaching'
      : nextProgress < 0.05
      ? 'dispatched'
      : 'en_route';

  const t = Date.now() / 1000;
  const heartRateBpm = Math.round(86 + Math.sin(t * 1.1) * 4);
  const spo2Percent = Math.min(100, Math.max(94, Math.round(97 + Math.sin(t * 0.4) * 1)));
  const engineRpm = nextProgress >= 1 ? 780 : Math.round(1100 + speedKmh * 28 + Math.sin(t * 3) * 60);

  return {
    ...prev,
    progress: nextProgress,
    speedKmh: nextProgress >= 1 ? 0 : speedKmh,
    distanceRemainingKm,
    etaMinutes,
    engineRpm,
    coolantTempC: Number((87 + Math.sin(t * 0.2) * 1.5).toFixed(1)),
    fuelPercent: Math.max(15, Number((prev.fuelPercent - dtSeconds * 0.03).toFixed(1))),
    oxygenPercent: Math.max(20, Number((prev.oxygenPercent - dtSeconds * 0.04).toFixed(1))),
    oxygenPsi: Math.max(500, Math.round(prev.oxygenPsi - dtSeconds * 0.8)),
    cabinTempC: Number((21.2 + Math.sin(t * 0.3) * 0.3).toFixed(1)),
    heartRateBpm,
    spo2Percent,
    lat: pt.lat,
    lng: pt.lng,
    headingDeg: pt.headingDeg,
    phase,
  };
}

export function getHotspots(telemetry: TelemetrySnapshot, hospital: DispatchHospital): HotspotInfo[] {
  return [
    {
      id: 'lightbar',
      label: 'Emergency Lightbar & Siren',
      subsystem: 'Priority Visual & Acoustic',
      position: [0.35, 2.38, 0],
      status: telemetry.sirenActive ? 'active' : 'nominal',
      metrics: [
        { label: 'Mode', value: telemetry.sirenActive ? 'Code 3 Emergency' : 'Standby' },
        { label: 'Green Corridor', value: telemetry.greenCorridor ? 'Synced' : 'Off' },
        { label: 'Strobe Power', value: telemetry.sirenActive ? '180 W' : '0 W' },
      ],
      description: 'Roof LED emergency array & Nagpur Smart Traffic signal preemption.',
    },
    {
      id: 'engine',
      label: 'Powertrain & Diagnostics',
      subsystem: '3.0L Turbo Diesel / Hybrid',
      position: [2.05, 1.05, 0],
      status: telemetry.coolantTempC > 98 ? 'warning' : 'nominal',
      metrics: [
        { label: 'Engine RPM', value: `${telemetry.engineRpm} rpm` },
        { label: 'Coolant Temp', value: `${telemetry.coolantTempC} °C` },
        { label: 'Fuel / Alt', value: `${telemetry.fuelPercent}% · ${telemetry.batteryVoltage}V` },
      ],
      description: 'Real-time powertrain health, alternator load, and thermal monitoring.',
    },
    {
      id: 'gps',
      label: 'GPS & Hospital Telemetry Link',
      subsystem: '5G V2X + ED Pre-Alert',
      position: [-0.85, 2.35, 0],
      status: 'active',
      metrics: [
        { label: 'Destination', value: hospital.name.split(' ')[0] },
        { label: 'ETA / Dist', value: `${telemetry.etaMinutes} min · ${telemetry.distanceRemainingKm} km` },
        { label: '5G Signal', value: `${telemetry.signalStrengthDbm} dBm` },
      ],
      description: 'Streams live Nagpur GPS coordinates, ETA, and vitals to the receiving Emergency Dept.',
    },
    {
      id: 'cabin',
      label: 'Patient Bay & Oxygen Supply',
      subsystem: 'ALS ICU Cabin',
      position: [-1.15, 1.55, 0.92],
      status: telemetry.oxygenPercent < 35 ? 'warning' : 'nominal',
      metrics: [
        { label: 'Patient HR / SpO2', value: `${telemetry.heartRateBpm} bpm · ${telemetry.spo2Percent}%` },
        { label: 'Main O2 Tank', value: `${telemetry.oxygenPercent}% (${telemetry.oxygenPsi} PSI)` },
        { label: 'Cabin Climate', value: `${telemetry.cabinTempC} °C` },
      ],
      description: 'Pressurized medical O2 manifold, multiparameter monitor, and climate-controlled bay.',
    },
    {
      id: 'wheels',
      label: 'Chassis & Air Suspension',
      subsystem: 'Active Ride Stabilization',
      position: [-1.35, 0.42, 0.98],
      status: 'nominal',
      metrics: [
        { label: 'Vehicle Speed', value: `${telemetry.speedKmh} km/h` },
        { label: 'Tire Pressure', value: `${telemetry.tirePressurePsi} PSI` },
        { label: 'Damping', value: 'Patient-Smooth' },
      ],
      description: 'Pneumatic suspension dampens road vibration for critical-care transport.',
    },
  ];
}
