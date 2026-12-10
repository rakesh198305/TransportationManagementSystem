'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';

interface LivePing {
  driverId: string;
  loadId?: string | null;
  latitude: number;
  longitude: number;
  speed?: number;
  batteryPct?: number;
  recordedAt: string;
}

interface DriverInfo {
  id: string;
  employeeCode: string;
  user?: { fullName?: string };
}

interface LiveFleetMapProps {
  livePings: Record<string, LivePing>;
  drivers: DriverInfo[];
}

export default function LiveFleetMap({ livePings, drivers }: LiveFleetMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const trailsRef = useRef<Record<string, L.Polyline>>({});
  const hasAutoFittedRef = useRef(false);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  const driverLookup = new Map(drivers.map((d) => [d.id, d]));

  // 1. Initialize Leaflet Map once on mount
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [28.6692, 77.4538], // Default center (Ghaziabad / NCR)
      zoom: 11,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = {};
      trailsRef.current = {};
      hasAutoFittedRef.current = false;
    };
  }, []);

  // 2. Update markers & breadcrumb trails whenever new Socket.io pings arrive
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const pings = Object.values(livePings);
    if (pings.length === 0) return;

    const bounds = L.latLngBounds([]);

    pings.forEach((ping) => {
      const lat = Number(ping.latitude);
      const lng = Number(ping.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;

      const latLng = L.latLng(lat, lng);
      bounds.extend(latLng);

      const drv = driverLookup.get(ping.driverId);
      const label = drv
        ? `${drv.employeeCode} (${drv.user?.fullName || 'Driver'})`
        : `Driver ${ping.driverId.slice(0, 6)}`;

      const truckIcon = L.divIcon({
        className: 'custom-truck-marker',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
            <div style="background:#f59e0b;color:#090d16;font-weight:700;font-size:11px;padding:2px 6px;border-radius:999px;border:2px solid #090d16;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.5);">
              🚛 ${drv?.employeeCode || ping.driverId.slice(0, 5)} • ${ping.speed ?? 0} mph
            </div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const popupHtml = `
        <div style="color:#0f172a;font-size:12px;line-height:1.4;">
          <strong>${label}</strong><br/>
          Speed: ${ping.speed ?? 0} mph | Battery: ${ping.batteryPct ?? 'N/A'}%<br/>
          Coords: ${lat.toFixed(5)}, ${lng.toFixed(5)}<br/>
          Updated: ${new Date(ping.recordedAt).toLocaleTimeString()}
        </div>
      `;

      // Move existing marker or create a new one
      if (markersRef.current[ping.driverId]) {
        markersRef.current[ping.driverId].setLatLng(latLng);
        markersRef.current[ping.driverId].setIcon(truckIcon);
        markersRef.current[ping.driverId].setPopupContent(popupHtml);
      } else {
        const marker = L.marker(latLng, { icon: truckIcon })
          .addTo(map)
          .bindPopup(popupHtml);
        markersRef.current[ping.driverId] = marker;
      }

      // Append point to driver's route trail
      if (trailsRef.current[ping.driverId]) {
        trailsRef.current[ping.driverId].addLatLng(latLng);
      } else {
        trailsRef.current[ping.driverId] = L.polyline([latLng], {
          color: '#38bdf8',
          weight: 3,
          opacity: 0.75,
        }).addTo(map);
      }
    });

    if (!hasAutoFittedRef.current && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      hasAutoFittedRef.current = true;
    }
  }, [livePings, drivers]);

  function focusDriver(ping: LivePing) {
    setSelectedDriverId(ping.driverId);
    const map = mapRef.current;
    const marker = markersRef.current[ping.driverId];
    if (map && marker) {
      map.flyTo([Number(ping.latitude), Number(ping.longitude)], 15, { duration: 0.8 });
      marker.openPopup();
    }
  }

  const activePings = Object.values(livePings);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Interactive OpenStreetMap Canvas */}
      <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden relative">
        <div ref={mapContainerRef} className="w-full h-[500px] z-0" />
        {activePings.length === 0 && (
          <div className="absolute bottom-4 left-4 right-4 bg-slate-950/90 border border-slate-700 rounded-lg p-3 text-xs text-slate-300 z-[1000]">
            Map ready. Waiting for live Socket.io telemetry pings from the Flutter Driver App...
          </div>
        )}
      </div>

      {/* Live Telemetry Sidebar Cards */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 max-h-[500px] overflow-y-auto">
        <h3 className="text-sm font-semibold text-amber-400">
          Active Units ({activePings.length})
        </h3>
        {activePings.length === 0 ? (
          <p className="text-xs text-slate-500">
            No active GPS streams yet. Tap <strong>Test Ping</strong> or <strong>Start 10s GPS</strong> in the Driver App to see trucks move live on the map.
          </p>
        ) : (
          activePings.map((ping) => {
            const drv = driverLookup.get(ping.driverId);
            const isSelected = selectedDriverId === ping.driverId;
            return (
              <button
                key={ping.driverId}
                onClick={() => focusDriver(ping)}
                className={`w-full text-left p-3 rounded-lg border transition ${
                  isSelected
                    ? 'bg-slate-800 border-amber-500'
                    : 'bg-slate-800/60 border-slate-700 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400">
                    {drv ? `${drv.employeeCode} • ${drv.user?.fullName}` : `Driver ${ping.driverId.slice(0, 8)}`}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                    {ping.speed ?? 0} mph
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  {Number(ping.latitude).toFixed(5)}, {Number(ping.longitude).toFixed(5)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Battery: {ping.batteryPct ?? 'N/A'}% • {new Date(ping.recordedAt).toLocaleTimeString()}
                </p>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
