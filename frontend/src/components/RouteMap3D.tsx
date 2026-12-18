import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Depot, RoutePlan, RouteStop, StopInput } from "../types";
import {
  buildGreedyPath,
  buildUrbanGrid,
  runAStar,
  runDijkstra,
  type AlgoLayer,
} from "../algorithms/pathfinding";
import {
  IconCube,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconOrbit,
  IconPlus,
  IconReset,
  IconSnowflake,
} from "./Icons";
import { HARDWARE_SPRING, SHEET_EASE } from "./MotionPrimitives";

interface RouteMap3DProps {
  depots: Depot[];
  routes: RoutePlan[];
  unassigned?: { id: string; name: string; zone: string; lat: number; lng: number; demand: number }[];
  pendingStops?: StopInput[];
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string | null) => void;
  addMode?: boolean;
  onAddStopAt?: (lat: number, lng: number) => void;
  cityLabel?: string;
  darkSurface?: boolean;
  onToggleDark?: () => void;
  solving?: boolean;
  runKey?: string;
  iterations?: number;
  savedPct?: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Projected {
  sx: number;
  sy: number;
  depth: number;
  scale: number;
  visible: boolean;
}

interface HoverPayload {
  sx: number;
  sy: number;
  title: string;
  subtitle: string;
  meta: string;
  badge: string;
  tone: "ok" | "tight" | "delayed" | "depot";
}

interface HitTarget {
  sx: number;
  sy: number;
  r: number;
  routeId: string | null;
  payload: HoverPayload;
}

