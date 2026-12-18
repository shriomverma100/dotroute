import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Depot, RoutePlan, StopInput } from "../types";
import { buildGoogleMapsRouteUrl, fetchOsrmRoadLine, geocodeAddress, type GeoResult } from "../utils/geo";
import { IconArrowRight, IconLoader, IconPlus, IconReset } from "./Icons";

export type MapPickMode = "none" | "start" | "end" | "stop";
export type BasemapId = "dark" | "light" | "osm" | "satellite";

const BASEMAPS: Record<BasemapId, { label: string; url: string; attr: string }> = {
  dark: {
    label: "Obsidian",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attr: "&copy; OpenStreetMap &copy; CARTO",
  },
  light: {
    label: "Voyager",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    attr: "&copy; OpenStreetMap &copy; CARTO",
  },
  osm: {
    label: "Street OSM",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attr: "&copy; OpenStreetMap contributors",
  },
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attr: "&copy; Esri World Imagery",
  },
};

interface RealGeoMapProps {
  startDepot: Depot;
  endDepot: Depot | null;
  stops: StopInput[];
  routes: RoutePlan[];
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string | null) => void;
  onUpdateStart: (lat: number, lng: number, label?: string) => void;
  onUpdateEnd: (lat: number, lng: number, label?: string) => void;
  onAddStop: (lat: number, lng: number, label?: string) => void;
  onDragStop: (stopId: string, lat: number, lng: number) => void;
  onNotify?: (msg: string) => void;
}

