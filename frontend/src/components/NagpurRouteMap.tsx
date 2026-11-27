import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  NAGPUR_PICKUP,
  resolveHospitalCoords,
  type DispatchHospital,
} from '../lib/ambulanceTwin';

interface NagpurRouteMapProps {
  hospitals: DispatchHospital[];
  activeHospital: DispatchHospital;
  routeCoords: [number, number][];
  ambulanceLat: number;
  ambulanceLng: number;
  greenCorridor: boolean;
  isDark: boolean;
  onSelectHospital: (hospital: DispatchHospital) => void;
}

export default function NagpurRouteMap({
  hospitals,
  activeHospital,
  routeCoords,
  ambulanceLat,
  ambulanceLng,
  greenCorridor,
  isDark,
  onSelectHospital,
}: NagpurRouteMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const ambulanceMarkerRef = useRef<L.CircleMarker | null>(null);
  const ambulancePulseRef = useRef<L.CircleMarker | null>(null);
  const hospitalLayerRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet map centered on Nagpur
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [21.125, 79.075],
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    });

    const pickupMarker = L.circleMarker([NAGPUR_PICKUP.lat, NAGPUR_PICKUP.lng], {
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: '#0d9488',
      fillOpacity: 1,
    }).addTo(map);
    pickupMarker.bindTooltip(NAGPUR_PICKUP.label, { direction: 'top' });

    const hospitalGroup = L.layerGroup().addTo(map);
    hospitalLayerRef.current = hospitalGroup;

    const routeLine = L.polyline([], {
      color: '#14b8a6',
      weight: 4,
      opacity: 0.85,
    }).addTo(map);
    routeLayerRef.current = routeLine;

    const pulse = L.circleMarker([NAGPUR_PICKUP.lat, NAGPUR_PICKUP.lng], {
      radius: 11,
      color: '#ef4444',
      weight: 1.5,
      fillColor: '#ef4444',
      fillOpacity: 0.22,
    }).addTo(map);
    ambulancePulseRef.current = pulse;

    const amb = L.circleMarker([NAGPUR_PICKUP.lat, NAGPUR_PICKUP.lng], {
      radius: 6,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#ef4444',
      fillOpacity: 1,
    }).addTo(map);
    amb.bindTooltip('Ambulance Twin (Live)', { direction: 'top' });
    ambulanceMarkerRef.current = amb;

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routeLayerRef.current = null;
      ambulanceMarkerRef.current = null;
      ambulancePulseRef.current = null;
      hospitalLayerRef.current = null;
    };
  }, []);

  // Switch OpenStreetMap tiles & dark-mode tile filter
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!tileLayerRef.current || !map.hasLayer(tileLayerRef.current)) {
      tileLayerRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      }).addTo(map);
    }

    requestAnimationFrame(() => map.invalidateSize());

    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter = isDark
        ? 'invert(100%) hue-rotate(180deg) brightness(92%) contrast(90%)'
        : 'none';
    }
  }, [isDark]);

  // Update hospital markers
  useEffect(() => {
    const group = hospitalLayerRef.current;
    if (!group) return;
    group.clearLayers();

    hospitals.forEach((hosp) => {
      const coords = resolveHospitalCoords(hosp);
      const isSelected = hosp.id === activeHospital.id;

      const marker = L.circleMarker([coords.lat, coords.lng], {
        radius: isSelected ? 8 : 5.5,
        color: '#ffffff',
        weight: 2,
        fillColor: isSelected ? '#e11d48' : '#6366f1',
        fillOpacity: 0.95,
      });

      marker.bindTooltip(
        `<div style="font-weight:700;font-size:11px;">${hosp.name}</div><div style="font-size:10px;opacity:0.8;">${hosp.area || hosp.city}</div>`,
        { direction: 'top' }
      );
      marker.on('click', () => onSelectHospital(hosp));
      marker.addTo(group);
    });
  }, [hospitals, activeHospital.id, onSelectHospital]);

  // Update route polyline and fit map bounds when route changes
  useEffect(() => {
    const map = mapRef.current;
    const line = routeLayerRef.current;
    if (!map || !line || routeCoords.length < 2) return;

    line.setLatLngs(routeCoords);
    line.setStyle({ color: greenCorridor ? '#14b8a6' : '#3b82f6' });
    map.fitBounds(L.latLngBounds(routeCoords), { padding: [28, 28], maxZoom: 14 });
  }, [routeCoords, greenCorridor]);

  // Update live ambulance GPS marker position
  useEffect(() => {
    ambulanceMarkerRef.current?.setLatLng([ambulanceLat, ambulanceLng]);
    ambulancePulseRef.current?.setLatLng([ambulanceLat, ambulanceLng]);
  }, [ambulanceLat, ambulanceLng]);

  return (
    <div
      ref={mapContainerRef}
      className="w-full h-52 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 z-0"
    />
  );
}