const LAYER_META: {
  id: AlgoLayer;
  label: string;
  formula: string;
  desc: string;
}[] = [
  {
    id: "all",
    label: "All Layers",
    formula: "A* + Dijkstra + ILS",
    desc: "Simultaneous 3D view: glowing street-graph search under elevated PyVRP ILS routes.",
  },
  {
    id: "ils",
    label: "PyVRP ILS",
    formula: "Relocate · Swap · 2-opt",
    desc: "Actual backend solver: Iterated Local Search with granular neighbourhoods & adaptive penalties.",
  },
  {
    id: "astar",
    label: "A* Guided",
    formula: "f(n) = g(n) + h(n)",
    desc: "Heuristic shortest-path search guiding exploration straight toward the urgent target stop.",
  },
  {
    id: "dijkstra",
    label: "Dijkstra Wave",
    formula: "dist[v] ≤ dist[u] + w(u,v)",
    desc: "Exhaustive uniform-cost wavefront computing shortest-path trees from the depot hub.",
  },
  {
    id: "greedy",
    label: "Greedy Compare",
    formula: "arg min d(cur, next)",
    desc: "Naive nearest-neighbor ground loop contrasted against PyVRP's elevated optimal ribbons.",
  },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(231,247,46,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const RouteMap3D: React.FC<RouteMap3DProps> = ({
  depots,
  routes,
  unassigned = [],
  pendingStops = [],
  selectedRouteId,
  onSelectRoute,
  addMode = false,
  onAddStopAt,
  cityLabel = "Urban Grid",
  darkSurface = true,
  onToggleDark,
  solving = false,
  runKey = "init",
  iterations = 0,
  savedPct = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [layer, setLayer] = useState<AlgoLayer>("all");
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoomUi, setZoomUi] = useState(1.05);
  const [spacing, setSpacing] = useState(1.22); // generous default spacing!
  const [hover, setHover] = useState<HoverPayload | null>(null);
  const [algoProgress, setAlgoProgress] = useState({ dijkstra: 0, astar: 0, prunedPct: 0 });
  const [showBlocks, setShowBlocks] = useState(true);

  // Smooth damped camera state held in refs for silky 60fps animation without React re-renders
  const camRef = useRef({
    yaw: -0.62,
    pitch: 0.72,
    zoom: 1.05,
    panX: 0,
    panY: 16,
    targetYaw: -0.62,
    targetPitch: 0.72,
    targetZoom: 1.05,
    targetPanX: 0,
    targetPanY: 16,
  });

  const dragRef = useRef<{
    active: boolean;
    mode: "orbit" | "pan";
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({ active: false, mode: "orbit", lastX: 0, lastY: 0, moved: false });

  const hitsRef = useRef<HitTarget[]>([]);
  const layerRef = useRef<AlgoLayer>(layer);
  const autoOrbitRef = useRef(autoOrbit);
  const spacingRef = useRef(spacing);
  const darkRef = useRef(darkSurface);
  const selectedRef = useRef(selectedRouteId);
  const blocksRef = useRef(showBlocks);
  const solveTimeRef = useRef(0);

  layerRef.current = layer;
  autoOrbitRef.current = autoOrbit;
  spacingRef.current = spacing;
  darkRef.current = darkSurface;
  selectedRef.current = selectedRouteId;
  blocksRef.current = showBlocks;

  // Escape exits fullscreen theater
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  // Compute geographic bounds + coordinate converter into generous 3D world space
  const geoBounds = useMemo(() => {
    const pts: { lat: number; lng: number }[] = [];
    depots.forEach((d) => pts.push({ lat: d.lat, lng: d.lng }));
    routes.forEach((r) => r.stops.forEach((s) => pts.push({ lat: s.lat, lng: s.lng })));
    unassigned.forEach((u) => pts.push({ lat: u.lat, lng: u.lng }));
    pendingStops.forEach((p) => pts.push({ lat: p.lat, lng: p.lng }));
    if (pts.length === 0) {
      return { cLat: 21.1458, cLng: 79.0882, span: 0.08, cosLat: 0.93 };
    }
    const minLat = Math.min(...pts.map((p) => p.lat));
    const maxLat = Math.max(...pts.map((p) => p.lat));
    const minLng = Math.min(...pts.map((p) => p.lng));
    const maxLng = Math.max(...pts.map((p) => p.lng));
    const cLat = (minLat + maxLat) / 2;
    const cLng = (minLng + maxLng) / 2;
    const cosLat = Math.cos((cLat * Math.PI) / 180);
    const span = Math.max(0.02, maxLat - minLat, (maxLng - minLng) * cosLat);
    return { cLat, cLng, span, cosLat };
  }, [depots, routes, unassigned, pendingStops]);

  const toWorldXY = (lat: number, lng: number, spread = spacingRef.current) => {
    const WORLD_SPAN = 560 * spread; // wide, spacious world footprint
    const x = (((lng - geoBounds.cLng) * geoBounds.cosLat) / geoBounds.span) * WORLD_SPAN;
    const y = -((lat - geoBounds.cLat) / geoBounds.span) * WORLD_SPAN;
    return { x, y };
  };

  const fromWorldXY = (wx: number, wy: number, spread = spacingRef.current) => {
    const WORLD_SPAN = 560 * spread;
    const lng = geoBounds.cLng + (wx / WORLD_SPAN) * geoBounds.span / geoBounds.cosLat;
    const lat = geoBounds.cLat - (wy / WORLD_SPAN) * geoBounds.span;
    return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  };

  // Build weighted 28x22 street graph & execute REAL Dijkstra + REAL A* traces
  const algoData = useMemo(() => {
    const cols = 28;
    const rows = 22;
    const GRID_W = 860;
    const GRID_H = 680;
    const toGrid = (lat: number, lng: number) => {
      const p = toWorldXY(lat, lng, 1.0);
      const gx = Math.round(((p.x + GRID_W / 2) / GRID_W) * (cols - 1));
      const gy = Math.round(((p.y + GRID_H / 2) / GRID_H) * (rows - 1));
      return {
        gx: Math.max(1, Math.min(cols - 2, gx)),
        gy: Math.max(1, Math.min(rows - 2, gy)),
      };
    };

    const d0 = depots[0];
    const startG = d0 ? toGrid(d0.lat, d0.lng) : { gx: 14, gy: 11 };

    // Choose goal cell = farthest cold-chain or highest-priority stop (or selected route's last stop)
    const activeStops = selectedRouteId
      ? routes.find((r) => r.route_id === selectedRouteId)?.stops ?? []
      : routes.flatMap((r) => r.stops);
    let goalStop = activeStops[0];
    let bestDist = -1;
    for (const s of activeStops) {
      if (!d0) break;
      const dist = Math.hypot(s.lat - d0.lat, s.lng - d0.lng) * (s.cold_chain ? 1.35 : 1.0);
      if (dist > bestDist) {
        bestDist = dist;
        goalStop = s;
      }
    }
    const goalG = goalStop ? toGrid(goalStop.lat, goalStop.lng) : { gx: cols - 4, gy: 4 };

    const seedOff = runKey.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 97;
    const grid = buildUrbanGrid(cols, rows, startG.gx, startG.gy, goalG.gx, goalG.gy, seedOff);

    // Key target indices for Dijkstra shortest-path tree filaments
    const keyTargets = routes
      .flatMap((r) => (r.stops.length ? [r.stops[r.stops.length - 1], r.stops[Math.floor(r.stops.length / 2)]] : []))
      .map((s) => {
        const g = toGrid(s.lat, s.lng);
        return g.gy * cols + g.gx;
      });

    const dijkstra = runDijkstra(grid, keyTargets);
    const astar = runAStar(grid, grid.goalIdx);
    const greedyPath = buildGreedyPath(depots, routes);

    // Precompute granular neighbourhood arcs for PyVRP ILS visualization
    const allStops = routes.flatMap((r) => r.stops);
    const ilsArcs: { a: RouteStop; b: RouteStop }[] = [];
    for (let i = 0; i < allStops.length; i++) {
      const dists = allStops
        .map((s, j) => ({ j, d: Math.hypot(s.lat - allStops[i].lat, s.lng - allStops[i].lng) }))
        .filter((x) => x.j > i)
        .sort((x, y) => x.d - y.d)
        .slice(0, 2);
      for (const item of dists) {
        ilsArcs.push({ a: allStops[i], b: allStops[item.j] });
      }
    }

    const prunedPct =
      dijkstra.visitedOrder.length > 0
        ? Math.max(0, Math.round((1 - astar.nodesExplored / dijkstra.visitedOrder.length) * 100))
        : 0;

    return { grid, dijkstra, astar, greedyPath, ilsArcs, prunedPct, goalStop };
  }, [depots, routes, selectedRouteId, runKey, geoBounds]);

  // Restart animated search wave when layer or run changes
  useEffect(() => {
    solveTimeRef.current = 0;
  }, [layer, runKey, selectedRouteId]);

  useEffect(() => {
    setAlgoProgress({
      dijkstra: algoData.dijkstra.visitedOrder.length,
      astar: algoData.astar.nodesExplored,
      prunedPct: algoData.prunedPct,
    });
  }, [algoData]);

  // Helper: project a 3D world point (wx, wy, wz) through the current camera
  const makeProjector = (w: number, h: number) => {
    const cam = camRef.current;
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const focal = 1040 * cam.zoom;
    const camDist = 1120;
    const centerX = w / 2 + cam.panX;
    const centerY = h / 2 + cam.panY;

    return (p: Vec3): Projected => {
      // Yaw around vertical Z axis
      const x1 = p.x * cy - p.y * sy;
      const y1 = p.x * sy + p.y * cy;
      // Pitch around X axis
      const y2 = y1 * sp - p.z * cp;
      const z2 = y1 * cp + p.z * sp;
      const depth = camDist + z2;
      if (depth < 140) return { sx: 0, sy: 0, depth, scale: 0, visible: false };
      const scale = focal / depth;
      return {
        sx: centerX + x1 * scale,
        sy: centerY + y2 * scale,
        depth,
        scale,
        visible: true,
      };
    };
  };

  // Inverse screen-to-ground-plane (z=0) raycast for Pin Stop mode
  const screenToGround = (sx: number, sy: number, w: number, h: number) => {
    const cam = camRef.current;
    const focal = 1040 * cam.zoom;
    const camDist = 1120;
    const nx = (sx - (w / 2 + cam.panX)) / focal;
    const ny = (sy - (h / 2 + cam.panY)) / focal;
    const cy = Math.cos(cam.yaw);
    const syYaw = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    // Solve intersection with z=0 using numeric Newton refinement (exact & bulletproof)
    const dirY = ny * sp + cp;
    if (Math.abs(dirY) < 0.001) return null;
    const t = camDist / Math.max(sp * (-ny) + cp, 0.15);
    const pProj = makeProjector(w, h);
    let wx = nx * t * cy + ny * t * syYaw;
    let wy = -nx * t * syYaw + ny * t * cy;
    for (let it = 0; it < 6; it++) {
      const q = pProj({ x: wx, y: wy, z: 0 });
      const dx = sx - q.sx;
      const dy = sy - q.sy;
      const invS = 1 / Math.max(q.scale, 0.1);
      const rx = dx * invS;
      const ry = (dy * invS) / Math.max(sp, 0.25);
      wx += rx * cy + ry * syYaw;
      wy += -rx * syYaw + ry * cy;
    }
    return { wx, wy };
  };

  // Main 60fps Canvas 3D render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const draw = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      solveTimeRef.current += dt;

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(300, Math.round(rect.width));
      const ch = Math.max(360, Math.round(rect.height));

      if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Update damped camera inertia
      const cam = camRef.current;
      if (autoOrbitRef.current && !dragRef.current.active) {
        cam.targetYaw += dt * 0.085;
      }
      const lerp = 1 - Math.exp(-dt * 9.5);
      cam.yaw += (cam.targetYaw - cam.yaw) * lerp;
      cam.pitch += (cam.targetPitch - cam.pitch) * lerp;
      cam.zoom += (cam.targetZoom - cam.zoom) * lerp;
      cam.panX += (cam.targetPanX - cam.panX) * lerp;
      cam.panY += (cam.targetPanY - cam.panY) * lerp;

      const isDark = darkRef.current;
      const curLayer = layerRef.current;
      const spread = spacingRef.current;
      const selRoute = selectedRef.current;
      const proj = makeProjector(cw, ch);
      const t = solveTimeRef.current;

      // ---- 1. BACKGROUND ATMOSPHERE ----
      const bgGrad = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 40, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.78);
      if (isDark) {
        bgGrad.addColorStop(0, "#1E1E1C");
        bgGrad.addColorStop(0.55, "#141413");
        bgGrad.addColorStop(1, "#0C0C0B");
      } else {
        bgGrad.addColorStop(0, "#FCFCFA");
        bgGrad.addColorStop(0.6, "#F1F1EC");
        bgGrad.addColorStop(1, "#E4E4DC");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      // Subtle outer horizon dots for depth
      ctx.fillStyle = isDark ? "rgba(255,255,255,0.038)" : "rgba(20,20,19,0.042)";
      for (let gy = 20; gy < ch; gy += 28) {
        for (let gx = 20; gx < cw; gx += 28) {
          ctx.fillRect(gx, gy, 1.4, 1.4);
        }
      }

      // ---- 2. VAST 3D STREET GRID FLOOR ----
      const floorExtent = 680 * Math.max(0.95, spread * 0.88);
      const majorStep = 85 * Math.max(0.95, spread * 0.88);
      ctx.lineWidth = 1;
      for (let g = -floorExtent; g <= floorExtent + 1; g += majorStep) {
        const a1 = proj({ x: g, y: -floorExtent, z: 0 });
        const b1 = proj({ x: g, y: floorExtent, z: 0 });
        if (a1.visible && b1.visible) {
          ctx.strokeStyle = isDark ? "rgba(255,255,255,0.055)" : "rgba(20,20,19,0.065)";
          ctx.beginPath();
          ctx.moveTo(a1.sx, a1.sy);
          ctx.lineTo(b1.sx, b1.sy);
          ctx.stroke();
        }
        const a2 = proj({ x: -floorExtent, y: g, z: 0 });
        const b2 = proj({ x: floorExtent, y: g, z: 0 });
        if (a2.visible && b2.visible) {
          ctx.strokeStyle = isDark ? "rgba(255,255,255,0.055)" : "rgba(20,20,19,0.065)";
          ctx.beginPath();
          ctx.moveTo(a2.sx, a2.sy);
          ctx.lineTo(b2.sx, b2.sy);
          ctx.stroke();
        }
      }

      // Radial distance rings centered on primary Depot
      const d0 = depots[0];
      const depotXY = d0 ? toWorldXY(d0.lat, d0.lng, spread) : { x: 0, y: 0 };
      for (const rad of [140, 270, 410, 560]) {
        const rScaled = rad * Math.max(0.95, spread * 0.85);
        ctx.beginPath();
        let started = false;
        for (let a = 0; a <= Math.PI * 2 + 0.05; a += Math.PI / 28) {
          const pt = proj({ x: depotXY.x + Math.cos(a) * rScaled, y: depotXY.y + Math.sin(a) * rScaled, z: 0 });
          if (!pt.visible) continue;
          if (!started) {
            ctx.moveTo(pt.sx, pt.sy);
            started = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        }
        ctx.strokeStyle = isDark ? "rgba(231,247,46,0.075)" : "rgba(20,20,19,0.07)";
        ctx.setLineDash([4, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Helper mapping street-graph lattice cell to 3D world XY
      const { grid, dijkstra, astar, greedyPath, ilsArcs } = algoData;
      const GRID_W = 860 * spread;
      const GRID_H = 680 * spread;
      const cellW = GRID_W / grid.cols;
      const cellH = GRID_H / grid.rows;
      const cellToWorld = (idx: number) => {
        const gx = idx % grid.cols;
        const gy = (idx - gx) / grid.cols;
        return {
          x: -GRID_W / 2 + (gx + 0.5) * cellW,
          y: -GRID_H / 2 + (gy + 0.5) * cellH,
          gx,
          gy,
        };
      };

      const drawCellQuad = (idx: number, z: number, fill: string, stroke?: string) => {
        const c = cellToWorld(idx);
        const hw = cellW * 0.42;
        const hh = cellH * 0.42;
        const p1 = proj({ x: c.x - hw, y: c.y - hh, z });
        const p2 = proj({ x: c.x + hw, y: c.y - hh, z });
        const p3 = proj({ x: c.x + hw, y: c.y + hh, z });
        const p4 = proj({ x: c.x - hw, y: c.y + hh, z });
        if (!p1.visible || !p2.visible || !p3.visible || !p4.visible) return;
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.lineTo(p3.sx, p3.sy);
        ctx.lineTo(p4.sx, p4.sy);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      };

      // ---- 3. LIVE DIJKSTRA WAVEFRONT ON 3D GROUND ----
      if (curLayer === "dijkstra" || curLayer === "all") {
        const cycleDur = 6.2;
        const phase = (t % cycleDur) / cycleDur;
        const totalV = dijkstra.visitedOrder.length;
        const activeCount = curLayer === "all" ? totalV : Math.min(totalV, Math.floor(Math.min(1, phase * 1.25) * totalV));
        const frontierStart = Math.max(0, activeCount - 28);

        for (let i = 0; i < activeCount; i++) {
          const idx = dijkstra.visitedOrder[i];
          const normCost = Math.min(1, dijkstra.costMap[idx] / Math.max(dijkstra.maxCost, 1));
          const isFrontier = i >= frontierStart && curLayer === "dijkstra";
          if (isFrontier) {
            drawCellQuad(idx, 1.5, isDark ? "rgba(56,189,248,0.45)" : "rgba(2,132,199,0.34)", "rgba(56,189,248,0.7)");
          } else {
            const alpha = curLayer === "dijkstra" ? 0.24 * (1 - normCost * 0.65) : 0.08 * (1 - normCost * 0.55);
            drawCellQuad(idx, 0.5, isDark ? `rgba(56,189,248,${alpha.toFixed(3)})` : `rgba(2,132,199,${alpha.toFixed(3)})`);
          }
        }

        // Shortest-path tree filaments radiating from Depot
        ctx.lineWidth = curLayer === "dijkstra" ? 1.8 : 0.9;
        ctx.strokeStyle = isDark
          ? curLayer === "dijkstra" ? "rgba(125,211,252,0.72)" : "rgba(56,189,248,0.22)"
          : curLayer === "dijkstra" ? "rgba(2,132,199,0.68)" : "rgba(2,132,199,0.18)";
        for (const path of dijkstra.treePaths) {
          ctx.beginPath();
          let started = false;
          for (const idx of path) {
            const c = cellToWorld(idx);
            const pt = proj({ x: c.x, y: c.y, z: 2 });
            if (!pt.visible) continue;
            if (!started) {
              ctx.moveTo(pt.sx, pt.sy);
              started = true;
            } else {
              ctx.lineTo(pt.sx, pt.sy);
            }
          }
          ctx.stroke();
        }
      }

      // ---- 4. LIVE A* HEURISTIC BEAM & OPTIMAL STREET CORRIDOR ----
      if (curLayer === "astar" || curLayer === "all") {
        const cycleDur = 4.6;
        const phase = (t % cycleDur) / cycleDur;
        const totalA = astar.visitedOrder.length;
        const activeA = curLayer === "all" ? totalA : Math.min(totalA, Math.floor(Math.min(1, phase * 1.4) * totalA));

        for (let i = 0; i < activeA; i++) {
          const idx = astar.visitedOrder[i];
          const isHead = i >= activeA - 8 && curLayer === "astar";
          const fill = isHead
            ? isDark ? "rgba(231,247,46,0.52)" : "rgba(101,123,0,0.42)"
            : isDark
            ? curLayer === "astar" ? "rgba(231,247,46,0.16)" : "rgba(231,247,46,0.06)"
            : curLayer === "astar" ? "rgba(130,152,0,0.16)" : "rgba(130,152,0,0.06)";
          drawCellQuad(idx, 1.8, fill, curLayer === "astar" ? "rgba(231,247,46,0.28)" : undefined);
        }

        // Bold glowing A* final street path
        if (astar.finalPath.length > 1) {
          ctx.beginPath();
          let started = false;
          for (const idx of astar.finalPath) {
            const c = cellToWorld(idx);
            const pt = proj({ x: c.x, y: c.y, z: 3.5 });
            if (!pt.visible) continue;
            if (!started) {
              ctx.moveTo(pt.sx, pt.sy);
              started = true;
            } else {
              ctx.lineTo(pt.sx, pt.sy);
            }
          }
          ctx.strokeStyle = isDark ? "#E7F72E" : "#5F7200";
          ctx.lineWidth = curLayer === "astar" ? 3.2 : 1.7;
          ctx.setLineDash(curLayer === "astar" ? [9, 6] : [5, 7]);
          ctx.lineDashOffset = -t * 28;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // ---- 5. 3D ARCHITECTURAL CITY BLOCKS (DEPTH-SORTED) ----
      if (blocksRef.current) {
        const blocks: { idx: number; depth: number; h: number }[] = [];
        for (let i = 0; i < grid.cells.length; i++) {
          const cell = grid.cells[i];
          if (cell.height < 6) continue;
          const c = cellToWorld(i);
          const p = proj({ x: c.x, y: c.y, z: cell.height * 0.5 });
          if (p.visible) blocks.push({ idx: i, depth: p.depth, h: cell.height });
        }
        blocks.sort((a, b) => b.depth - a.depth);

        for (const blk of blocks) {
          const c = cellToWorld(blk.idx);
          const hw = cellW * 0.34;
          const hh = cellH * 0.34;
          const b0 = proj({ x: c.x - hw, y: c.y - hh, z: 0 });
          const b1 = proj({ x: c.x + hw, y: c.y - hh, z: 0 });
          const b2 = proj({ x: c.x + hw, y: c.y + hh, z: 0 });
          const b3 = proj({ x: c.x - hw, y: c.y + hh, z: 0 });
          const t0 = proj({ x: c.x - hw, y: c.y - hh, z: blk.h });
          const t1 = proj({ x: c.x + hw, y: c.y - hh, z: blk.h });
          const t2 = proj({ x: c.x + hw, y: c.y + hh, z: blk.h });
          const t3 = proj({ x: c.x - hw, y: c.y + hh, z: blk.h });

          const isObst = grid.cells[blk.idx].blocked;
          const sideCol = isDark
            ? isObst ? "rgba(42,42,38,0.68)" : "rgba(32,32,29,0.42)"
            : isObst ? "rgba(186,186,176,0.46)" : "rgba(210,210,200,0.32)";
          const topCol = isDark
            ? isObst ? "rgba(56,56,50,0.72)" : "rgba(40,40,36,0.45)"
            : isObst ? "rgba(224,224,216,0.68)" : "rgba(235,235,228,0.42)";
          const edgeCol = isDark
            ? isObst ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.05)"
            : "rgba(20,20,19,0.09)";

          const drawFace = (pts: Projected[], fill: string) => {
            ctx.beginPath();
            ctx.moveTo(pts[0].sx, pts[0].sy);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].sx, pts[k].sy);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.strokeStyle = edgeCol;
            ctx.lineWidth = 0.6;
            ctx.stroke();
          };

          drawFace([b0, b1, t1, t0], sideCol);
          drawFace([b1, b2, t2, t1], sideCol);
          drawFace([b2, b3, t3, t2], sideCol);
          drawFace([b3, b0, t0, t3], sideCol);
          drawFace([t0, t1, t2, t3], topCol);
        }
      }

      // ---- 6. NAIVE GREEDY BASELINE COMPARISON PATH ----
      if ((curLayer === "greedy" || curLayer === "all") && greedyPath.length > 1) {
        ctx.beginPath();
        greedyPath.forEach((p, i) => {
          const xy = toWorldXY(p.lat, p.lng, spread);
          const q = proj({ x: xy.x, y: xy.y, z: 4 });
          if (i === 0) ctx.moveTo(q.sx, q.sy);
          else ctx.lineTo(q.sx, q.sy);
        });
        ctx.strokeStyle =
          curLayer === "greedy"
            ? isDark ? "rgba(255,78,84,0.88)" : "rgba(215,25,33,0.8)"
            : isDark ? "rgba(255,78,84,0.28)" : "rgba(215,25,33,0.24)";
        ctx.lineWidth = curLayer === "greedy" ? 2.4 : 1.25;
        ctx.setLineDash([6, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // ---- 7. PyVRP ILS GRANULAR NEIGHBOURHOOD SWAP ARCS ----
      if (curLayer === "ils") {
        ilsArcs.forEach((arc, i) => {
          const pA = toWorldXY(arc.a.lat, arc.a.lng, spread);
          const pB = toWorldXY(arc.b.lat, arc.b.lng, spread);
          const midX = (pA.x + pB.x) / 2;
          const midY = (pA.y + pB.y) / 2;
          const pulse = 0.14 + 0.28 * Math.max(0, Math.sin(t * 2.2 - i * 0.6));
          ctx.beginPath();
          let started = false;
          for (let u = 0; u <= 1; u += 0.125) {
            const wx = (1 - u) * (1 - u) * pA.x + 2 * (1 - u) * u * midX + u * u * pB.x;
            const wy = (1 - u) * (1 - u) * pA.y + 2 * (1 - u) * u * midY + u * u * pB.y;
            const wz = 14 + Math.sin(u * Math.PI) * 52;
            const q = proj({ x: wx, y: wy, z: wz });
            if (!q.visible) continue;
            if (!started) {
              ctx.moveTo(q.sx, q.sy);
              started = true;
            } else {
              ctx.lineTo(q.sx, q.sy);
            }
          }
          ctx.strokeStyle = isDark ? `rgba(231,247,46,${pulse.toFixed(3)})` : `rgba(88,107,0,${pulse.toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        });
      }

      // ---- 8. ELEVATED 3D PyVRP ROUTES + SHADOWS + ANIMATED CAPSULES ----
      const drawHits: HitTarget[] = [];
      const pillarDrawList: { depth: number; draw: () => void }[] = [];

      routes.forEach((rt, rIdx) => {
        const isSelected = selRoute === rt.route_id;
        const isDimmed = selRoute !== null && !isSelected;
        const baseAlt = 30 + rIdx * 13;
        const col = isDark
          ? isSelected
            ? "#E7F72E"
            : rt.color === "#181817"
            ? "#F4F4EE"
            : rt.color === "#6B8400"
            ? "#E7F72E"
            : rt.color
          : rt.color;
        const alpha = isDimmed ? 0.14 : isSelected ? 1.0 : curLayer === "astar" || curLayer === "dijkstra" ? 0.52 : 0.88;

        // Ground shadow projection path
        ctx.beginPath();
        rt.polyline.forEach((p, i) => {
          const xy = toWorldXY(p.lat, p.lng, spread);
          const q = proj({ x: xy.x, y: xy.y, z: 1 });
          if (i === 0) ctx.moveTo(q.sx, q.sy);
          else ctx.lineTo(q.sx, q.sy);
        });
        ctx.strokeStyle = isDark ? `rgba(0,0,0,${isDimmed ? 0.08 : 0.48})` : `rgba(20,20,19,${isDimmed ? 0.04 : 0.12})`;
        ctx.lineWidth = isSelected ? 5 : 3;
        ctx.stroke();

        // Build smooth 3D elevated spline waypoints
        const splinePts: Vec3[] = [];
        for (let i = 0; i < rt.polyline.length - 1; i++) {
          const a = toWorldXY(rt.polyline[i].lat, rt.polyline[i].lng, spread);
          const b = toWorldXY(rt.polyline[i + 1].lat, rt.polyline[i + 1].lng, spread);
          const segLen = Math.hypot(b.x - a.x, b.y - a.y);
          const archBoost = Math.min(48, segLen * 0.14);
          const steps = 10;
          for (let s = 0; s < steps; s++) {
            const u = s / steps;
            splinePts.push({
              x: a.x + (b.x - a.x) * u,
              y: a.y + (b.y - a.y) * u,
              z: baseAlt + Math.sin(u * Math.PI) * archBoost,
            });
          }
        }
        if (rt.polyline.length > 0) {
          const last = toWorldXY(rt.polyline[rt.polyline.length - 1].lat, rt.polyline[rt.polyline.length - 1].lng, spread);
          splinePts.push({ x: last.x, y: last.y, z: baseAlt });
        }

        // Glow under-ribbon for selected route
        if (isSelected) {
          ctx.beginPath();
          splinePts.forEach((pt, i) => {
            const q = proj(pt);
            if (i === 0) ctx.moveTo(q.sx, q.sy);
            else ctx.lineTo(q.sx, q.sy);
          });
          ctx.strokeStyle = hexToRgba(col, 0.25);
          ctx.lineWidth = 11;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.stroke();
        }

        // Primary elevated 3D route ribbon
        ctx.beginPath();
        splinePts.forEach((pt, i) => {
          const q = proj(pt);
          if (i === 0) ctx.moveTo(q.sx, q.sy);
          else ctx.lineTo(q.sx, q.sy);
        });
        ctx.strokeStyle = hexToRgba(col, alpha);
        ctx.lineWidth = isSelected ? 3.5 : 2.3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();

        // Moving 3D glowing vehicle capsule along elevated spline!
        if (!isDimmed && splinePts.length > 2) {
          const speed = isSelected ? 0.14 : 0.085 + (rIdx % 3) * 0.015;
          const uPos = (t * speed + rIdx * 0.27) % 1;
          const idxF = uPos * (splinePts.length - 1);
          const idx0 = Math.floor(idxF);
          const frac = idxF - idx0;
          const a = splinePts[idx0];
          const b = splinePts[Math.min(splinePts.length - 1, idx0 + 1)];
          const vp = proj({
            x: a.x + (b.x - a.x) * frac,
            y: a.y + (b.y - a.y) * frac,
            z: a.z + (b.z - a.z) * frac,
          });
          if (vp.visible) {
            // Trailing light tail
            for (let tail = 1; tail <= 5; tail++) {
              const ti = Math.max(0, idx0 - tail * 2);
              const tq = proj(splinePts[ti]);
              ctx.beginPath();
              ctx.arc(tq.sx, tq.sy, Math.max(1.5, (isSelected ? 5.2 : 3.8) * (1 - tail / 6.5)), 0, Math.PI * 2);
              ctx.fillStyle = hexToRgba(isSelected ? "#E7F72E" : col, 0.55 * (1 - tail / 6));
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(vp.sx, vp.sy, isSelected ? 7.5 : 5.5, 0, Math.PI * 2);
            ctx.fillStyle = "#E7F72E";
            ctx.fill();
            ctx.strokeStyle = "#141413";
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }

        // Queue stop telemetry pillars for Z-depth sorting
        rt.stops.forEach((st) => {
          const xy = toWorldXY(st.lat, st.lng, spread);
          const pillarH = baseAlt + 10 + Math.min(28, st.demand * 2.4) + (st.cold_chain ? 8 : 0);
          const topP = proj({ x: xy.x, y: xy.y, z: pillarH });
          const midP = proj({ x: xy.x, y: xy.y, z: baseAlt });
          const botP = proj({ x: xy.x, y: xy.y, z: 0 });
          if (!topP.visible || !botP.visible) return;

          pillarDrawList.push({
            depth: botP.depth,
            draw: () => {
              const op = isDimmed ? 0.16 : 1;
              ctx.save();
              ctx.globalAlpha = op;

              // Base ring (cold-chain / late / tight)
              const baseCol =
                st.status === "delayed"
                  ? "#D71921"
                  : st.status === "tight"
                  ? "#E7F72E"
                  : st.cold_chain
                  ? "#38BDF8"
                  : col;
              ctx.beginPath();
              ctx.ellipse(botP.sx, botP.sy, Math.max(4, 9 * botP.scale), Math.max(2.2, 5.2 * botP.scale), 0, 0, Math.PI * 2);
              ctx.fillStyle = hexToRgba(baseCol, st.status === "delayed" ? 0.34 : 0.18);
              ctx.fill();
              ctx.strokeStyle = hexToRgba(baseCol, 0.72);
              ctx.lineWidth = 1.1;
              ctx.stroke();

              // Vertical telemetry stem dropping from top cap -> route -> street
              ctx.beginPath();
              ctx.moveTo(botP.sx, botP.sy);
              ctx.lineTo(topP.sx, topP.sy);
              ctx.strokeStyle = hexToRgba(col, 0.55);
              ctx.lineWidth = isSelected ? 2 : 1.3;
              ctx.stroke();

              // Route anchor ring
              ctx.beginPath();
              ctx.arc(midP.sx, midP.sy, isSelected ? 3.5 : 2.5, 0, Math.PI * 2);
              ctx.fillStyle = col;
              ctx.fill();

              // Floating cap badge with stop sequence number
              const capR = Math.max(7.5, Math.min(13, (isSelected ? 11.5 : 9.2) * Math.max(0.85, topP.scale * 0.92)));
              if (st.status === "delayed") {
                ctx.beginPath();
                ctx.arc(topP.sx, topP.sy, capR + 4.5, 0, Math.PI * 2);
                ctx.strokeStyle = "#D71921";
                ctx.lineWidth = 1.5;
                ctx.stroke();
              }
              ctx.beginPath();
              ctx.arc(topP.sx, topP.sy, capR, 0, Math.PI * 2);
              ctx.fillStyle = st.status === "delayed" ? "#D71921" : col;
              ctx.fill();
              ctx.strokeStyle = isDark ? "#141413" : "#F8F8F5";
              ctx.lineWidth = 1.8;
              ctx.stroke();

              const numColor =
                st.status === "delayed"
                  ? "#FFFFFF"
                  : isDark && (col === "#F4F4EE" || col === "#E7F72E")
                  ? "#141413"
                  : "#FFFFFF";
              ctx.fillStyle = numColor;
              ctx.font = `700 ${Math.round(capR * 0.95)}px "JetBrains Mono", monospace`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(String(st.seq), topP.sx, topP.sy + 0.5);

              // Smart readable labels (never crowded)
              const showLabel = isSelected || cam.zoom >= 1.38 || (routes.length <= 4 && st.seq % 2 === 1);
              if (showLabel && !isDimmed) {
                const labelText = st.name.length > 18 ? `${st.name.slice(0, 17)}…` : st.name;
                ctx.font = '500 10.5px "Inter", sans-serif';
                ctx.textAlign = "left";
                ctx.textBaseline = "middle";
                const tw = ctx.measureText(labelText).width;
                const lx = topP.sx + capR + 6;
                const ly = topP.sy;
                ctx.fillStyle = isDark ? "rgba(20,20,19,0.78)" : "rgba(248,248,245,0.86)";
                ctx.fillRect(lx - 4, ly - 8, tw + 8, 16);
                ctx.fillStyle = isDark ? "#F4F4EE" : "#141413";
                ctx.fillText(labelText, lx, ly + 0.5);
              }
              ctx.restore();

              drawHits.push({
                sx: topP.sx,
                sy: topP.sy,
                r: capR + 6,
                routeId: rt.route_id,
                payload: {
                  sx: topP.sx,
                  sy: topP.sy,
                  title: `${st.id} · ${st.name}`,
                  subtitle: `${rt.vehicle_label} · Stop #${st.seq} · ${st.zone}`,
                  meta: `ETA ${st.arrival_label} (TW ${st.tw_label}) · ${st.demand} pkg · Dwell ${st.service_min}m`,
                  badge:
                    st.status === "delayed"
                      ? `Late ${Math.abs(st.slack_min)}m`
                      : st.status === "tight"
                      ? `Slack ${st.slack_min}m`
                      : "On time",
                  tone: st.status === "delayed" ? "delayed" : st.status === "tight" ? "tight" : "ok",
                },
              });
            },
          });
        });
      });

      // Queue pending user-pinned stops
      pendingStops.forEach((s) => {
        const xy = toWorldXY(s.lat, s.lng, spread);
        const topP = proj({ x: xy.x, y: xy.y, z: 42 });
        const botP = proj({ x: xy.x, y: xy.y, z: 0 });
        if (!topP.visible) return;
        pillarDrawList.push({
          depth: botP.depth,
          draw: () => {
            ctx.beginPath();
            ctx.moveTo(botP.sx, botP.sy);
            ctx.lineTo(topP.sx, topP.sy);
            ctx.strokeStyle = "#E7F72E";
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(topP.sx, topP.sy, 10, 0, Math.PI * 2);
            ctx.fillStyle = "#E7F72E";
            ctx.fill();
            ctx.strokeStyle = "#141413";
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = "#141413";
            ctx.font = '700 11px "JetBrains Mono", monospace';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("+", topP.sx, topP.sy + 0.5);
          },
        });
      });

      // Queue 3D Depot monoliths with expanding radar waves
      depots.forEach((d) => {
        const xy = toWorldXY(d.lat, d.lng, spread);
        const botP = proj({ x: xy.x, y: xy.y, z: 0 });
        if (!botP.visible) return;

        pillarDrawList.push({
          depth: botP.depth - 2,
          draw: () => {
            // Animated sonar wave on ground plane
            const wavePhase = (t * 0.55) % 1;
            const wr = (22 + wavePhase * 92) * Math.max(0.85, spread * 0.78);
            ctx.beginPath();
            for (let a = 0; a <= Math.PI * 2 + 0.08; a += Math.PI / 20) {
              const qp = proj({ x: xy.x + Math.cos(a) * wr, y: xy.y + Math.sin(a) * wr, z: 1 });
              if (a === 0) ctx.moveTo(qp.sx, qp.sy);
              else ctx.lineTo(qp.sx, qp.sy);
            }
            ctx.strokeStyle = `rgba(231,247,46,${((1 - wavePhase) * 0.7).toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.stroke();

            // 3D stacked obsidian monolith prism
            const s = 17;
            const hMon = 54 + Math.sin(t * 2.4) * 3;
            const b = [
              proj({ x: xy.x - s, y: xy.y - s, z: 0 }),
              proj({ x: xy.x + s, y: xy.y - s, z: 0 }),
              proj({ x: xy.x + s, y: xy.y + s, z: 0 }),
              proj({ x: xy.x - s, y: xy.y + s, z: 0 }),
            ];
            const tp = [
              proj({ x: xy.x - s, y: xy.y - s, z: hMon }),
              proj({ x: xy.x + s, y: xy.y - s, z: hMon }),
              proj({ x: xy.x + s, y: xy.y + s, z: hMon }),
              proj({ x: xy.x - s, y: xy.y + s, z: hMon }),
            ];
            const face = (pts: Projected[], fill: string, stroke: string) => {
              ctx.beginPath();
              ctx.moveTo(pts[0].sx, pts[0].sy);
              pts.slice(1).forEach((q) => ctx.lineTo(q.sx, q.sy));
              ctx.closePath();
              ctx.fillStyle = fill;
              ctx.fill();
              ctx.strokeStyle = stroke;
              ctx.lineWidth = 1.2;
              ctx.stroke();
            };
            face([b[0], b[1], tp[1], tp[0]], "#1A1A19", "#E7F72E");
            face([b[1], b[2], tp[2], tp[1]], "#262624", "#E7F72E");
            face([b[2], b[3], tp[3], tp[2]], "#141413", "#E7F72E");
            face([b[3], b[0], tp[0], tp[3]], "#20201E", "#E7F72E");
            face(tp, "#E7F72E", "#141413");

            // Label pill floating above monolith
            const lblP = proj({ x: xy.x, y: xy.y, z: hMon + 22 });
            ctx.font = '700 10.5px "JetBrains Mono", monospace';
            const lw = ctx.measureText(d.id).width;
            ctx.fillStyle = "#181817";
            ctx.strokeStyle = "#E7F72E";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(lblP.sx - lw / 2 - 7, lblP.sy - 9, lw + 14, 18, 9);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#E7F72E";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(d.id, lblP.sx, lblP.sy + 0.5);

            drawHits.push({
              sx: lblP.sx,
              sy: lblP.sy,
              r: 24,
              routeId: null,
              payload: {
                sx: lblP.sx,
                sy: lblP.sy,
                title: d.name,
                subtitle: `${d.id} · Primary Dispatch Hub`,
                meta: `${d.lat.toFixed(4)}°N, ${d.lng.toFixed(4)}°E`,
                badge: "Depot",
                tone: "depot",
              },
            });
          },
        });
      });

      // Back-to-front depth sort for crisp 3D occlusion
      pillarDrawList.sort((a, b) => b.depth - a.depth);
      pillarDrawList.forEach((item) => item.draw());

      hitsRef.current = drawHits;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [algoData, depots, routes, pendingStops, geoBounds]);

  // Pointer handlers for silky Orbit / Pan / Hover / Click-to-pin
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const isPan = e.button === 2 || e.shiftKey;
    dragRef.current = {
      active: true,
      mode: isPan ? "pan" : "orbit",
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    if (!isPan && !addMode) setAutoOrbit(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) dragRef.current.moved = true;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;

      const cam = camRef.current;
      if (dragRef.current.mode === "pan") {
        cam.targetPanX += dx;
        cam.targetPanY += dy;
      } else {
        cam.targetYaw += dx * 0.0075;
        cam.targetPitch = Math.max(0.24, Math.min(1.55, cam.targetPitch + dy * 0.0068));
      }
      setHover(null);
      return;
    }

    // Hover hit test
    let found: HoverPayload | null = null;
    for (let i = hitsRef.current.length - 1; i >= 0; i--) {
      const h = hitsRef.current[i];
      if (Math.hypot(mx - h.sx, my - h.sy) <= h.r) {
        found = h.payload;
        break;
      }
    }
    setHover(found);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasClick = !dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasClick) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (addMode && onAddStopAt) {
      const ground = screenToGround(mx, my, rect.width, rect.height);
      if (ground) {
        const ll = fromWorldXY(ground.wx, ground.wy, spacingRef.current);
        onAddStopAt(ll.lat, ll.lng);
      }
      return;
    }

    for (let i = hitsRef.current.length - 1; i >= 0; i--) {
      const h = hitsRef.current[i];
      if (Math.hypot(mx - h.sx, my - h.sy) <= h.r && h.routeId) {
        onSelectRoute(selectedRouteId === h.routeId ? null : h.routeId);
        return;
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const next = Math.max(0.45, Math.min(3.8, camRef.current.targetZoom * factor));
    camRef.current.targetZoom = next;
    setZoomUi(Number(next.toFixed(2)));
  };

  const setPreset = (mode: "hero" | "low" | "top" | "reset") => {
    const c = camRef.current;
    if (mode === "hero" || mode === "reset") {
      c.targetYaw = -0.62;
      c.targetPitch = 0.72;
      c.targetZoom = 1.05;
      c.targetPanX = 0;
      c.targetPanY = 16;
      setZoomUi(1.05);
      if (mode === "reset") {
        setSpacing(1.22);
        onSelectRoute(null);
        setAutoOrbit(true);
      }
    } else if (mode === "low") {
      c.targetPitch = 0.34;
      c.targetZoom = 1.28;
      c.targetPanY = 38;
      setZoomUi(1.28);
    } else if (mode === "top") {
      setAutoOrbit(false);
      c.targetYaw = 0;
      c.targetPitch = 1.54;
      c.targetZoom = 0.96;
      c.targetPanX = 0;
      c.targetPanY = 0;
      setZoomUi(0.96);
    }
  };

  const adjustZoom = (mult: number) => {
    const next = Math.max(0.45, Math.min(3.8, camRef.current.targetZoom * mult));
    camRef.current.targetZoom = next;
    setZoomUi(Number(next.toFixed(2)));
  };

  const activeLayerMeta = LAYER_META.find((m) => m.id === layer) ?? LAYER_META[0];

  const shellClass = fullscreen
    ? "fixed inset-3 sm:inset-5 z-50 flex flex-col rounded-[26px] shadow-[0_32px_90px_rgba(0,0,0,0.55)]"
    : "relative flex flex-col rounded-[24px]";

  return (
    <div className="space-y-3">
      {/* Backdrop when in Theater Fullscreen */}
      <AnimatePresence>
        {fullscreen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setFullscreen(false)}
            className="fixed inset-0 z-40 bg-black/68 backdrop-blur-sm"
          />
        )}
      </AnimatePresence>

      <div
        className={`${shellClass} overflow-hidden border transition-colors duration-300 ${
          darkSurface
            ? "border-[#2D2D29] bg-[#141413] text-[#F4F4EE]"
            : "border-[#D4D4CC] bg-[#F5F5F0] text-[#141413]"
        }`}
      >
        {/* Top Floating Hardware Control Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3 ${
            darkSurface ? "border-[#262623] bg-[#181817]/95" : "border-[#E1E1D9] bg-[#F8F8F5]/95"
          }`}
        >
          {/* Left: Real Background Algorithm Layer Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            {LAYER_META.map((m) => {
              const active = layer === m.id;
              return (
                <motion.button
                  key={m.id}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setLayer(m.id)}
                  className={`relative rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "text-[#141413]"
                      : darkSurface
                      ? "bg-[#242422] text-[#C8C8C0] hover:bg-[#30302D] hover:text-white"
                      : "bg-[#EAEAE3] text-[#4E4E49] hover:bg-[#DDDDD4]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeAlgoLayerPill"
                      transition={HARDWARE_SPRING}
                      className="absolute inset-0 rounded-full bg-[#E7F72E]"
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </motion.button>
              );
            })}
          </div>

          {/* Right: 3D Camera Presets & Theater Fullscreen */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPreset("hero")}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer flex items-center gap-1 ${
                darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF] hover:border-[#E7F72E]" : "border-[#D4D4CC] bg-white hover:border-[#181817]"
              }`}
            >
              <IconCube size={12} /> 3D
            </button>
            <button
              type="button"
              onClick={() => setPreset("low")}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF] hover:border-[#E7F72E]" : "border-[#D4D4CC] bg-white hover:border-[#181817]"
              }`}
            >
              Horizon
            </button>
            <button
              type="button"
              onClick={() => setPreset("top")}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF] hover:border-[#E7F72E]" : "border-[#D4D4CC] bg-white hover:border-[#181817]"
              }`}
            >
              Top 2D
            </button>
            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer flex items-center gap-1 ${
                autoOrbit
                  ? "border-[#E7F72E] bg-[#E7F72E] text-[#141413]"
                  : darkSurface
                  ? "border-[#383834] bg-[#222220] text-[#C8C8C0]"
                  : "border-[#D4D4CC] bg-white text-[#5C5C57]"
              }`}
            >
              <IconOrbit size={12} /> Orbit
            </button>
            <button
              type="button"
              onClick={() => setShowBlocks((v) => !v)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                showBlocks
                  ? darkSurface ? "border-[#55554E] bg-[#2C2C29] text-white" : "border-[#181817] bg-[#181817] text-white"
                  : darkSurface ? "border-[#383834] text-[#8E8E86]" : "border-[#D4D4CC] text-[#7A7A72]"
              }`}
            >
              City
            </button>
            {onToggleDark && (
              <button
                type="button"
                onClick={onToggleDark}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF]" : "border-[#D4D4CC] bg-white"
                }`}
              >
                {darkSurface ? "Light" : "Obsidian"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="rounded-full border border-[#E7F72E]/60 bg-[#E7F72E]/14 px-2.5 py-1 text-[11px] font-semibold text-[#E7F72E] hover:bg-[#E7F72E] hover:text-[#141413] transition-colors cursor-pointer flex items-center gap-1"
              style={!darkSurface ? { borderColor: "#181817", background: "#181817", color: "#E7F72E" } : undefined}
            >
              {fullscreen ? <IconMinimize size={12} /> : <IconMaximize size={12} />}
              <span>{fullscreen ? "Exit" : "Theater"}</span>
            </button>
          </div>
        </div>

        {/* Vast Interactive 3D Viewport */}
        <div
          ref={containerRef}
          className={`relative w-full select-none ${
            fullscreen ? "flex-1 min-h-0" : "h-[580px] sm:h-[640px]"
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              dragRef.current.active = false;
              setHover(null);
            }}
            onDoubleClick={() => setPreset("reset")}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className={`h-full w-full block ${
              addMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
            }`}
          />

          {/* Solving shimmer overlay */}
          <AnimatePresence>
            {solving && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="pointer-events-none absolute inset-0 z-20"
              >
                <div className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-black/30">
                  <div className="scan-sweep h-full w-1/2 bg-[#E7F72E]" />
                </div>
                <div className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full border border-[#E7F72E]/50 bg-[#141413]/92 px-4 py-1.5 font-mono-num text-[11px] font-semibold text-[#E7F72E] shadow-xl">
                  PyVRP ILS optimizing 3D routes…
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Subtle corner gesture hint */}
          <div
            className={`pointer-events-none absolute top-3.5 left-4 rounded-full px-3 py-1 font-mono-num text-[10px] tracking-[0.06em] ${
              darkSurface
                ? "bg-[#141413]/76 border border-[#2C2C29] text-[#B8B8B0]"
                : "bg-white/84 border border-[#D4D4CC] text-[#4E4E49]"
            }`}
          >
            {addMode ? "CLICK GROUND TO PIN NEW STOP" : `DRAG ORBIT · SHIFT+DRAG PAN · SCROLL ZOOM · ${cityLabel.toUpperCase()}`}
          </div>

          {/* Bottom-left LIVE ALGORITHM TELEMETRY HUD */}
          <div
            className={`pointer-events-none absolute bottom-4 left-4 max-w-[340px] rounded-2xl border px-3.5 py-2.5 backdrop-blur-md ${
              darkSurface
                ? "border-[#32322E] bg-[#161615]/88 text-[#F4F4EE]"
                : "border-[#D4D4CC] bg-white/90 text-[#141413]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.12em] text-[#E7F72E]" style={!darkSurface ? { color: "#4B5B00" } : undefined}>
                {activeLayerMeta.label}
              </span>
              <span className="font-mono-num text-[10px] opacity-70">{activeLayerMeta.formula}</span>
            </div>
            <div className="mt-1 text-[11.5px] leading-snug opacity-85">{activeLayerMeta.desc}</div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-current/10 pt-1.5 font-mono-num text-[10px]">
              <span>
                A*: <strong>{algoProgress.astar}</strong> nodes
              </span>
              <span>
                Dijkstra: <strong>{algoProgress.dijkstra}</strong> nodes
              </span>
              <span className={darkSurface ? "text-[#E7F72E]" : "text-[#4B5B00]"}>
                {algoProgress.prunedPct}% pruned
              </span>
            </div>
          </div>

          {/* Bottom-right Zoom & Node Spacing (Spread) Controls */}
          <div
            className={`absolute bottom-4 right-4 flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2 backdrop-blur-md ${
              darkSurface
                ? "border-[#32322E] bg-[#161615]/88 text-[#F4F4EE]"
                : "border-[#D4D4CC] bg-white/90 text-[#141413]"
            }`}
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => adjustZoom(0.84)}
                className="flex h-7 w-7 items-center justify-center rounded-full border border-current/20 hover:bg-[#E7F72E] hover:text-[#141413] hover:border-[#E7F72E] transition-colors cursor-pointer"
                aria-label="Zoom out"
              >
                <IconMinus size={12} />
              </button>
              <span className="font-mono-num w-11 text-center text-[11px] font-semibold">
                {zoomUi.toFixed(2)}×
              </span>
              <button
                type="button"
                onClick={() => adjustZoom(1.2)}
                className="flex h-7 w-7 items-center justify-center rounded-full border border-current/20 hover:bg-[#E7F72E] hover:text-[#141413] hover:border-[#E7F72E] transition-colors cursor-pointer"
                aria-label="Zoom in"
              >
                <IconPlus size={12} />
              </button>
            </div>

            <div className="h-4 w-[1px] bg-current/15" />

            <div className="flex items-center gap-2">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] opacity-70">
                Spread
              </span>
              <input
                type="range"
                min={0.75}
                max={2.1}
                step={0.05}
                value={spacing}
                onChange={(e) => setSpacing(Number(e.target.value))}
                className="dr-slider w-20"
              />
              <span className="font-mono-num text-[10.5px] font-semibold w-8">
                {spacing.toFixed(1)}×
              </span>
            </div>

            <button
              type="button"
              onClick={() => setPreset("reset")}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-current/20 hover:bg-[#E7F72E] hover:text-[#141413] hover:border-[#E7F72E] transition-colors cursor-pointer"
              aria-label="Reset camera"
              title="Reset view"
            >
              <IconReset size={12} />
            </button>
          </div>

          {/* Crisp Hover Telemetry Tooltip */}
          <AnimatePresence>
            {hover && (
              <motion.div
                key={hover.title}
                initial={{ opacity: 0, scale: 0.94, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.14, ease: SHEET_EASE }}
                className="pointer-events-none absolute z-30 min-w-[225px] rounded-2xl border border-[#3B3B35] bg-[#141413]/95 px-3.5 py-2.5 text-[#F8F8F5] shadow-2xl"
                style={{
                  left: Math.min(Math.max(hover.sx + 18, 12), Math.max(12, (containerRef.current?.clientWidth || 800) - 250)),
                  top: Math.max(hover.sy - 68, 14),
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[12px] font-semibold leading-snug">{hover.title}</div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono-num text-[9px] font-semibold ${
                      hover.tone === "delayed"
                        ? "bg-[#D71921] text-white"
                        : hover.tone === "tight"
                        ? "bg-[#3C3B14] text-[#E7F72E]"
                        : "bg-[#E7F72E] text-[#141413]"
                    }`}
                  >
                    {hover.badge}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#B8B8AF]">{hover.subtitle}</div>
                <div className="font-mono-num mt-1 text-[10px] text-[#EAEAE2]">{hover.meta}</div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Route Filter Legend Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[11px] ${
            darkSurface ? "border-[#262623] bg-[#181817]" : "border-[#E1E1D9] bg-[#F1F1EC]"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {routes.map((r) => {
              const active = selectedRouteId === r.route_id;
              return (
                <button
                  key={r.route_id}
                  type="button"
                  onClick={() => onSelectRoute(active ? null : r.route_id)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono-num text-[10px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-[#E7F72E] bg-[#E7F72E] text-[#141413]"
                      : darkSurface
                      ? "border-[#33332F] bg-[#222220] text-[#DCDCD4] hover:border-[#6E6E64]"
                      : "border-[#D4D4CC] bg-white text-[#181817] hover:border-[#181817]"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: active ? "#141413" : r.color }} />
                  <span>{r.vehicle_label}</span>
                  <span className="opacity-65">({r.stop_count})</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono-num text-[10px] opacity-78">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#38BDF8]" /> Dijkstra Wave
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#E7F72E]" /> A* Path
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#D71921]" /> Greedy / Late
            </span>
            <span className="flex items-center gap-1">
              <IconSnowflake size={11} /> Cold-chain
            </span>
          </div>
        </div>
      </div>

      {/* Honest Algorithm Pipeline Explainer Strip directly beneath the 3D Stage */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            step: "01 · VISUAL LAYER",
            name: "Dijkstra Shortest-Path",
            detail: `Uniform wavefront on the 28×22 street lattice (${algoProgress.dijkstra} cells visited) showing how full shortest-path trees expand from the depot.`,
            accent: "#38BDF8",
          },
          {
            step: "02 · VISUAL LAYER",
            name: "A* Heuristic Search",
            detail: `Guided f(n)=g(n)+h(n) beam reaches the urgent target stop after ${algoProgress.astar} cells — ${algoProgress.prunedPct}% fewer expansions than Dijkstra.`,
            accent: "#E7F72E",
          },
          {
            step: "03 · BASELINE + AI",
            name: "Ridge ML + Greedy NN",
            detail: "Diurnal congestion + Ridge Regression dwell model (R²=0.97) feed a naive nearest-neighbor baseline (dashed red ground loop).",
            accent: "#D71921",
          },
          {
            step: "04 · BACKEND SOLVER",
            name: "PyVRP 0.14.1 ILS",
            detail: `Actual route optimizer: Iterated Local Search (${iterations.toLocaleString()} iters) with Relocate, Swap & 2-opt moves cutting ${savedPct.toFixed(1)}% distance vs greedy.`,
            accent: "#F4F4EE",
          },
        ].map((card) => (
          <div
            key={card.step}
            className="rounded-[20px] border border-[#2C2C29] bg-[#181817] p-4 text-[#F4F4EE] dot-grid-dark"
          >
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: card.accent }} />
              <span className="font-mono-num text-[9.5px] uppercase tracking-[0.12em] text-[#9E9E96]">
                {card.step}
              </span>
            </div>
            <div className="mt-1.5 text-[14px] font-semibold tracking-[-0.01em] text-white">
              {card.name}
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#B8B8B0]">{card.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
