import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Depot, RoutePlan, RouteStop, StopInput } from "../types";
import {
  buildAlgorithmRace,
  buildGreedyPath,
  buildUrbanGrid,
  runAStar,
  runBFS,
  runBidirectionalAStar,
  runDFS,
  runDijkstra,
  runFloydWarshall,
  runGreedyBestFirst,
  type AlgoLayer,
  type RaceRow,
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
  externalLayer?: AlgoLayer;
  onChangeLayer?: (layer: AlgoLayer) => void;
}

interface Vec3 { x: number; y: number; z: number }
interface Projected { sx: number; sy: number; depth: number; scale: number; visible: boolean }
interface HoverPayload {
  sx: number; sy: number; title: string; subtitle: string; meta: string; badge: string;
  tone: "ok" | "tight" | "delayed" | "depot";
}
interface HitTarget { sx: number; sy: number; r: number; routeId: string | null; payload: HoverPayload }

export const LAYER_META: {
  id: AlgoLayer;
  label: string;
  formula: string;
  color: string;
  desc: string;
}[] = [
  { id: "all", label: "All Layers", formula: "A* + Dijkstra + ILS", color: "#E7F72E", desc: "Simultaneous 3D view: street-graph wavefronts under elevated PyVRP ILS routes." },
  { id: "ils", label: "PyVRP ILS", formula: "Relocate · Swap · 2-opt", color: "#F4F4EE", desc: "Actual backend solver: Iterated Local Search with granular neighbourhoods & adaptive penalties." },
  { id: "bi_astar", label: "Bi-A*", formula: "f_F + f_B meet", color: "#E7F72E", desc: "Bidirectional A*: forward Depot beam & backward Target beam collide mid-city." },
  { id: "astar", label: "A*", formula: "f(n)=g(n)+h(n)", color: "#C4D600", desc: "Guided heuristic shortest-path minimizing true weighted cost + distance to goal." },
  { id: "dijkstra", label: "Dijkstra", formula: "dist[v]≤dist[u]+w", color: "#38BDF8", desc: "Exhaustive uniform-cost wavefront computing exact shortest-path trees." },
  { id: "best_first", label: "Best-First", formula: "min h(n)", color: "#F59E0B", desc: "Greedy heuristic rocket: fast toward goal, may miss cheaper detours." },
  { id: "bfs", label: "BFS", formula: "FIFO Queue", color: "#A78BFA", desc: "Unweighted level-order rings: minimizes hop count, ignores road congestion." },
  { id: "dfs", label: "DFS", formula: "LIFO Stack", color: "#F43F5E", desc: "Deep corridor backtracking: illustrates non-optimal exploration paths." },
  { id: "floyd", label: "Floyd-Warshall", formula: "d[i][j]=min(d,d[i][k]+d[k][j])", color: "#2DD4BF", desc: "All-pairs shortest-path relaxation web & live distance matrix over key hubs." },
  { id: "greedy", label: "Greedy NN", formula: "arg min d(cur,next)", color: "#D71921", desc: "Naive nearest-neighbor VRP baseline contrasted against elevated PyVRP ribbons." },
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
  externalLayer,
  onChangeLayer,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [internalLayer, setInternalLayer] = useState<AlgoLayer>("all");
  const layer = externalLayer ?? internalLayer;
  const setLayer = (next: AlgoLayer) => {
    setInternalLayer(next);
    onChangeLayer?.(next);
  };

  const [autoOrbit, setAutoOrbit] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoomUi, setZoomUi] = useState(1.05);
  const [spacing, setSpacing] = useState(1.24);
  const [hover, setHover] = useState<HoverPayload | null>(null);
  const [showBlocks, setShowBlocks] = useState(true);
  const [showRace, setShowRace] = useState(true);

  const camRef = useRef({
    yaw: -0.62, pitch: 0.72, zoom: 1.05, panX: 0, panY: 16,
    targetYaw: -0.62, targetPitch: 0.72, targetZoom: 1.05, targetPanX: 0, targetPanY: 16,
  });
  const dragRef = useRef<{ active: boolean; mode: "orbit" | "pan"; lastX: number; lastY: number; moved: boolean }>({
    active: false, mode: "orbit", lastX: 0, lastY: 0, moved: false,
  });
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

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFullscreen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  const geoBounds = useMemo(() => {
    const pts: { lat: number; lng: number }[] = [];
    depots.forEach((d) => pts.push({ lat: d.lat, lng: d.lng }));
    routes.forEach((r) => r.stops.forEach((s) => pts.push({ lat: s.lat, lng: s.lng })));
    unassigned.forEach((u) => pts.push({ lat: u.lat, lng: u.lng }));
    pendingStops.forEach((p) => pts.push({ lat: p.lat, lng: p.lng }));
    if (pts.length === 0) return { cLat: 21.1458, cLng: 79.0882, span: 0.08, cosLat: 0.93 };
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
    const WORLD_SPAN = 560 * spread;
    return {
      x: (((lng - geoBounds.cLng) * geoBounds.cosLat) / geoBounds.span) * WORLD_SPAN,
      y: -((lat - geoBounds.cLat) / geoBounds.span) * WORLD_SPAN,
    };
  };

  const fromWorldXY = (wx: number, wy: number, spread = spacingRef.current) => {
    const WORLD_SPAN = 560 * spread;
    return {
      lat: Number((geoBounds.cLat - (wy / WORLD_SPAN) * geoBounds.span).toFixed(6)),
      lng: Number((geoBounds.cLng + ((wx / WORLD_SPAN) * geoBounds.span) / geoBounds.cosLat).toFixed(6)),
    };
  };

  const algoData = useMemo(() => {
    const cols = 28;
    const rows = 22;
    const GRID_W = 860;
    const GRID_H = 680;
    const toGrid = (lat: number, lng: number) => {
      const p = toWorldXY(lat, lng, 1.0);
      return {
        gx: Math.max(1, Math.min(cols - 2, Math.round(((p.x + GRID_W / 2) / GRID_W) * (cols - 1)))),
        gy: Math.max(1, Math.min(rows - 2, Math.round(((p.y + GRID_H / 2) / GRID_H) * (rows - 1)))),
      };
    };

    const d0 = depots[0];
    const startG = d0 ? toGrid(d0.lat, d0.lng) : { gx: 14, gy: 11 };
    const activeStops = selectedRouteId
      ? routes.find((r) => r.route_id === selectedRouteId)?.stops ?? []
      : routes.flatMap((r) => r.stops);
    let goalStop = activeStops[0];
    let bestDist = -1;
    for (const s of activeStops) {
      if (!d0) break;
      const dist = Math.hypot(s.lat - d0.lat, s.lng - d0.lng) * (s.cold_chain ? 1.35 : 1.0);
      if (dist > bestDist) { bestDist = dist; goalStop = s; }
    }
    const goalG = goalStop ? toGrid(goalStop.lat, goalStop.lng) : { gx: cols - 4, gy: 4 };
    const seedOff = runKey.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 97;
    const grid = buildUrbanGrid(cols, rows, startG.gx, startG.gy, goalG.gx, goalG.gy, seedOff);

    const keyTargets = routes
      .flatMap((r) => (r.stops.length ? [r.stops[r.stops.length - 1], r.stops[Math.floor(r.stops.length / 2)]] : []))
      .map((s) => { const g = toGrid(s.lat, s.lng); return g.gy * cols + g.gx; });

    const bfs = runBFS(grid);
    const dfs = runDFS(grid);
    const dijkstra = runDijkstra(grid, keyTargets);
    const bestFirst = runGreedyBestFirst(grid);
    const astar = runAStar(grid, grid.goalIdx);
    const biAstar = runBidirectionalAStar(grid);
    const floyd = runFloydWarshall(depots, routes);
    const greedyPath = buildGreedyPath(depots, routes);
    const race: RaceRow[] = buildAlgorithmRace(bfs, dfs, dijkstra, bestFirst, astar, biAstar);

    const allStops = routes.flatMap((r) => r.stops);
    const ilsArcs: { a: RouteStop; b: RouteStop }[] = [];
    for (let i = 0; i < allStops.length; i++) {
      const dists = allStops
        .map((s, j) => ({ j, d: Math.hypot(s.lat - allStops[i].lat, s.lng - allStops[i].lng) }))
        .filter((x) => x.j > i)
        .sort((x, y) => x.d - y.d)
        .slice(0, 2);
      for (const item of dists) ilsArcs.push({ a: allStops[i], b: allStops[item.j] });
    }

    return { grid, bfs, dfs, dijkstra, bestFirst, astar, biAstar, floyd, greedyPath, ilsArcs, race, goalStop };
  }, [depots, routes, selectedRouteId, runKey, geoBounds]);

  useEffect(() => { solveTimeRef.current = 0; }, [layer, runKey, selectedRouteId]);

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
      const x1 = p.x * cy - p.y * sy;
      const y1 = p.x * sy + p.y * cy;
      const y2 = y1 * sp - p.z * cp;
      const z2 = y1 * cp + p.z * sp;
      const depth = camDist + z2;
      if (depth < 140) return { sx: 0, sy: 0, depth, scale: 0, visible: false };
      const scale = focal / depth;
      return { sx: centerX + x1 * scale, sy: centerY + y2 * scale, depth, scale, visible: true };
    };
  };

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
    const t = camDist / Math.max(sp * -ny + cp, 0.15);
    const pProj = makeProjector(w, h);
    let wx = nx * t * cy + ny * t * syYaw;
    let wy = -nx * t * syYaw + ny * t * cy;
    for (let it = 0; it < 6; it++) {
      const q = pProj({ x: wx, y: wy, z: 0 });
      const invS = 1 / Math.max(q.scale, 0.1);
      const rx = (sx - q.sx) * invS;
      const ry = ((sy - q.sy) * invS) / Math.max(sp, 0.25);
      wx += rx * cy + ry * syYaw;
      wy += -rx * syYaw + ry * cy;
    }
    return { wx, wy };
  };

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const draw = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      solveTimeRef.current += dt;

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) { rafId = requestAnimationFrame(draw); return; }

      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(300, Math.round(rect.width));
      const ch = Math.max(360, Math.round(rect.height));
      if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) { rafId = requestAnimationFrame(draw); return; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cam = camRef.current;
      if (autoOrbitRef.current && !dragRef.current.active) cam.targetYaw += dt * 0.08;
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

      // 1. Background Atmosphere
      const bgGrad = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 40, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.8);
      if (isDark) {
        bgGrad.addColorStop(0, "#1E1E1C");
        bgGrad.addColorStop(0.55, "#141413");
        bgGrad.addColorStop(1, "#0B0B0A");
      } else {
        bgGrad.addColorStop(0, "#FFFFFF");
        bgGrad.addColorStop(0.6, "#F1F1EC");
        bgGrad.addColorStop(1, "#E3E3DB");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      ctx.fillStyle = isDark ? "rgba(255,255,255,0.036)" : "rgba(20,20,19,0.04)";
      for (let gy = 20; gy < ch; gy += 28) {
        for (let gx = 20; gx < cw; gx += 28) ctx.fillRect(gx, gy, 1.3, 1.3);
      }

      // 2. Vast 3D street grid floor
      const floorExtent = 680 * Math.max(0.95, spread * 0.88);
      const majorStep = 85 * Math.max(0.95, spread * 0.88);
      ctx.lineWidth = 1;
      for (let g = -floorExtent; g <= floorExtent + 1; g += majorStep) {
        const a1 = proj({ x: g, y: -floorExtent, z: 0 });
        const b1 = proj({ x: g, y: floorExtent, z: 0 });
        if (a1.visible && b1.visible) {
          ctx.strokeStyle = isDark ? "rgba(255,255,255,0.055)" : "rgba(20,20,19,0.065)";
          ctx.beginPath(); ctx.moveTo(a1.sx, a1.sy); ctx.lineTo(b1.sx, b1.sy); ctx.stroke();
        }
        const a2 = proj({ x: -floorExtent, y: g, z: 0 });
        const b2 = proj({ x: floorExtent, y: g, z: 0 });
        if (a2.visible && b2.visible) {
          ctx.strokeStyle = isDark ? "rgba(255,255,255,0.055)" : "rgba(20,20,19,0.065)";
          ctx.beginPath(); ctx.moveTo(a2.sx, a2.sy); ctx.lineTo(b2.sx, b2.sy); ctx.stroke();
        }
      }

      const d0 = depots[0];
      const depotXY = d0 ? toWorldXY(d0.lat, d0.lng, spread) : { x: 0, y: 0 };
      for (const rad of [140, 270, 410, 560]) {
        const rScaled = rad * Math.max(0.95, spread * 0.85);
        ctx.beginPath();
        let started = false;
        for (let a = 0; a <= Math.PI * 2 + 0.05; a += Math.PI / 28) {
          const pt = proj({ x: depotXY.x + Math.cos(a) * rScaled, y: depotXY.y + Math.sin(a) * rScaled, z: 0 });
          if (!pt.visible) continue;
          if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; } else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.strokeStyle = isDark ? "rgba(231,247,46,0.07)" : "rgba(20,20,19,0.07)";
        ctx.setLineDash([4, 8]); ctx.stroke(); ctx.setLineDash([]);
      }

      const { grid, bfs, dfs, dijkstra, bestFirst, astar, biAstar, floyd, greedyPath, ilsArcs } = algoData;
      const GRID_W = 860 * spread;
      const GRID_H = 680 * spread;
      const cellW = GRID_W / grid.cols;
      const cellH = GRID_H / grid.rows;
      const cellToWorld = (idx: number) => {
        const gx = idx % grid.cols;
        const gy = (idx - gx) / grid.cols;
        return { x: -GRID_W / 2 + (gx + 0.5) * cellW, y: -GRID_H / 2 + (gy + 0.5) * cellH };
      };

      const drawCell = (idx: number, z: number, fill: string, stroke?: string) => {
        const c = cellToWorld(idx);
        const hw = cellW * 0.42;
        const hh = cellH * 0.42;
        const p1 = proj({ x: c.x - hw, y: c.y - hh, z });
        const p2 = proj({ x: c.x + hw, y: c.y - hh, z });
        const p3 = proj({ x: c.x + hw, y: c.y + hh, z });
        const p4 = proj({ x: c.x - hw, y: c.y + hh, z });
        if (!p1.visible || !p2.visible || !p3.visible || !p4.visible) return;
        ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.lineTo(p3.sx, p3.sy); ctx.lineTo(p4.sx, p4.sy); ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.8; ctx.stroke(); }
      };

      const drawGridPath = (path: number[], color: string, width: number, dashed = false, z = 3.5) => {
        if (path.length < 2) return;
        ctx.beginPath();
        let started = false;
        for (const idx of path) {
          const c = cellToWorld(idx);
          const pt = proj({ x: c.x, y: c.y, z });
          if (!pt.visible) continue;
          if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; } else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (dashed) { ctx.setLineDash([9, 6]); ctx.lineDashOffset = -t * 30; }
        ctx.stroke();
        ctx.setLineDash([]);
      };

      const animateWave = (
        order: number[],
        hex: string,
        dur: number,
        frontierLen: number,
        fillAlpha: number
      ) => {
        const phase = (t % dur) / dur;
        const count = Math.min(order.length, Math.floor(Math.min(1, phase * 1.32) * order.length));
        const frontStart = Math.max(0, count - frontierLen);
        for (let i = 0; i < count; i++) {
          const isF = i >= frontStart;
          drawCell(
            order[i],
            isF ? 2 : 0.8,
            hexToRgba(hex, isF ? 0.56 : fillAlpha),
            isF ? hexToRgba(hex, 0.82) : undefined
          );
        }
      };

      // 3. ALGORITHM GROUND VISUALIZATION LAYERS
      if (curLayer === "all" || curLayer === "dijkstra") {
        const count = curLayer === "all" ? dijkstra.visitedOrder.length : Math.min(dijkstra.visitedOrder.length, Math.floor(Math.min(1, ((t % 6.2) / 6.2) * 1.25) * dijkstra.visitedOrder.length));
        const front = Math.max(0, count - 26);
        for (let i = 0; i < count; i++) {
          const idx = dijkstra.visitedOrder[i];
          const nc = Math.min(1, (dijkstra.costMap?.[idx] ?? 0) / Math.max(dijkstra.maxCost, 1));
          if (i >= front && curLayer === "dijkstra") {
            drawCell(idx, 1.8, isDark ? "rgba(56,189,248,0.52)" : "rgba(2,132,199,0.42)", "rgba(56,189,248,0.8)");
          } else {
            const a = (curLayer === "dijkstra" ? 0.24 : 0.07) * (1 - nc * 0.62);
            drawCell(idx, 0.6, `rgba(56,189,248,${a.toFixed(3)})`);
          }
        }
        for (const tp of dijkstra.treePaths) {
          drawGridPath(tp, isDark ? (curLayer === "dijkstra" ? "rgba(125,211,252,0.72)" : "rgba(56,189,248,0.22)") : "rgba(2,132,199,0.45)", curLayer === "dijkstra" ? 1.8 : 0.9, false, 2.2);
        }
        if (curLayer === "dijkstra") drawGridPath(dijkstra.finalPath, "#38BDF8", 3.2, true, 4);
      }

      if (curLayer === "bfs") {
        animateWave(bfs.visitedOrder, "#A78BFA", 5.8, 32, 0.2);
        drawGridPath(bfs.finalPath, "#A78BFA", 3.2, true, 4);
      }

      if (curLayer === "dfs") {
        animateWave(dfs.visitedOrder, "#F43F5E", 6.5, 14, 0.16);
        drawGridPath(dfs.finalPath, "#F43F5E", 3.0, true, 4);
      }

      if (curLayer === "best_first") {
        animateWave(bestFirst.visitedOrder, "#F59E0B", 4.0, 10, 0.2);
        drawGridPath(bestFirst.finalPath, "#F59E0B", 3.2, true, 4);
      }

      if (curLayer === "astar" || curLayer === "all") {
        if (curLayer === "astar") {
          animateWave(astar.visitedOrder, "#E7F72E", 4.4, 10, 0.16);
        } else {
          for (const idx of astar.visitedOrder) drawCell(idx, 1.5, isDark ? "rgba(231,247,46,0.06)" : "rgba(130,152,0,0.06)");
        }
        drawGridPath(astar.finalPath, isDark ? "#E7F72E" : "#5F7200", curLayer === "astar" ? 3.4 : 1.7, true, 3.8);
      }

      if (curLayer === "bi_astar") {
        const phase = (t % 4.2) / 4.2;
        const nF = Math.min(biAstar.visitedOrder.length, Math.floor(Math.min(1, phase * 1.4) * biAstar.visitedOrder.length));
        const back = biAstar.visitedOrderBack ?? [];
        const nB = Math.min(back.length, Math.floor(Math.min(1, phase * 1.4) * back.length));
        for (let i = 0; i < nF; i++) {
          drawCell(biAstar.visitedOrder[i], 1.6, i >= nF - 6 ? "rgba(231,247,46,0.62)" : "rgba(231,247,46,0.18)");
        }
        for (let i = 0; i < nB; i++) {
          drawCell(back[i], 1.6, i >= nB - 6 ? "rgba(56,189,248,0.62)" : "rgba(56,189,248,0.18)");
        }
        if (biAstar.meetingIdx !== undefined && biAstar.meetingIdx >= 0) {
          const mc = cellToWorld(biAstar.meetingIdx);
          const mp = proj({ x: mc.x, y: mc.y, z: 12 });
          if (mp.visible) {
            ctx.beginPath(); ctx.arc(mp.sx, mp.sy, 10 + Math.sin(t * 5) * 3, 0, Math.PI * 2);
            ctx.strokeStyle = "#E7F72E"; ctx.lineWidth = 2; ctx.stroke();
          }
        }
        drawGridPath(biAstar.finalPath, "#E7F72E", 3.5, true, 4.2);
      }

      if (curLayer === "floyd") {
        // Luminous all-pairs shortest-path relaxation mesh floating at z=16
        floyd.arcs.forEach((arc, ai) => {
          const a = toWorldXY(floyd.nodes[arc.i].lat, floyd.nodes[arc.i].lng, spread);
          const b = toWorldXY(floyd.nodes[arc.j].lat, floyd.nodes[arc.j].lng, spread);
          const pulse = 0.25 + 0.45 * Math.max(0, Math.sin(t * 2.6 - ai * 0.38));
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          ctx.beginPath();
          let started = false;
          for (let u = 0; u <= 1; u += 0.125) {
            const wx = (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * midX + u * u * b.x;
            const wy = (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * midY + u * u * b.y;
            const wz = 12 + Math.sin(u * Math.PI) * 62;
            const q = proj({ x: wx, y: wy, z: wz });
            if (!q.visible) continue;
            if (!started) { ctx.moveTo(q.sx, q.sy); started = true; } else ctx.lineTo(q.sx, q.sy);
          }
          ctx.strokeStyle = `rgba(45,212,191,${pulse.toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          if (ai % 2 === 0) {
            const lp = proj({ x: midX, y: midY, z: 46 });
            if (lp.visible) {
              ctx.font = '600 9.5px "JetBrains Mono", monospace';
              ctx.fillStyle = isDark ? "rgba(45,212,191,0.9)" : "#0F766E";
              ctx.textAlign = "center";
              ctx.fillText(`${arc.km}k`, lp.sx, lp.sy);
            }
          }
        });
      }

      // 4. 3D architectural city blocks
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
          const sideCol = isDark ? (isObst ? "rgba(42,42,38,0.68)" : "rgba(32,32,29,0.42)") : (isObst ? "rgba(186,186,176,0.46)" : "rgba(210,210,200,0.32)");
          const topCol = isDark ? (isObst ? "rgba(56,56,50,0.72)" : "rgba(40,40,36,0.45)") : (isObst ? "rgba(224,224,216,0.68)" : "rgba(235,235,228,0.42)");
          const edgeCol = isDark ? (isObst ? "rgba(255,255,255,0.11)" : "rgba(255,255,255,0.05)") : "rgba(20,20,19,0.08)";
          const face = (pts: Projected[], fill: string) => {
            ctx.beginPath(); ctx.moveTo(pts[0].sx, pts[0].sy);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].sx, pts[k].sy);
            ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = edgeCol; ctx.lineWidth = 0.6; ctx.stroke();
          };
          face([b0, b1, t1, t0], sideCol); face([b1, b2, t2, t1], sideCol); face([b2, b3, t3, t2], sideCol); face([b3, b0, t0, t3], sideCol); face([t0, t1, t2, t3], topCol);
        }
      }

      // 5. Naive Greedy VRP baseline comparison
      if ((curLayer === "greedy" || curLayer === "all") && greedyPath.length > 1) {
        ctx.beginPath();
        greedyPath.forEach((p, i) => {
          const xy = toWorldXY(p.lat, p.lng, spread);
          const q = proj({ x: xy.x, y: xy.y, z: 4 });
          if (i === 0) ctx.moveTo(q.sx, q.sy); else ctx.lineTo(q.sx, q.sy);
        });
        ctx.strokeStyle = curLayer === "greedy" ? (isDark ? "rgba(255,78,84,0.9)" : "rgba(215,25,33,0.85)") : (isDark ? "rgba(255,78,84,0.26)" : "rgba(215,25,33,0.24)");
        ctx.lineWidth = curLayer === "greedy" ? 2.6 : 1.25;
        ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
      }

      // 6. PyVRP ILS neighbourhood arcs
      if (curLayer === "ils") {
        ilsArcs.forEach((arc, i) => {
          const pA = toWorldXY(arc.a.lat, arc.a.lng, spread);
          const pB = toWorldXY(arc.b.lat, arc.b.lng, spread);
          const midX = (pA.x + pB.x) / 2;
          const midY = (pA.y + pB.y) / 2;
          const pulse = 0.14 + 0.3 * Math.max(0, Math.sin(t * 2.2 - i * 0.6));
          ctx.beginPath();
          let started = false;
          for (let u = 0; u <= 1; u += 0.125) {
            const wx = (1 - u) * (1 - u) * pA.x + 2 * (1 - u) * u * midX + u * u * pB.x;
            const wy = (1 - u) * (1 - u) * pA.y + 2 * (1 - u) * u * midY + u * u * pB.y;
            const wz = 14 + Math.sin(u * Math.PI) * 56;
            const q = proj({ x: wx, y: wy, z: wz });
            if (!q.visible) continue;
            if (!started) { ctx.moveTo(q.sx, q.sy); started = true; } else ctx.lineTo(q.sx, q.sy);
          }
          ctx.strokeStyle = isDark ? `rgba(231,247,46,${pulse.toFixed(3)})` : `rgba(88,107,0,${pulse.toFixed(3)})`;
          ctx.lineWidth = 1.15; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]);
        });
      }

      // 7. Elevated 3D PyVRP routes + moving capsules + depth-sorted stop pillars
      const drawHits: HitTarget[] = [];
      const pillarDrawList: { depth: number; draw: () => void }[] = [];
      const isFocusedPathLayer = ["astar", "bi_astar", "dijkstra", "best_first", "bfs", "dfs", "floyd"].includes(curLayer);

      routes.forEach((rt, rIdx) => {
        const isSelected = selRoute === rt.route_id;
        const isDimmed = selRoute !== null && !isSelected;
        const baseAlt = 30 + rIdx * 13;
        const col = isDark ? (isSelected ? "#E7F72E" : rt.color === "#181817" ? "#F4F4EE" : rt.color === "#6B8400" ? "#E7F72E" : rt.color) : rt.color;
        const alpha = isDimmed ? 0.14 : isSelected ? 1.0 : isFocusedPathLayer ? 0.42 : 0.88;

        ctx.beginPath();
        rt.polyline.forEach((p, i) => {
          const xy = toWorldXY(p.lat, p.lng, spread);
          const q = proj({ x: xy.x, y: xy.y, z: 1 });
          if (i === 0) ctx.moveTo(q.sx, q.sy); else ctx.lineTo(q.sx, q.sy);
        });
        ctx.strokeStyle = isDark ? `rgba(0,0,0,${isDimmed ? 0.06 : 0.44})` : `rgba(20,20,19,${isDimmed ? 0.04 : 0.12})`;
        ctx.lineWidth = isSelected ? 5 : 2.8; ctx.stroke();

        const splinePts: Vec3[] = [];
        for (let i = 0; i < rt.polyline.length - 1; i++) {
          const a = toWorldXY(rt.polyline[i].lat, rt.polyline[i].lng, spread);
          const b = toWorldXY(rt.polyline[i + 1].lat, rt.polyline[i + 1].lng, spread);
          const segLen = Math.hypot(b.x - a.x, b.y - a.y);
          const archBoost = Math.min(48, segLen * 0.14);
          for (let s = 0; s < 10; s++) {
            const u = s / 10;
            splinePts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: baseAlt + Math.sin(u * Math.PI) * archBoost });
          }
        }
        if (rt.polyline.length > 0) {
          const last = toWorldXY(rt.polyline[rt.polyline.length - 1].lat, rt.polyline[rt.polyline.length - 1].lng, spread);
          splinePts.push({ x: last.x, y: last.y, z: baseAlt });
        }

        if (isSelected) {
          ctx.beginPath();
          splinePts.forEach((pt, i) => { const q = proj(pt); if (i === 0) ctx.moveTo(q.sx, q.sy); else ctx.lineTo(q.sx, q.sy); });
          ctx.strokeStyle = hexToRgba(col, 0.25); ctx.lineWidth = 11; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
        }
        ctx.beginPath();
        splinePts.forEach((pt, i) => { const q = proj(pt); if (i === 0) ctx.moveTo(q.sx, q.sy); else ctx.lineTo(q.sx, q.sy); });
        ctx.strokeStyle = hexToRgba(col, alpha); ctx.lineWidth = isSelected ? 3.5 : 2.3; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();

        if (!isDimmed && splinePts.length > 2) {
          const uPos = (t * (isSelected ? 0.14 : 0.085 + (rIdx % 3) * 0.015) + rIdx * 0.27) % 1;
          const idxF = uPos * (splinePts.length - 1);
          const idx0 = Math.floor(idxF);
          const frac = idxF - idx0;
          const a = splinePts[idx0];
          const b = splinePts[Math.min(splinePts.length - 1, idx0 + 1)];
          const vp = proj({ x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac, z: a.z + (b.z - a.z) * frac });
          if (vp.visible) {
            for (let tail = 1; tail <= 5; tail++) {
              const tq = proj(splinePts[Math.max(0, idx0 - tail * 2)]);
              ctx.beginPath(); ctx.arc(tq.sx, tq.sy, Math.max(1.5, (isSelected ? 5 : 3.6) * (1 - tail / 6.5)), 0, Math.PI * 2);
              ctx.fillStyle = hexToRgba(isSelected ? "#E7F72E" : col, 0.5 * (1 - tail / 6)); ctx.fill();
            }
            ctx.beginPath(); ctx.arc(vp.sx, vp.sy, isSelected ? 7.2 : 5.2, 0, Math.PI * 2);
            ctx.fillStyle = "#E7F72E"; ctx.fill(); ctx.strokeStyle = "#141413"; ctx.lineWidth = 1.6; ctx.stroke();
          }
        }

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
              ctx.save(); ctx.globalAlpha = isDimmed ? 0.16 : 1;
              const baseCol = st.status === "delayed" ? "#D71921" : st.status === "tight" ? "#E7F72E" : st.cold_chain ? "#38BDF8" : col;
              ctx.beginPath(); ctx.ellipse(botP.sx, botP.sy, Math.max(4, 9 * botP.scale), Math.max(2.2, 5.2 * botP.scale), 0, 0, Math.PI * 2);
              ctx.fillStyle = hexToRgba(baseCol, st.status === "delayed" ? 0.34 : 0.16); ctx.fill();
              ctx.strokeStyle = hexToRgba(baseCol, 0.72); ctx.lineWidth = 1.1; ctx.stroke();
              ctx.beginPath(); ctx.moveTo(botP.sx, botP.sy); ctx.lineTo(topP.sx, topP.sy);
              ctx.strokeStyle = hexToRgba(col, 0.55); ctx.lineWidth = isSelected ? 2 : 1.3; ctx.stroke();
              ctx.beginPath(); ctx.arc(midP.sx, midP.sy, isSelected ? 3.5 : 2.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();

              const capR = Math.max(7.5, Math.min(13, (isSelected ? 11.5 : 9.2) * Math.max(0.85, topP.scale * 0.92)));
              if (st.status === "delayed") {
                ctx.beginPath(); ctx.arc(topP.sx, topP.sy, capR + 4.5, 0, Math.PI * 2); ctx.strokeStyle = "#D71921"; ctx.lineWidth = 1.5; ctx.stroke();
              }
              ctx.beginPath(); ctx.arc(topP.sx, topP.sy, capR, 0, Math.PI * 2);
              ctx.fillStyle = st.status === "delayed" ? "#D71921" : col; ctx.fill();
              ctx.strokeStyle = isDark ? "#141413" : "#F8F8F5"; ctx.lineWidth = 1.8; ctx.stroke();
              ctx.fillStyle = st.status === "delayed" ? "#FFFFFF" : isDark && (col === "#F4F4EE" || col === "#E7F72E") ? "#141413" : "#FFFFFF";
              ctx.font = `700 ${Math.round(capR * 0.95)}px "JetBrains Mono", monospace`;
              ctx.textAlign = "center"; ctx.textBaseline = "middle";
              ctx.fillText(String(st.seq), topP.sx, topP.sy + 0.5);

              if ((isSelected || cam.zoom >= 1.38 || (routes.length <= 4 && st.seq % 2 === 1)) && !isDimmed) {
                const labelText = st.name.length > 18 ? `${st.name.slice(0, 17)}…` : st.name;
                ctx.font = '500 10.5px "Inter", sans-serif'; ctx.textAlign = "left"; ctx.textBaseline = "middle";
                const tw = ctx.measureText(labelText).width;
                ctx.fillStyle = isDark ? "rgba(20,20,19,0.78)" : "rgba(248,248,245,0.88)";
                ctx.fillRect(topP.sx + capR + 2, topP.sy - 8, tw + 8, 16);
                ctx.fillStyle = isDark ? "#F4F4EE" : "#141413";
                ctx.fillText(labelText, topP.sx + capR + 6, topP.sy + 0.5);
              }
              ctx.restore();

              drawHits.push({
                sx: topP.sx, sy: topP.sy, r: capR + 6, routeId: rt.route_id,
                payload: {
                  sx: topP.sx, sy: topP.sy, title: `${st.id} · ${st.name}`,
                  subtitle: `${rt.vehicle_label} · Stop #${st.seq} · ${st.zone}`,
                  meta: `ETA ${st.arrival_label} (TW ${st.tw_label}) · ${st.demand} pkg · Dwell ${st.service_min}m`,
                  badge: st.status === "delayed" ? `Late ${Math.abs(st.slack_min)}m` : st.status === "tight" ? `Slack ${st.slack_min}m` : "On time",
                  tone: st.status === "delayed" ? "delayed" : st.status === "tight" ? "tight" : "ok",
                },
              });
            },
          });
        });
      });

      pendingStops.forEach((s) => {
        const xy = toWorldXY(s.lat, s.lng, spread);
        const topP = proj({ x: xy.x, y: xy.y, z: 42 });
        const botP = proj({ x: xy.x, y: xy.y, z: 0 });
        if (!topP.visible) return;
        pillarDrawList.push({
          depth: botP.depth,
          draw: () => {
            ctx.beginPath(); ctx.moveTo(botP.sx, botP.sy); ctx.lineTo(topP.sx, topP.sy);
            ctx.strokeStyle = "#E7F72E"; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(topP.sx, topP.sy, 10, 0, Math.PI * 2);
            ctx.fillStyle = "#E7F72E"; ctx.fill(); ctx.strokeStyle = "#141413"; ctx.lineWidth = 2; ctx.stroke();
            ctx.fillStyle = "#141413"; ctx.font = '700 11px "JetBrains Mono", monospace';
            ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("+", topP.sx, topP.sy + 0.5);
          },
        });
      });

      depots.forEach((d, di) => {
        const isEnd = d.id.includes("END");
        const xy = toWorldXY(d.lat, d.lng, spread);
        const botP = proj({ x: xy.x, y: xy.y, z: 0 });
        if (!botP.visible) return;
        pillarDrawList.push({
          depth: botP.depth - 2,
          draw: () => {
            const accent = isEnd ? "#38BDF8" : "#E7F72E";
            const wavePhase = (t * 0.55 + di * 0.4) % 1;
            const wr = (22 + wavePhase * 92) * Math.max(0.85, spread * 0.78);
            ctx.beginPath();
            for (let a = 0; a <= Math.PI * 2 + 0.08; a += Math.PI / 20) {
              const qp = proj({ x: xy.x + Math.cos(a) * wr, y: xy.y + Math.sin(a) * wr, z: 1 });
              if (a === 0) ctx.moveTo(qp.sx, qp.sy); else ctx.lineTo(qp.sx, qp.sy);
            }
            ctx.strokeStyle = hexToRgba(accent, (1 - wavePhase) * 0.7); ctx.lineWidth = 2; ctx.stroke();

            const s = 17;
            const hMon = 54 + Math.sin(t * 2.4 + di) * 3;
            const b = [
              proj({ x: xy.x - s, y: xy.y - s, z: 0 }), proj({ x: xy.x + s, y: xy.y - s, z: 0 }),
              proj({ x: xy.x + s, y: xy.y + s, z: 0 }), proj({ x: xy.x - s, y: xy.y + s, z: 0 }),
            ];
            const tp = [
              proj({ x: xy.x - s, y: xy.y - s, z: hMon }), proj({ x: xy.x + s, y: xy.y - s, z: hMon }),
              proj({ x: xy.x + s, y: xy.y + s, z: hMon }), proj({ x: xy.x - s, y: xy.y + s, z: hMon }),
            ];
            const face = (pts: Projected[], fill: string) => {
              ctx.beginPath(); ctx.moveTo(pts[0].sx, pts[0].sy); pts.slice(1).forEach((q) => ctx.lineTo(q.sx, q.sy));
              ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = accent; ctx.lineWidth = 1.2; ctx.stroke();
            };
            face([b[0], b[1], tp[1], tp[0]], "#1A1A19"); face([b[1], b[2], tp[2], tp[1]], "#262624");
            face([b[2], b[3], tp[3], tp[2]], "#141413"); face([b[3], b[0], tp[0], tp[3]], "#20201E"); face(tp, accent);

            const lblP = proj({ x: xy.x, y: xy.y, z: hMon + 22 });
            ctx.font = '700 10.5px "JetBrains Mono", monospace';
            const text = isEnd ? `END · ${d.id}` : `START · ${d.id}`;
            const lw = ctx.measureText(text).width;
            ctx.fillStyle = "#181817"; ctx.strokeStyle = accent; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.roundRect(lblP.sx - lw / 2 - 7, lblP.sy - 9, lw + 14, 18, 9); ctx.fill(); ctx.stroke();
            ctx.fillStyle = accent; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, lblP.sx, lblP.sy + 0.5);

            drawHits.push({
              sx: lblP.sx, sy: lblP.sy, r: 26, routeId: null,
              payload: {
                sx: lblP.sx, sy: lblP.sy, title: d.name,
                subtitle: isEnd ? `${d.id} · Destination Hub` : `${d.id} · Origin Dispatch Hub`,
                meta: `${d.lat.toFixed(5)}°N, ${d.lng.toFixed(5)}°E`,
                badge: isEnd ? "End" : "Start",
                tone: "depot",
              },
            });
          },
        });
      });

      pillarDrawList.sort((a, b) => b.depth - a.depth);
      pillarDrawList.forEach((item) => item.draw());
      hitsRef.current = drawHits;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [algoData, depots, routes, pendingStops, geoBounds]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const isPan = e.button === 2 || e.shiftKey;
    dragRef.current = { active: true, mode: isPan ? "pan" : "orbit", lastX: e.clientX, lastY: e.clientY, moved: false };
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
      if (dragRef.current.mode === "pan") { cam.targetPanX += dx; cam.targetPanY += dy; }
      else { cam.targetYaw += dx * 0.0075; cam.targetPitch = Math.max(0.24, Math.min(1.55, cam.targetPitch + dy * 0.0068)); }
      setHover(null);
      return;
    }
    let found: HoverPayload | null = null;
    for (let i = hitsRef.current.length - 1; i >= 0; i--) {
      if (Math.hypot(mx - hitsRef.current[i].sx, my - hitsRef.current[i].sy) <= hitsRef.current[i].r) {
        found = hitsRef.current[i].payload; break;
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
      const g = screenToGround(mx, my, rect.width, rect.height);
      if (g) { const ll = fromWorldXY(g.wx, g.wy, spacingRef.current); onAddStopAt(ll.lat, ll.lng); }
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
    const next = Math.max(0.45, Math.min(3.8, camRef.current.targetZoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    camRef.current.targetZoom = next;
    setZoomUi(Number(next.toFixed(2)));
  };

  const setPreset = (mode: "hero" | "low" | "top" | "reset") => {
    const c = camRef.current;
    if (mode === "hero" || mode === "reset") {
      c.targetYaw = -0.62; c.targetPitch = 0.72; c.targetZoom = 1.05; c.targetPanX = 0; c.targetPanY = 16;
      setZoomUi(1.05);
      if (mode === "reset") { setSpacing(1.24); onSelectRoute(null); setAutoOrbit(true); }
    } else if (mode === "low") {
      c.targetPitch = 0.34; c.targetZoom = 1.28; c.targetPanY = 38; setZoomUi(1.28);
    } else {
      setAutoOrbit(false); c.targetYaw = 0; c.targetPitch = 1.54; c.targetZoom = 0.96; c.targetPanX = 0; c.targetPanY = 0; setZoomUi(0.96);
    }
  };

  const activeLayerMeta = LAYER_META.find((m) => m.id === layer) ?? LAYER_META[0];
  const shellClass = fullscreen
    ? "fixed inset-3 sm:inset-5 z-50 flex flex-col rounded-[26px] shadow-[0_32px_90px_rgba(0,0,0,0.55)]"
    : "relative flex flex-col rounded-[24px]";

  return (
    <div className="space-y-4">
      <AnimatePresence>
        {fullscreen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setFullscreen(false)} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm" />
        )}
      </AnimatePresence>

      <div className={`${shellClass} overflow-hidden border transition-colors duration-300 ${darkSurface ? "border-[#2D2D29] bg-[#141413] text-[#F4F4EE]" : "border-[#D4D4CC] bg-[#F5F5F0] text-[#141413]"}`}>
        {/* Algorithm switcher bar (ALL 10 layers!) */}
        <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ${darkSurface ? "border-[#262623] bg-[#181817]" : "border-[#E1E1D9] bg-[#F8F8F5]"}`}>
          <div className="flex flex-wrap items-center gap-1">
            {LAYER_META.map((m) => {
              const active = layer === m.id;
              return (
                <motion.button
                  key={m.id}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setLayer(m.id)}
                  className={`relative rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${active ? "text-[#141413]" : darkSurface ? "bg-[#232321] text-[#C8C8C0] hover:bg-[#31312D] hover:text-white" : "bg-[#EAEAE3] text-[#4E4E49] hover:bg-[#DDDDD4]"}`}
                >
                  {active && <motion.span layoutId="activeAlgoLayerPill" transition={HARDWARE_SPRING} className="absolute inset-0 rounded-full bg-[#E7F72E]" />}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {!active && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: m.color }} />}
                    <span>{m.label}</span>
                  </span>
                </motion.button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setPreset("hero")} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer flex items-center gap-1 ${darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF]" : "border-[#D4D4CC] bg-white"}`}><IconCube size={12} /> 3D</button>
            <button type="button" onClick={() => setPreset("low")} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF]" : "border-[#D4D4CC] bg-white"}`}>Horizon</button>
            <button type="button" onClick={() => setPreset("top")} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF]" : "border-[#D4D4CC] bg-white"}`}>Top 2D</button>
            <button type="button" onClick={() => setAutoOrbit((v) => !v)} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer flex items-center gap-1 ${autoOrbit ? "border-[#E7F72E] bg-[#E7F72E] text-[#141413]" : darkSurface ? "border-[#383834] bg-[#222220] text-[#C8C8C0]" : "border-[#D4D4CC] bg-white"}`}><IconOrbit size={12} /> Orbit</button>
            <button type="button" onClick={() => setShowBlocks((v) => !v)} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${showBlocks ? (darkSurface ? "border-[#55554E] bg-[#2C2C29] text-white" : "border-[#181817] bg-[#181817] text-white") : (darkSurface ? "border-[#383834] text-[#8E8E86]" : "border-[#D4D4CC] text-[#7A7A72]")}`}>City</button>
            {onToggleDark && (
              <button type="button" onClick={onToggleDark} className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${darkSurface ? "border-[#383834] bg-[#222220] text-[#E5E5DF]" : "border-[#D4D4CC] bg-white"}`}>
                {darkSurface ? "Light" : "Obsidian"}
              </button>
            )}
            <button type="button" onClick={() => setFullscreen((v) => !v)} className="rounded-full border border-[#E7F72E]/60 bg-[#E7F72E]/14 px-2.5 py-1 text-[11px] font-semibold text-[#E7F72E] hover:bg-[#E7F72E] hover:text-[#141413] cursor-pointer flex items-center gap-1" style={!darkSurface ? { borderColor: "#181817", background: "#181817", color: "#E7F72E" } : undefined}>
              {fullscreen ? <IconMinimize size={12} /> : <IconMaximize size={12} />}
              <span>{fullscreen ? "Exit" : "Theater"}</span>
            </button>
          </div>
        </div>

        {/* Canvas viewport */}
        <div ref={containerRef} className={`relative w-full select-none ${fullscreen ? "flex-1 min-h-0" : "h-[580px] sm:h-[640px]"}`}>
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => { dragRef.current.active = false; setHover(null); }}
            onDoubleClick={() => setPreset("reset")}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className={`h-full w-full block ${addMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
          />

          <AnimatePresence>
            {solving && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 z-20">
                <div className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-black/30"><div className="scan-sweep h-full w-1/2 bg-[#E7F72E]" /></div>
                <div className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full border border-[#E7F72E]/50 bg-[#141413]/92 px-4 py-1.5 font-mono-num text-[11px] font-semibold text-[#E7F72E]">PyVRP ILS optimizing…</div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className={`pointer-events-none absolute top-3.5 left-4 rounded-full px-3 py-1 font-mono-num text-[10px] tracking-[0.06em] ${darkSurface ? "bg-[#141413]/78 border border-[#2C2C29] text-[#B8B8B0]" : "bg-white/85 border border-[#D4D4CC] text-[#4E4E49]"}`}>
            {addMode ? "CLICK GROUND TO PIN STOP" : `DRAG ORBIT · SHIFT+DRAG PAN · SCROLL ZOOM · ${cityLabel.toUpperCase()}`}
          </div>

          {/* Floyd-Warshall Live Matrix mini-overlay when selected */}
          <AnimatePresence>
            {layer === "floyd" && algoData.floyd.nodes.length > 1 && (
              <motion.div
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                className="absolute top-4 right-4 max-w-[360px] overflow-x-auto rounded-2xl border border-[#2DD4BF]/40 bg-[#121211]/92 p-3 text-[#F4F4EE] backdrop-blur-md"
              >
                <div className="font-mono-num text-[9.5px] uppercase tracking-[0.12em] text-[#2DD4BF] mb-2">
                  Floyd-Warshall All-Pairs Matrix (km)
                </div>
                <table className="font-mono-num text-[9.5px] border-collapse">
                  <thead>
                    <tr>
                      <th className="pr-2 pb-1 text-left text-[#7A7A72]"></th>
                      {algoData.floyd.nodes.map((n) => (
                        <th key={n.id} className="px-1.5 pb-1 text-[#2DD4BF] font-medium">{n.label.slice(0, 4)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {algoData.floyd.matrixKm.map((row, ri) => (
                      <tr key={ri}>
                        <td className="pr-2 py-0.5 text-[#9E9E96]">{algoData.floyd.nodes[ri].label.slice(0, 4)}</td>
                        {row.map((val, ci) => (
                          <td key={ci} className={`px-1.5 py-0.5 text-right ${ri === ci ? "text-[#4E4E49]" : "text-[#F4F4EE]"}`}>
                            {val.toFixed(1)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom-left live telemetry HUD */}
          <div className={`pointer-events-none absolute bottom-4 left-4 max-w-[350px] rounded-2xl border px-3.5 py-2.5 backdrop-blur-md ${darkSurface ? "border-[#32322E] bg-[#161615]/88 text-[#F4F4EE]" : "border-[#D4D4CC] bg-white/92 text-[#141413]"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: darkSurface ? activeLayerMeta.color : "#141413" }}>
                {activeLayerMeta.label}
              </span>
              <span className="font-mono-num text-[10px] opacity-70">{activeLayerMeta.formula}</span>
            </div>
            <div className="mt-1 text-[11.5px] leading-snug opacity-85">{activeLayerMeta.desc}</div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-current/10 pt-1.5 font-mono-num text-[10px]">
              <span>PyVRP: <strong>{iterations.toLocaleString()}</strong> iters</span>
              <span className={darkSurface ? "text-[#E7F72E]" : "text-[#4B5B00]"}>-{savedPct.toFixed(1)}% km</span>
              <span>Bi-A*: <strong>{algoData.biAstar.nodesExplored}</strong> vs BFS: <strong>{algoData.bfs.nodesExplored}</strong></span>
            </div>
          </div>

          {/* Bottom-right Zoom & Spread controls */}
          <div className={`absolute bottom-4 right-4 flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2 backdrop-blur-md ${darkSurface ? "border-[#32322E] bg-[#161615]/88 text-[#F4F4EE]" : "border-[#D4D4CC] bg-white/92 text-[#141413]"}`}>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => { const n = Math.max(0.45, camRef.current.targetZoom * 0.84); camRef.current.targetZoom = n; setZoomUi(Number(n.toFixed(2))); }} className="flex h-7 w-7 items-center justify-center rounded-full border border-current/20 hover:bg-[#E7F72E] hover:text-[#141413] cursor-pointer"><IconMinus size={12} /></button>
              <span className="font-mono-num w-11 text-center text-[11px] font-semibold">{zoomUi.toFixed(2)}×</span>
              <button type="button" onClick={() => { const n = Math.min(3.8, camRef.current.targetZoom * 1.2); camRef.current.targetZoom = n; setZoomUi(Number(n.toFixed(2))); }} className="flex h-7 w-7 items-center justify-center rounded-full border border-current/20 hover:bg-[#E7F72E] hover:text-[#141413] cursor-pointer"><IconPlus size={12} /></button>
            </div>
            <div className="h-4 w-[1px] bg-current/15" />
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] opacity-70">Spread</span>
              <input type="range" min={0.75} max={2.1} step={0.05} value={spacing} onChange={(e) => setSpacing(Number(e.target.value))} className="dr-slider w-20" />
              <span className="font-mono-num text-[10.5px] font-semibold w-8">{spacing.toFixed(1)}×</span>
            </div>
            <button type="button" onClick={() => setPreset("reset")} className="flex h-7 w-7 items-center justify-center rounded-full border border-current/20 hover:bg-[#E7F72E] hover:text-[#141413] cursor-pointer" title="Reset camera"><IconReset size={12} /></button>
          </div>

          <AnimatePresence>
            {hover && (
              <motion.div
                key={hover.title}
                initial={{ opacity: 0, scale: 0.94, y: 4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.14, ease: SHEET_EASE }}
                className="pointer-events-none absolute z-30 min-w-[225px] rounded-2xl border border-[#3B3B35] bg-[#141413]/95 px-3.5 py-2.5 text-[#F8F8F5] shadow-2xl"
                style={{ left: Math.min(Math.max(hover.sx + 18, 12), Math.max(12, (containerRef.current?.clientWidth || 800) - 250)), top: Math.max(hover.sy - 68, 14) }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[12px] font-semibold leading-snug">{hover.title}</div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 font-mono-num text-[9px] font-semibold ${hover.tone === "delayed" ? "bg-[#D71921] text-white" : hover.tone === "tight" ? "bg-[#3C3B14] text-[#E7F72E]" : "bg-[#E7F72E] text-[#141413]"}`}>{hover.badge}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#B8B8AF]">{hover.subtitle}</div>
                <div className="font-mono-num mt-1 text-[10px] text-[#EAEAE2]">{hover.meta}</div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Route Filter Strip */}
        <div className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[11px] ${darkSurface ? "border-[#262623] bg-[#181817]" : "border-[#E1E1D9] bg-[#F1F1EC]"}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            {routes.map((r) => {
              const active = selectedRouteId === r.route_id;
              return (
                <button key={r.route_id} type="button" onClick={() => onSelectRoute(active ? null : r.route_id)} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono-num text-[10px] font-medium cursor-pointer ${active ? "border-[#E7F72E] bg-[#E7F72E] text-[#141413]" : darkSurface ? "border-[#33332F] bg-[#222220] text-[#DCDCD4]" : "border-[#D4D4CC] bg-white text-[#181817]"}`}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: active ? "#141413" : r.color }} />
                  <span>{r.vehicle_label}</span>
                  <span className="opacity-65">({r.stop_count})</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 font-mono-num text-[10px] opacity-80">
            <span className="flex items-center gap-1"><IconSnowflake size={11} /> Cold-chain</span>
            <button type="button" onClick={() => setShowRace((v) => !v)} className="underline cursor-pointer">
              {showRace ? "Hide" : "Show"} Algorithm Race
            </button>
          </div>
        </div>
      </div>

      {/* Live ALL-ALGORITHM RACE BENCHMARK TABLE */}
      <AnimatePresence>
        {showRace && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="gv-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E3DC] px-5 py-3.5">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
                    Live Browser Benchmark · Same 28×22 Weighted Urban Lattice
                  </div>
                  <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-[#141413]">
                    Algorithm race — click any row to animate in 3D
                  </h3>
                </div>
                <span className="rounded-full bg-[#181817] px-3 py-1 font-mono-num text-[10.5px] text-[#E7F72E]">
                  Target: {algoData.goalStop?.id ?? "Goal"} · {algoData.goalStop?.name ?? "Farthest Stop"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#EAEAE2] font-mono-num text-[10.5px] uppercase tracking-[0.06em] text-[#6E6E67]">
                      <th className="py-2.5 pl-5 pr-3">Algorithm</th>
                      <th className="py-2.5 px-3">Rule</th>
                      <th className="py-2.5 px-3">Explored</th>
                      <th className="py-2.5 px-3">Path Cost</th>
                      <th className="py-2.5 px-3">Pruning</th>
                      <th className="py-2.5 px-3">Optimality</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Complexity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {algoData.race.map((row) => {
                      const active = layer === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setLayer(row.id)}
                          className={`border-b border-[#EFEFE8] last:border-b-0 transition-colors cursor-pointer ${active ? "bg-[#F4F9CC]" : "hover:bg-[#F3F3EE]"}`}
                        >
                          <td className="py-2.5 pl-5 pr-3 text-[13px] font-semibold text-[#141413]">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                              <span>{row.name}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[11.5px] text-[#5C5C57]">{row.formula}</td>
                          <td className="py-2.5 px-3 font-mono-num text-[12.5px] text-[#141413]">
                            <div className="flex items-center gap-2">
                              <span className="w-8">{row.nodesExplored}</span>
                              <div className="w-20 h-1.5 rounded-full bg-[#E6E6DE] overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, (row.nodesExplored / Math.max(algoData.bfs.nodesExplored, 1)) * 100)}%`, backgroundColor: row.color }} />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12.5px] text-[#141413]">{row.pathCost.toFixed(1)}</td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] font-semibold text-[#475500]">{row.prunedPct}% less</td>
                          <td className="py-2.5 px-3">
                            <span className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-semibold ${row.optimal.startsWith("Yes") ? "bg-[#E7F72E] text-[#141413]" : row.optimal === "No" ? "bg-[#FBE8E9] text-[#D71921]" : "bg-[#EFEFEA] text-[#4E4E49]"}`}>
                              {row.optimal}
                            </span>
                          </td>
                          <td className="py-2.5 pl-3 pr-5 text-right font-mono-num text-[11px] text-[#5C5C57]">{row.complexity}</td>
                        </tr>
                      );
                    })}
                    <tr
                      onClick={() => setLayer("floyd")}
                      className={`border-b border-[#EFEFE8] cursor-pointer ${layer === "floyd" ? "bg-[#F4F9CC]" : "hover:bg-[#F3F3EE]"}`}
                    >
                      <td className="py-2.5 pl-5 pr-3 text-[13px] font-semibold text-[#141413]">
                        <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#2DD4BF]" /><span>Floyd-Warshall</span></div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[11.5px] text-[#5C5C57]">All-pairs DP</td>
                      <td className="py-2.5 px-3 font-mono-num text-[12px] text-[#141413]">{algoData.floyd.nodes.length}² pairs</td>
                      <td className="py-2.5 px-3 font-mono-num text-[12px] text-[#5C5C57]">matrix</td>
                      <td className="py-2.5 px-3 font-mono-num text-[12px] text-[#5C5C57]">—</td>
                      <td className="py-2.5 px-3"><span className="rounded-full bg-[#E7F72E] px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#141413]">Yes (all-pairs)</span></td>
                      <td className="py-2.5 pl-3 pr-5 text-right font-mono-num text-[11px] text-[#5C5C57]">O(V³)</td>
                    </tr>
                    <tr
                      onClick={() => setLayer("ils")}
                      className={`cursor-pointer ${layer === "ils" ? "bg-[#F4F9CC]" : "hover:bg-[#F3F3EE]"}`}
                    >
                      <td className="py-2.5 pl-5 pr-3 text-[13px] font-semibold text-[#141413]">
                        <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#181817]" /><span>PyVRP 0.14.1 ILS</span></div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[11.5px] text-[#5C5C57]">Relocate·Swap·2-opt</td>
                      <td className="py-2.5 px-3 font-mono-num text-[12px] text-[#141413]">{iterations.toLocaleString()} iters</td>
                      <td className="py-2.5 px-3 font-mono-num text-[12px] font-semibold text-[#475500]">-{savedPct.toFixed(1)}% km</td>
                      <td className="py-2.5 px-3 font-mono-num text-[12px] text-[#5C5C57]">granular</td>
                      <td className="py-2.5 px-3"><span className="rounded-full bg-[#181817] px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#E7F72E]">Production VRP</span></td>
                      <td className="py-2.5 pl-3 pr-5 text-right font-mono-num text-[11px] text-[#5C5C57]">Metaheuristic</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
