import React, { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Depot, RoutePlan, RouteStop, StopInput } from "../types";
import { IconPlus, IconSnowflake } from "./Icons";
import { HARDWARE_SPRING, SHEET_EASE } from "./MotionPrimitives";

interface RouteMapProps {
  depots: Depot[];
  routes: RoutePlan[];
  unassigned?: { id: string; name: string; zone: string; lat: number; lng: number; demand: number }[];
  pendingStops?: StopInput[];
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string | null) => void;
  addMode?: boolean;
  onAddStopAt?: (lat: number, lng: number) => void;
  cityLabel?: string;
  heightClass?: string;
  darkSurface?: boolean;
  solving?: boolean;
  runKey?: string;
}

interface TooltipInfo {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  meta: string;
  badge?: string;
  badgeTone?: "ok" | "tight" | "delayed" | "depot";
}

export const RouteMap: React.FC<RouteMapProps> = ({
  depots,
  routes,
  unassigned = [],
  pendingStops = [],
  selectedRouteId,
  onSelectRoute,
  addMode = false,
  onAddStopAt,
  cityLabel = "Urban Grid",
  heightClass = "h-[430px]",
  darkSurface = false,
  solving = false,
  runKey = "initial",
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tooltip, setTooltip] = useState<TooltipInfo | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [showRings, setShowRings] = useState(true);
  const [showVehicles, setShowVehicles] = useState(true);

  const W = 920;
  const H = 500;
  const PAD = 58;

  const bounds = useMemo(() => {
    const pts: { lat: number; lng: number }[] = [];
    depots.forEach((d) => pts.push({ lat: d.lat, lng: d.lng }));
    routes.forEach((r) => r.stops.forEach((s) => pts.push({ lat: s.lat, lng: s.lng })));
    unassigned.forEach((u) => pts.push({ lat: u.lat, lng: u.lng }));
    pendingStops.forEach((p) => pts.push({ lat: p.lat, lng: p.lng }));

    if (pts.length === 0) {
      return { minLat: 21.08, maxLat: 21.2, minLng: 79.0, maxLng: 79.16 };
    }
    let minLat = Math.min(...pts.map((p) => p.lat));
    let maxLat = Math.max(...pts.map((p) => p.lat));
    let minLng = Math.min(...pts.map((p) => p.lng));
    let maxLng = Math.max(...pts.map((p) => p.lng));

    const dLat = Math.max(0.015, maxLat - minLat);
    const dLng = Math.max(0.018, maxLng - minLng);
    minLat -= dLat * 0.14;
    maxLat += dLat * 0.14;
    minLng -= dLng * 0.12;
    maxLng += dLng * 0.12;

    return { minLat, maxLat, minLng, maxLng };
  }, [depots, routes, unassigned, pendingStops]);

  const project = (lat: number, lng: number) => {
    const innerW = W - PAD * 2;
    const innerH = H - PAD * 2;
    const midLatRad = (((bounds.minLat + bounds.maxLat) / 2) * Math.PI) / 180;
    const cosLat = Math.cos(midLatRad);

    const spanLng = (bounds.maxLng - bounds.minLng) * cosLat;
    const spanLat = bounds.maxLat - bounds.minLat;
    const scale = Math.min(innerW / Math.max(spanLng, 1e-5), innerH / Math.max(spanLat, 1e-5));

    const contentW = spanLng * scale;
    const contentH = spanLat * scale;
    const offsetX = (W - contentW) / 2;
    const offsetY = (H - contentH) / 2;

    return {
      x: offsetX + (lng - bounds.minLng) * cosLat * scale,
      y: offsetY + (bounds.maxLat - lat) * scale,
    };
  };

  const unproject = (x: number, y: number) => {
    const innerW = W - PAD * 2;
    const innerH = H - PAD * 2;
    const midLatRad = (((bounds.minLat + bounds.maxLat) / 2) * Math.PI) / 180;
    const cosLat = Math.cos(midLatRad);

    const spanLng = (bounds.maxLng - bounds.minLng) * cosLat;
    const spanLat = bounds.maxLat - bounds.minLat;
    const scale = Math.min(innerW / Math.max(spanLng, 1e-5), innerH / Math.max(spanLat, 1e-5));

    const contentW = spanLng * scale;
    const contentH = spanLat * scale;
    const offsetX = (W - contentW) / 2;
    const offsetY = (H - contentH) / 2;

    return {
      lat: Number((bounds.maxLat - (y - offsetY) / scale).toFixed(6)),
      lng: Number((bounds.minLng + (x - offsetX) / (scale * cosLat)).toFixed(6)),
    };
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!addMode || !onAddStopAt || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    const { lat, lng } = unproject(x, y);
    onAddStopAt(lat, lng);
  };

  const primaryDepotPt = depots.length > 0 ? project(depots[0].lat, depots[0].lng) : { x: W / 2, y: H / 2 };

  const bgClass = darkSurface
    ? "bg-[#171716] border-[#2C2C2A] dot-grid-dark text-[#F4F4EE]"
    : "bg-[#F8F8F5] border-[#DCDCD4] dot-grid-light text-[#141413]";

  const ringStroke = darkSurface ? "rgba(255,255,255,0.09)" : "rgba(20,20,19,0.075)";
  const crossStroke = darkSurface ? "rgba(255,255,255,0.07)" : "rgba(20,20,19,0.06)";

  return (
    <motion.div
      layout
      transition={{ duration: 0.35, ease: SHEET_EASE }}
      className={`relative overflow-hidden rounded-[22px] border transition-colors duration-300 ${bgClass}`}
    >
      {/* Sleek horizontal scan bar while PyVRP solves */}
      <AnimatePresence>
        {solving && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 z-30 bg-[#181817]/10 backdrop-blur-[1px]"
          >
            <div className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-[#181817]/20">
              <div className="scan-sweep h-full w-1/2 bg-[#E7F72E]" />
            </div>
            <div className="absolute top-4 right-5 rounded-full bg-[#181817] px-3 py-1 font-mono-num text-[10px] font-semibold text-[#E7F72E] shadow-lg">
              PyVRP ILS searching…
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Map top telemetry bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${addMode ? "bg-[#E7F72E] ring-2 ring-[#181817]" : "bg-[#D71921] pulse-dot"}`} />
            <span className="font-mono-num text-[11px] font-medium uppercase tracking-[0.12em] opacity-80">
              {addMode ? "Click map to inject stop" : `${cityLabel} · live spatial vector`}
            </span>
          </div>
          <AnimatePresence>
            {selectedRouteId && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={HARDWARE_SPRING}
                onClick={() => onSelectRoute(null)}
                className={`rounded-full px-2.5 py-0.5 font-mono-num text-[10px] border cursor-pointer ${
                  darkSurface
                    ? "border-[#3E3E3A] bg-[#262624] text-[#E7F72E]"
                    : "border-[#C8D922] bg-[#F4F9CC] text-[#141413]"
                }`}
              >
                Isolating {selectedRouteId} · Reset
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { label: "Live Pulse", active: showVehicles, toggle: () => setShowVehicles((v) => !v) },
            { label: "Rings", active: showRings, toggle: () => setShowRings((v) => !v) },
            { label: "Labels", active: showLabels, toggle: () => setShowLabels((v) => !v) },
          ].map((btn) => (
            <motion.button
              key={btn.label}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={btn.toggle}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                btn.active
                  ? darkSurface
                    ? "border-[#4A4A45] bg-[#2B2B29] text-white"
                    : "border-[#181817] bg-[#181817] text-white"
                  : darkSurface
                  ? "border-[#333330] text-[#9A9A92]"
                  : "border-[#D6D6CE] text-[#6A6A63]"
              }`}
            >
              {btn.label}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Main interactive SVG tactical map */}
      <div className={`relative w-full ${heightClass}`}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className={`h-full w-full select-none ${addMode ? "cursor-crosshair" : "cursor-default"}`}
          onClick={handleSvgClick}
          onMouseLeave={() => setTooltip(null)}
        >
          {/* Distance rings & arterial axes radiating from Depot */}
          {showRings && (
            <g>
              <line x1={0} y1={primaryDepotPt.y} x2={W} y2={primaryDepotPt.y} stroke={crossStroke} strokeWidth="1" strokeDasharray="4 6" />
              <line x1={primaryDepotPt.x} y1={0} x2={primaryDepotPt.x} y2={H} stroke={crossStroke} strokeWidth="1" strokeDasharray="4 6" />
              {[95, 190, 290, 390].map((r, i) => (
                <g key={r}>
                  <motion.circle
                    cx={primaryDepotPt.x}
                    cy={primaryDepotPt.y}
                    r={r}
                    fill="none"
                    stroke={ringStroke}
                    strokeWidth="1"
                    initial={{ scale: 0.88, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.6, delay: i * 0.08, ease: SHEET_EASE }}
                    style={{ transformOrigin: `${primaryDepotPt.x}px ${primaryDepotPt.y}px` }}
                  />
                  <text
                    x={primaryDepotPt.x + r * 0.72}
                    y={primaryDepotPt.y - r * 0.68}
                    fill={darkSurface ? "rgba(255,255,255,0.28)" : "rgba(20,20,19,0.28)"}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {`R${i + 1}`}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Subtle compass ticks */}
          <g className="font-mono-num" opacity={0.45}>
            <text x="16" y="24" fontSize="10" fill={darkSurface ? "#E5E5DF" : "#181817"}>
              N ↑ {bounds.maxLat.toFixed(3)}°
            </text>
            <text x="16" y={H - 14} fontSize="10" fill={darkSurface ? "#E5E5DF" : "#181817"}>
              {bounds.minLng.toFixed(3)}°E
            </text>
            <text x={W - 86} y={H - 14} fontSize="10" fill={darkSurface ? "#E5E5DF" : "#181817"}>
              {bounds.maxLng.toFixed(3)}°E
            </text>
          </g>

          {/* Route polylines with draw-in animation + moving live vehicle pulse */}
          {routes.map((route, rIdx) => {
            const isSelected = selectedRouteId === route.route_id;
            const isDimmed = selectedRouteId !== null && !isSelected;
            const pts = route.polyline.map((p) => project(p.lat, p.lng));
            const pathD = pts
              .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(" ");
            const strokeColor = darkSurface
              ? isSelected
                ? "#E7F72E"
                : route.color === "#181817"
                ? "#F4F4EE"
                : route.color === "#6B8400"
                ? "#E7F72E"
                : route.color
              : route.color;

            const durSec = isSelected ? 7 : 12 + (rIdx % 4) * 2.4;

            return (
              <g
                key={`${runKey}-${route.route_id}`}
                style={{ opacity: isDimmed ? 0.14 : 1, transition: "opacity 220ms ease" }}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRoute(isSelected ? null : route.route_id);
                }}
              >
                <path d={pathD} fill="none" stroke="transparent" strokeWidth="14" strokeLinejoin="round" />

                {/* Animated pathLength draw-in whenever a run solves */}
                <motion.path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 3.2 : 2.1}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeOpacity={isSelected ? 0.96 : 0.72}
                  initial={{ pathLength: 0, opacity: 0.25 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.85, delay: rIdx * 0.1, ease: SHEET_EASE }}
                />

                {/* Animated flow overlay on selected route */}
                {isSelected && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={darkSurface ? "#181817" : "#E7F72E"}
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="route-flow-dash"
                  />
                )}

                {/* Live moving vehicle dot along SVG route path */}
                {showVehicles && !isDimmed && (
                  <g>
                    <circle
                      r={isSelected ? 6.5 : 4.5}
                      fill={isSelected ? "#E7F72E" : strokeColor}
                      stroke={darkSurface ? "#171716" : "#FFFFFF"}
                      strokeWidth="1.6"
                    >
                      <animateMotion
                        dur={`${durSec}s`}
                        repeatCount="indefinite"
                        begin={`${rIdx * 0.6}s`}
                        path={pathD}
                      />
                    </circle>
                    {isSelected && (
                      <circle r="11" fill="none" stroke="#E7F72E" strokeWidth="1.3" opacity="0.65">
                        <animateMotion dur={`${durSec}s`} repeatCount="indefinite" begin={`${rIdx * 0.6}s`} path={pathD} />
                      </circle>
                    )}
                  </g>
                )}
              </g>
            );
          })}

          {/* Unassigned stops */}
          {unassigned.map((u) => {
            const pt = project(u.lat, u.lng);
            return (
              <g
                key={u.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                onMouseEnter={() =>
                  setTooltip({
                    x: pt.x,
                    y: pt.y,
                    title: `${u.id} · ${u.name}`,
                    subtitle: `${u.zone} · Demand ${u.demand}`,
                    meta: "Optional stop skipped by PyVRP",
                    badge: "Skipped",
                    badgeTone: "tight",
                  })
                }
                onMouseLeave={() => setTooltip(null)}
              >
                <circle r="7.5" fill="none" stroke="#9CA3AF" strokeWidth="1.5" strokeDasharray="3 2" />
                <circle r="3" fill="#9CA3AF" />
              </g>
            );
          })}

          {/* Newly added pending stops */}
          {pendingStops.map((s) => {
            const pt = project(s.lat, s.lng);
            return (
              <motion.g
                key={s.id}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={HARDWARE_SPRING}
                transform={`translate(${pt.x}, ${pt.y})`}
                style={{ transformOrigin: `${pt.x}px ${pt.y}px` }}
                onMouseEnter={() =>
                  setTooltip({
                    x: pt.x,
                    y: pt.y,
                    title: `${s.id} · ${s.name}`,
                    subtitle: `${s.zone} · Pending re-solve`,
                    meta: `Demand ${s.demand} · ${s.building_type}`,
                    badge: "New",
                    badgeTone: "depot",
                  })
                }
                onMouseLeave={() => setTooltip(null)}
              >
                <circle r="11" fill="#E7F72E" fillOpacity="0.35" />
                <circle r="6.5" fill="#E7F72E" stroke="#181817" strokeWidth="1.8" />
                <path d="M-2.8 0H2.8M0 -2.8V2.8" stroke="#181817" strokeWidth="1.4" strokeLinecap="round" />
              </motion.g>
            );
          })}

          {/* Routed stops */}
          {routes.map((route, rIdx) => {
            const isSelected = selectedRouteId === route.route_id;
            const isDimmed = selectedRouteId !== null && !isSelected;
            const fillTone = darkSurface
              ? route.color === "#181817"
                ? "#F4F4EE"
                : route.color === "#6B8400"
                ? "#E7F72E"
                : route.color
              : route.color;
            const textColor = darkSurface
              ? fillTone === "#F4F4EE" || fillTone === "#E7F72E"
                ? "#141413"
                : "#FFFFFF"
              : "#FFFFFF";

            return (
              <g
                key={`nodes-${runKey}-${route.route_id}`}
                style={{ opacity: isDimmed ? 0.16 : 1, transition: "opacity 200ms ease" }}
              >
                {route.stops.map((stop: RouteStop, sIdx) => {
                  const pt = project(stop.lat, stop.lng);
                  const isLate = stop.status === "delayed";
                  const isTight = stop.status === "tight";
                  return (
                    <g
                      key={stop.id}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectRoute(isSelected ? null : route.route_id);
                      }}
                      onMouseEnter={() =>
                        setTooltip({
                          x: pt.x,
                          y: pt.y,
                          title: `${stop.id} · ${stop.name}`,
                          subtitle: `${route.vehicle_label} · Stop #${stop.seq} · ${stop.zone}`,
                          meta: `ETA ${stop.arrival_label} (TW ${stop.tw_label}) · Dwell ${stop.service_min}m`,
                          badge: isLate ? `Late ${Math.abs(stop.slack_min)}m` : isTight ? `Slack ${stop.slack_min}m` : "On time",
                          badgeTone: isLate ? "delayed" : isTight ? "tight" : "ok",
                        })
                      }
                      onMouseLeave={() => setTooltip(null)}
                    >
                      <motion.g
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{
                          delay: 0.12 + rIdx * 0.08 + sIdx * 0.035,
                          ...HARDWARE_SPRING,
                        }}
                      >
                        {isLate && (
                          <circle r="13.5" fill="#D71921" fillOpacity="0.18" stroke="#D71921" strokeWidth="1" />
                        )}
                        {isTight && !isLate && (
                          <circle r="12.5" fill="#E7F72E" fillOpacity="0.32" stroke="#B6C618" strokeWidth="1" />
                        )}
                        {stop.cold_chain && (
                          <circle r="11" fill="none" stroke={darkSurface ? "#7DD3FC" : "#0284C7"} strokeWidth="1.2" strokeDasharray="2 2" />
                        )}
                        <circle
                          r={isSelected ? 9.5 : 8}
                          fill={fillTone}
                          stroke={darkSurface ? "#181817" : "#F8F8F5"}
                          strokeWidth="1.8"
                        />
                        <text
                          textAnchor="middle"
                          dy="3.3"
                          fontSize={isSelected ? "9.5" : "8.5"}
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                          fill={textColor}
                        >
                          {stop.seq}
                        </text>
                        {showLabels && (isSelected || routes.length <= 4) && (
                          <text
                            x="12"
                            y="3"
                            fontSize="9.5"
                            fontWeight="500"
                            fontFamily="Inter, sans-serif"
                            fill={darkSurface ? "rgba(244,244,238,0.82)" : "rgba(20,20,19,0.72)"}
                          >
                            {stop.name.length > 16 ? `${stop.name.slice(0, 15)}…` : stop.name}
                          </text>
                        )}
                      </motion.g>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Depot markers with radar pulse */}
          {depots.map((d) => {
            const pt = project(d.lat, d.lng);
            return (
              <g
                key={d.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                onMouseEnter={() =>
                  setTooltip({
                    x: pt.x,
                    y: pt.y,
                    title: d.name,
                    subtitle: `${d.id} · Dispatch Hub`,
                    meta: `${d.lat.toFixed(4)}°N, ${d.lng.toFixed(4)}°E`,
                    badge: "Depot",
                    badgeTone: "depot",
                  })
                }
                onMouseLeave={() => setTooltip(null)}
              >
                <circle r="14" fill="none" stroke="#E7F72E" strokeWidth="1.6" opacity="0.65">
                  <animate attributeName="r" from="12" to="28" dur="2.6s" repeatCount="indefinite" />
                  <animate attributeName="opacity" from="0.7" to="0" dur="2.6s" repeatCount="indefinite" />
                </circle>
                <rect x="-13" y="-13" width="26" height="26" rx="8" fill="#E7F72E" fillOpacity="0.28" />
                <rect x="-10" y="-10" width="20" height="20" rx="6" fill="#181817" stroke="#E7F72E" strokeWidth="2.2" />
                <rect x="-3.5" y="-3.5" width="7" height="7" rx="1.5" fill="#E7F72E" />
                <text
                  x="0"
                  y="24"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  fill={darkSurface ? "#E7F72E" : "#181817"}
                >
                  {d.id}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Animated HTML tooltip */}
        <AnimatePresence>
          {tooltip && (
            <motion.div
              key={tooltip.title}
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14, ease: SHEET_EASE }}
              className="pointer-events-none absolute z-20 min-w-[210px] rounded-2xl border border-[#2C2C2A] bg-[#181817]/96 px-3.5 py-2.5 text-[#F8F8F5] shadow-xl"
              style={{
                left: `${Math.min(Math.max((tooltip.x / W) * 100, 12), 70)}%`,
                top: `${Math.max((tooltip.y / H) * 100 - 18, 4)}%`,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-[12px] font-semibold leading-snug">{tooltip.title}</div>
                {tooltip.badge && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono-num text-[9px] font-semibold ${
                      tooltip.badgeTone === "delayed"
                        ? "bg-[#D71921] text-white"
                        : tooltip.badgeTone === "tight"
                        ? "bg-[#3C3B14] text-[#E7F72E]"
                        : tooltip.badgeTone === "depot"
                        ? "bg-[#E7F72E] text-[#141413]"
                        : "bg-[#2C2C29] text-[#E7F72E]"
                    }`}
                  >
                    {tooltip.badge}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-[#B8B8AF]">{tooltip.subtitle}</div>
              <div className="font-mono-num mt-1 text-[10px] text-[#E5E5DF]">{tooltip.meta}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Route legend strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-[11px] ${
          darkSurface ? "border-[#2A2A28] bg-[#1B1B1A]" : "border-[#E3E3DC] bg-[#F3F3EE]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {routes.map((r) => {
            const active = selectedRouteId === r.route_id;
            return (
              <motion.button
                key={r.route_id}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => onSelectRoute(active ? null : r.route_id)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono-num text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[#181817] bg-[#E7F72E] text-[#141413]"
                    : darkSurface
                    ? "border-[#383834] bg-[#242422] text-[#DCDCD4] hover:border-[#6A6A62]"
                    : "border-[#D6D6CE] bg-[#F8F8F5] text-[#181817] hover:border-[#181817]"
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.color }} />
                <span>{r.vehicle_label}</span>
                <span className="opacity-65">({r.stop_count})</span>
              </motion.button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 font-mono-num text-[10px] opacity-75">
          <span className="flex items-center gap-1">
            <IconSnowflake size={11} />
            Cold-chain
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#D71921]" />
            Late TW
          </span>
          {addMode && (
            <span className="flex items-center gap-1 text-[#141413] bg-[#E7F72E] px-2 py-0.5 rounded-full font-semibold">
              <IconPlus size={10} /> Add mode active
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
};