export const RealGeoMap: React.FC<RealGeoMapProps> = ({
  startDepot,
  endDepot,
  stops,
  routes,
  selectedRouteId,
  onSelectRoute,
  onUpdateStart,
  onUpdateEnd,
  onAddStop,
  onDragStop,
  onNotify,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = useState<BasemapId>("light");
  const [pickMode, setPickMode] = useState<MapPickMode>("none");
  const [snapRoads, setSnapRoads] = useState(true);
  const [roadBusy, setRoadBusy] = useState(false);

  const [searchQ, setSearchQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searchTarget, setSearchTarget] = useState<"start" | "end" | "stop">("stop");

  const pickRef = useRef<MapPickMode>(pickMode);
  pickRef.current = pickMode;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [startDepot.lat, startDepot.lng],
      zoom: 12,
      zoomControl: true,
    });
    tileRef.current = L.tileLayer(BASEMAPS.light.url, {
      attribution: BASEMAPS.light.attr,
      maxZoom: 19,
    }).addTo(map);
    routesLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      const mode = pickRef.current;
      if (mode === "none") return;
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (mode === "start") onUpdateStart(lat, lng);
      else if (mode === "end") onUpdateEnd(lat, lng);
      else if (mode === "stop") onAddStop(lat, lng);
      setPickMode("none");
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile basemap cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) map.removeLayer(tileRef.current);
    tileRef.current = L.tileLayer(BASEMAPS[basemap].url, {
      attribution: BASEMAPS[basemap].attr,
      maxZoom: 19,
    }).addTo(map);
  }, [basemap]);

  // Render draggable markers (Start Depot, End Depot, and every Stop)
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();

    // Start Hub marker (Acid Volt obsidian square, draggable)
    const startIcon = L.divIcon({
      className: "dr-marker-start",
      html: `<div style="width:28px;height:28px;border-radius:9px;background:#181817;border:2.5px solid #E7F72E;display:flex;align-items:center;justify-content:center;color:#E7F72E;font:700 10px 'JetBrains Mono',monospace;box-shadow:0 4px 14px rgba(0,0,0,0.35);">S</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    const sm = L.marker([startDepot.lat, startDepot.lng], { icon: startIcon, draggable: true })
      .bindPopup(`<b>START · ${startDepot.name}</b><br/><span style="font-family:monospace;font-size:11px">${startDepot.lat.toFixed(5)}, ${startDepot.lng.toFixed(5)}</span><br/><small>Drag to relocate origin hub</small>`)
      .on("dragend", () => {
        const ll = sm.getLatLng();
        onUpdateStart(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
      });
    sm.addTo(group);

    // Optional End Hub marker (Sky-blue obsidian square, draggable)
    if (endDepot) {
      const endIcon = L.divIcon({
        className: "dr-marker-end",
        html: `<div style="width:28px;height:28px;border-radius:9px;background:#181817;border:2.5px solid #38BDF8;display:flex;align-items:center;justify-content:center;color:#38BDF8;font:700 10px 'JetBrains Mono',monospace;box-shadow:0 4px 14px rgba(0,0,0,0.35);">E</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const em = L.marker([endDepot.lat, endDepot.lng], { icon: endIcon, draggable: true })
        .bindPopup(`<b>END · ${endDepot.name}</b><br/><span style="font-family:monospace;font-size:11px">${endDepot.lat.toFixed(5)}, ${endDepot.lng.toFixed(5)}</span><br/><small>Drag to relocate destination hub</small>`)
        .on("dragend", () => {
          const ll = em.getLatLng();
          onUpdateEnd(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
        });
      em.addTo(group);
    }

    // Build stop sequence lookup from active solved routes
    const routeMeta = new Map<string, { seq: number; color: string; routeId: string; label: string; eta: string; status: string }>();
    routes.forEach((rt) => {
      rt.stops.forEach((st) => {
        routeMeta.set(st.id, {
          seq: st.seq,
          color: rt.color,
          routeId: rt.route_id,
          label: rt.vehicle_label,
          eta: st.arrival_label,
          status: st.status,
        });
      });
    });

    stops.forEach((st) => {
      const meta = routeMeta.get(st.id);
      const isDim = selectedRouteId && meta && meta.routeId !== selectedRouteId;
      const bg = meta?.status === "delayed" ? "#D71921" : meta?.color ?? "#52524D";
      const icon = L.divIcon({
        className: "dr-marker-stop",
        html: `<div style="width:22px;height:22px;border-radius:999px;background:${bg};border:2px solid #F8F8F5;display:flex;align-items:center;justify-content:center;color:#FFFFFF;font:700 9.5px 'JetBrains Mono',monospace;opacity:${isDim ? 0.25 : 1};box-shadow:0 2px 8px rgba(0,0,0,0.3);">${meta ? meta.seq : "•"}</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const mk = L.marker([st.lat, st.lng], { icon, draggable: true })
        .bindPopup(
          `<div style="min-width:170px"><b>${st.id} · ${st.name}</b><br/><span style="font-size:11px;color:#555">${st.zone} · ${st.demand} pkg · ${st.building_type}</span><br/><span style="font-family:monospace;font-size:10.5px">${st.lat.toFixed(5)}, ${st.lng.toFixed(5)}</span>${meta ? `<br/><span style="font-size:11px"><b>${meta.label}</b> · ETA ${meta.eta}</span>` : ""}<br/><small>Drag pin to move stop coordinates</small></div>`
        )
        .on("click", () => {
          if (meta) onSelectRoute(selectedRouteId === meta.routeId ? null : meta.routeId);
        })
        .on("dragend", () => {
          const ll = mk.getLatLng();
          onDragStop(st.id, Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
        });
      mk.addTo(group);
    });
  }, [startDepot, endDepot, stops, routes, selectedRouteId, onUpdateStart, onUpdateEnd, onDragStop, onSelectRoute]);

  // Draw route polylines (real OSRM road geometry with straight-line fallback)
  useEffect(() => {
    const group = routesLayerRef.current;
    if (!group || routes.length === 0) return;
    let cancelled = false;
    group.clearLayers();

    async function drawRoutes() {
      setRoadBusy(snapRoads);
      try {
        for (const rt of routes) {
          if (cancelled) return;
          const isSelected = selectedRouteId === rt.route_id;
          const isDim = selectedRouteId !== null && !isSelected;
          const color = basemap === "dark" && rt.color === "#181817" ? "#E7F72E" : rt.color;
          const rawLatLngs: [number, number][] = rt.polyline.map((p) => [p.lat, p.lng]);

          let lineCoords = rawLatLngs;
          if (snapRoads && !isDim) {
            const snapped = await fetchOsrmRoadLine(rt.polyline);
            if (snapped && !cancelled) lineCoords = snapped;
          }
          if (cancelled) return;

          L.polyline(lineCoords, {
            color,
            weight: isSelected ? 5 : 3.2,
            opacity: isDim ? 0.16 : isSelected ? 0.95 : 0.78,
            lineJoin: "round",
            lineCap: "round",
          }).addTo(group!);
        }
      } finally {
        if (!cancelled) setRoadBusy(false);
      }
    }

    drawRoutes();
    return () => {
      cancelled = true;
    };
  }, [routes, selectedRouteId, snapRoads, basemap]);

  const handleFitBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: [number, number][] = [[startDepot.lat, startDepot.lng]];
    if (endDepot) pts.push([endDepot.lat, endDepot.lng]);
    stops.forEach((s) => pts.push([s.lat, s.lng]));
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [46, 46] });
    } else {
      map.setView([startDepot.lat, startDepot.lng], 13);
    }
  };

  useEffect(() => {
    handleFitBounds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDepot.id, stops.length === 0]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQ.trim()) return;
    setSearching(true);
    try {
      const found = await geocodeAddress(searchQ);
      setResults(found);
      if (!found.length) onNotify?.("No matching location found — try adding city name.");
    } catch {
      onNotify?.("Geocoding lookup failed — check network or paste lat/lng directly.");
    } finally {
      setSearching(false);
    }
  };

  const applyGeoResult = (res: GeoResult) => {
    if (searchTarget === "start") {
      onUpdateStart(res.lat, res.lng, res.shortName);
      onNotify?.(`Start Hub set to ${res.shortName}`);
    } else if (searchTarget === "end") {
      onUpdateEnd(res.lat, res.lng, res.shortName);
      onNotify?.(`End Hub set to ${res.shortName}`);
    } else {
      onAddStop(res.lat, res.lng, res.shortName);
      onNotify?.(`Added stop: ${res.shortName}`);
    }
    mapRef.current?.setView([res.lat, res.lng], 14, { animate: true });
    setResults([]);
    setSearchQ("");
  };

  const activeRoute = selectedRouteId
    ? routes.find((r) => r.route_id === selectedRouteId) ?? routes[0]
    : routes[0];

  return (
    <div className="overflow-hidden rounded-[24px] border border-[#D4D4CC] bg-[#F8F8F5]">
      {/* Address Search & Location Setter Toolbar */}
      <div className="border-b border-[#E3E3DC] bg-[#F8F8F5] px-4 py-3 space-y-2.5">
        <form onSubmit={handleSearch} className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <select
            value={searchTarget}
            onChange={(e) => setSearchTarget(e.target.value as "start" | "end" | "stop")}
            className="rounded-full border border-[#D4D4CC] bg-white px-3 py-2 text-[12px] font-semibold text-[#141413] focus:border-[#181817] focus:outline-none cursor-pointer"
          >
            <option value="start">Set Start Hub</option>
            <option value="end">Set End Hub</option>
            <option value="stop">Add Stop</option>
          </select>
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search real address, landmark, or city (OpenStreetMap Nominatim)…"
            className="flex-1 rounded-full border border-[#D4D4CC] bg-white px-4 py-2 text-[12.5px] text-[#141413] placeholder:text-[#888880] focus:border-[#181817] focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="rounded-full bg-[#181817] px-4 py-2 text-[12px] font-semibold text-[#E7F72E] hover:bg-[#2F2F2B] disabled:opacity-50 cursor-pointer"
          >
            {searching ? "Searching…" : "Geocode"}
          </button>
        </form>

        {results.length > 0 && (
          <div className="rounded-2xl border border-[#DCDCD4] bg-white divide-y divide-[#EFEFE8] overflow-hidden">
            {results.map((r, i) => (
              <button
                key={i}
                type="button"
                onClick={() => applyGeoResult(r)}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[#F4F9CC] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[#141413] truncate">{r.shortName}</div>
                  <div className="text-[11px] text-[#6E6E67] truncate">{r.displayName}</div>
                </div>
                <span className="shrink-0 font-mono-num text-[10px] text-[#5C5C57]">
                  {r.lat.toFixed(4)}, {r.lng.toFixed(4)}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Map Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "start", label: "Pick Start on map" },
                { id: "end", label: "Pick End on map" },
                { id: "stop", label: "Pin Stop on map" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPickMode(pickMode === btn.id ? "none" : btn.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                  pickMode === btn.id
                    ? "border-[#181817] bg-[#E7F72E] text-[#141413]"
                    : "border-[#D4D4CC] bg-white text-[#141413] hover:border-[#181817]"
                }`}
              >
                <IconPlus size={11} />
                <span>{pickMode === btn.id ? `Click map for ${btn.id}` : btn.label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => setSnapRoads((v) => !v)}
              className={`rounded-full border px-3 py-1 text-[11.5px] font-medium cursor-pointer flex items-center gap-1.5 ${
                snapRoads
                  ? "border-[#181817] bg-[#181817] text-[#E7F72E]"
                  : "border-[#D4D4CC] bg-white text-[#5C5C57]"
              }`}
            >
              {roadBusy && <IconLoader size={11} />}
              <span>OSRM Road Snap</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(BASEMAPS) as BasemapId[]).map((bid) => (
              <button
                key={bid}
                type="button"
                onClick={() => setBasemap(bid)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  basemap === bid
                    ? "border-[#181817] bg-[#181817] text-white"
                    : "border-[#D4D4CC] bg-white text-[#5C5C57] hover:border-[#181817]"
                }`}
              >
                {BASEMAPS[bid].label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleFitBounds}
              className="rounded-full border border-[#D4D4CC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#181817] cursor-pointer flex items-center gap-1"
            >
              <IconReset size={11} /> Fit
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div className={`relative h-[580px] sm:h-[640px] w-full ${pickMode !== "none" ? "cursor-crosshair" : ""}`}>
        <div ref={mapElRef} className="h-full w-full z-10" />
        {pickMode !== "none" && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[400] rounded-full bg-[#181817] px-4 py-1.5 font-mono-num text-[11px] font-semibold text-[#E7F72E] shadow-xl">
            Click anywhere on the street map to place {pickMode.toUpperCase()} coordinates
          </div>
        )}
      </div>

      {/* Bottom strip: Google Maps Turn-by-Turn Handoff & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E3DC] bg-[#F2F2EC] px-4 py-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-[#4E4E49]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#181817] px-2.5 py-1 text-[#E7F72E]">
            S · Start ({startDepot.lat.toFixed(4)}, {startDepot.lng.toFixed(4)})
          </span>
          {endDepot ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#181817] px-2.5 py-1 text-[#38BDF8]">
              E · End ({endDepot.lat.toFixed(4)}, {endDepot.lng.toFixed(4)})
            </span>
          ) : (
            <span className="text-[#6E6E67]">Return to Start (closed loop)</span>
          )}
          <span className="text-[#6E6E67]">· Drag any marker to update coordinates</span>
        </div>

        {activeRoute && (
          <a
            href={buildGoogleMapsRouteUrl(activeRoute, endDepot ? [startDepot, endDepot] : [startDepot])}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F72E] px-4 py-1.5 text-[12px] font-semibold text-[#141413] hover:bg-[#DCF01D] transition-colors"
          >
            <span>Open {activeRoute.vehicle_label} in Google Maps</span>
            <IconArrowRight size={13} />
          </a>
        )}
      </div>
    </div>
  );
};
