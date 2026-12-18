import type { Depot, RoutePlan } from "../types";

export type AlgoLayer =
  | "all"
  | "ils"
  | "astar"
  | "bi_astar"
  | "dijkstra"
  | "best_first"
  | "bfs"
  | "dfs"
  | "floyd"
  | "greedy";

export interface GridCell {
  gx: number;
  gy: number;
  cost: number;
  blocked: boolean;
  height: number;
}

export interface UrbanGrid {
  cols: number;
  rows: number;
  cells: GridCell[];
  startIdx: number;
  goalIdx: number;
}

export interface SearchTrace {
  visitedOrder: number[];
  visitedOrderBack?: number[]; // used by Bidirectional A*
  costMap?: Float32Array;
  finalPath: number[];
  pathCost: number;
  nodesExplored: number;
  meetingIdx?: number;
  runtimeMs: number;
}

export interface FloydResult {
  nodes: { id: string; label: string; lat: number; lng: number }[];
  matrixKm: number[][];
  arcs: { i: number; j: number; km: number }[];
}

export interface RaceRow {
  id: AlgoLayer;
  name: string;
  formula: string;
  nodesExplored: number;
  pathSteps: number;
  pathCost: number;
  optimal: "Yes (weighted)" | "Unweighted" | "Heuristic" | "No";
  prunedPct: number;
  complexity: string;
  color: string;
  runtimeMs: number;
}

function hash2d(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export function buildUrbanGrid(
  cols = 28,
  rows = 22,
  startGx = 14,
  startGy = 11,
  goalGx = 24,
  goalGy = 5,
  seedOffset = 0
): UrbanGrid {
  const cells: GridCell[] = new Array(cols * rows);
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const idx = gy * cols + gx;
      const distCore = Math.hypot((gx - cx) / cx, (gy - cy) / cy);
      const isArterial =
        gx % 5 === 2 || gy % 5 === 1 || gx === startGx || gy === startGy;
      const n = hash2d(gx + seedOffset, gy + seedOffset * 3);

      const isProtected =
        (Math.abs(gx - startGx) <= 1 && Math.abs(gy - startGy) <= 1) ||
        (Math.abs(gx - goalGx) <= 1 && Math.abs(gy - goalGy) <= 1);
      const blocked = !isArterial && !isProtected && n > 0.85;

      const density = Math.max(0.08, Math.exp(-distCore * distCore * 2.1));
      const cost = blocked
        ? 999
        : isArterial
        ? 0.85
        : 1.0 + density * 1.2 + n * 0.48;
      const height = blocked
        ? 20 + density * 46 + n * 18
        : isArterial
        ? 0
        : density * (n > 0.55 ? 24 : 9);

      cells[idx] = { gx, gy, cost, blocked, height };
    }
  }

  return {
    cols,
    rows,
    cells,
    startIdx: Math.max(0, Math.min(rows - 1, startGy)) * cols + Math.max(0, Math.min(cols - 1, startGx)),
    goalIdx: Math.max(0, Math.min(rows - 1, goalGy)) * cols + Math.max(0, Math.min(cols - 1, goalGx)),
  };
}

const DIRS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [-1, 1, 1.414],
  [1, -1, 1.414],
  [-1, -1, 1.414],
];

function reconstruct(parent: Int32Array, startIdx: number, goalIdx: number): number[] {
  const path: number[] = [];
  let cur = goalIdx;
  let guard = 0;
  while (cur !== -1 && guard++ < 700) {
    path.push(cur);
    if (cur === startIdx) break;
    cur = parent[cur];
  }
  path.reverse();
  return path.length && path[0] === startIdx ? path : [];
}

function measurePathCost(grid: UrbanGrid, path: number[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const ax = a % grid.cols;
    const ay = (a - ax) / grid.cols;
    const bx = b % grid.cols;
    const by = (b - bx) / grid.cols;
    total += Math.hypot(bx - ax, by - ay) * grid.cells[b].cost;
  }
  return Number(total.toFixed(1));
}

/** 1. Real Breadth-First Search (FIFO Queue — unweighted level rings) */
export function runBFS(grid: UrbanGrid): SearchTrace {
  const t0 = performance.now();
  const { cols, rows, cells, startIdx, goalIdx } = grid;
  const total = cols * rows;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;
  const visitedOrder: number[] = [];

  let qHead = 0;
  while (qHead < queue.length) {
    const u = queue[qHead++];
    visitedOrder.push(u);
    if (u === goalIdx) break;

    const ux = u % cols;
    const uy = (u - ux) / cols;
    for (let k = 0; k < DIRS.length; k++) {
      const nx = ux + DIRS[k][0];
      const ny = uy + DIRS[k][1];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const v = ny * cols + nx;
      if (visited[v] || cells[v].blocked) continue;
      visited[v] = 1;
      parent[v] = u;
      queue.push(v);
    }
  }
  const finalPath = reconstruct(parent, startIdx, goalIdx);
  return {
    visitedOrder,
    finalPath,
    pathCost: measurePathCost(grid, finalPath),
    nodesExplored: visitedOrder.length,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

/** 2. Real Depth-First Search (LIFO Stack — corridor backtracking) */
export function runDFS(grid: UrbanGrid): SearchTrace {
  const t0 = performance.now();
  const { cols, rows, cells, startIdx, goalIdx } = grid;
  const total = cols * rows;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const stack: number[] = [startIdx];
  const visitedOrder: number[] = [];

  while (stack.length > 0) {
    const u = stack.pop()!;
    if (visited[u]) continue;
    visited[u] = 1;
    visitedOrder.push(u);
    if (u === goalIdx) break;

    const ux = u % cols;
    const uy = (u - ux) / cols;
    for (let k = 0; k < 4; k++) {
      const nx = ux + DIRS[k][0];
      const ny = uy + DIRS[k][1];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const v = ny * cols + nx;
      if (visited[v] || cells[v].blocked) continue;
      if (parent[v] === -1) parent[v] = u;
      stack.push(v);
    }
  }
  const finalPath = reconstruct(parent, startIdx, goalIdx);
  return {
    visitedOrder,
    finalPath,
    pathCost: measurePathCost(grid, finalPath),
    nodesExplored: visitedOrder.length,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

export interface DijkstraTrace extends SearchTrace {
  costMap: Float32Array;
  maxCost: number;
  treePaths: number[][];
}

/** 3. Real Dijkstra Shortest-Path Search (Uniform-Cost wavefront) */
export function runDijkstra(grid: UrbanGrid, targetIndices: number[] = []): DijkstraTrace {
  const t0 = performance.now();
  const { cols, rows, cells, startIdx, goalIdx } = grid;
  const total = cols * rows;
  const dist = new Float32Array(total).fill(1e9);
  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  dist[startIdx] = 0;

  const pq: [number, number][] = [[0, startIdx]];
  const visitedOrder: number[] = [];
  let maxCost = 1;

  while (pq.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[bestPos][0]) bestPos = i;
    const [d, u] = pq.splice(bestPos, 1)[0];
    if (visited[u]) continue;
    visited[u] = 1;
    visitedOrder.push(u);
    if (d > maxCost && d < 1e8) maxCost = d;

    const ux = u % cols;
    const uy = (u - ux) / cols;
    for (let k = 0; k < DIRS.length; k++) {
      const [dx, dy, stepLen] = DIRS[k];
      const nx = ux + dx;
      const ny = uy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const v = ny * cols + nx;
      if (visited[v] || cells[v].blocked) continue;
      const nd = d + stepLen * cells[v].cost;
      if (nd < dist[v]) {
        dist[v] = nd;
        parent[v] = u;
        pq.push([nd, v]);
      }
    }
  }

  const treePaths: number[][] = [];
  for (const tidx of targetIndices) {
    const p = reconstruct(parent, startIdx, tidx);
    if (p.length > 1) treePaths.push(p);
  }
  const finalPath = reconstruct(parent, startIdx, goalIdx);

  return {
    visitedOrder,
    costMap: dist,
    maxCost,
    treePaths,
    finalPath,
    pathCost: dist[goalIdx] < 1e8 ? Number(dist[goalIdx].toFixed(1)) : 0,
    nodesExplored: visitedOrder.length,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

/** 4. Real Greedy Best-First Search (pure heuristic h(n)) */
export function runGreedyBestFirst(grid: UrbanGrid): SearchTrace {
  const t0 = performance.now();
  const { cols, rows, cells, startIdx, goalIdx } = grid;
  const total = cols * rows;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const gxGoal = goalIdx % cols;
  const gyGoal = (goalIdx - gxGoal) / cols;
  const h = (idx: number) => Math.hypot((idx % cols) - gxGoal, Math.floor(idx / cols) - gyGoal);

  const open: [number, number][] = [[h(startIdx), startIdx]];
  const visitedOrder: number[] = [];

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bestPos][0]) bestPos = i;
    const u = open.splice(bestPos, 1)[0][1];
    if (visited[u]) continue;
    visited[u] = 1;
    visitedOrder.push(u);
    if (u === goalIdx) break;

    const ux = u % cols;
    const uy = (u - ux) / cols;
    for (let k = 0; k < DIRS.length; k++) {
      const nx = ux + DIRS[k][0];
      const ny = uy + DIRS[k][1];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const v = ny * cols + nx;
      if (visited[v] || cells[v].blocked) continue;
      if (parent[v] === -1) parent[v] = u;
      open.push([h(v), v]);
    }
  }
  const finalPath = reconstruct(parent, startIdx, goalIdx);
  return {
    visitedOrder,
    finalPath,
    pathCost: measurePathCost(grid, finalPath),
    nodesExplored: visitedOrder.length,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

/** 5. Real A* Heuristic Search: f(n) = g(n) + h(n) */
export function runAStar(grid: UrbanGrid, customGoalIdx?: number): SearchTrace {
  const t0 = performance.now();
  const { cols, rows, cells, startIdx } = grid;
  const goalIdx = customGoalIdx ?? grid.goalIdx;
  const total = cols * rows;
  const gScore = new Float32Array(total).fill(1e9);
  const fScore = new Float32Array(total).fill(1e9);
  const parent = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);

  const gxGoal = goalIdx % cols;
  const gyGoal = (goalIdx - gxGoal) / cols;
  const h = (idx: number) => Math.hypot((idx % cols) - gxGoal, Math.floor(idx / cols) - gyGoal) * 0.84;

  gScore[startIdx] = 0;
  fScore[startIdx] = h(startIdx);
  const open: [number, number][] = [[fScore[startIdx], startIdx]];
  const visitedOrder: number[] = [];

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bestPos][0]) bestPos = i;
    const u = open.splice(bestPos, 1)[0][1];
    if (closed[u]) continue;
    closed[u] = 1;
    visitedOrder.push(u);
    if (u === goalIdx) break;

    const ux = u % cols;
    const uy = (u - ux) / cols;
    for (let k = 0; k < DIRS.length; k++) {
      const [dx, dy, stepLen] = DIRS[k];
      const nx = ux + dx;
      const ny = uy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const v = ny * cols + nx;
      if (closed[v] || cells[v].blocked) continue;
      const tentative = gScore[u] + stepLen * cells[v].cost;
      if (tentative < gScore[v]) {
        parent[v] = u;
        gScore[v] = tentative;
        fScore[v] = tentative + h(v);
        open.push([fScore[v], v]);
      }
    }
  }

  const finalPath = reconstruct(parent, startIdx, goalIdx);
  return {
    visitedOrder,
    finalPath,
    pathCost: gScore[goalIdx] < 1e8 ? Number(gScore[goalIdx].toFixed(1)) : 0,
    nodesExplored: visitedOrder.length,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

/** 6. Real Bidirectional A* (Forward Depot beam + Backward Target beam meeting mid-city) */
export function runBidirectionalAStar(grid: UrbanGrid): SearchTrace {
  const t0 = performance.now();
  const { cols, rows, cells, startIdx, goalIdx } = grid;
  const total = cols * rows;

  const gF = new Float32Array(total).fill(1e9);
  const gB = new Float32Array(total).fill(1e9);
  const pF = new Int32Array(total).fill(-1);
  const pB = new Int32Array(total).fill(-1);
  const cF = new Uint8Array(total);
  const cB = new Uint8Array(total);

  const sx = startIdx % cols;
  const sy = (startIdx - sx) / cols;
  const gx = goalIdx % cols;
  const gy = (goalIdx - gx) / cols;
  const hToGoal = (idx: number) => Math.hypot((idx % cols) - gx, Math.floor(idx / cols) - gy) * 0.84;
  const hToStart = (idx: number) => Math.hypot((idx % cols) - sx, Math.floor(idx / cols) - sy) * 0.84;

  gF[startIdx] = 0;
  gB[goalIdx] = 0;
  const openF: [number, number][] = [[hToGoal(startIdx), startIdx]];
  const openB: [number, number][] = [[hToStart(goalIdx), goalIdx]];
  const visitedF: number[] = [];
  const visitedB: number[] = [];
  let meet = -1;
  let bestTotal = 1e9;

  while (openF.length > 0 && openB.length > 0) {
    // Expand forward step
    let bPos = 0;
    for (let i = 1; i < openF.length; i++) if (openF[i][0] < openF[bPos][0]) bPos = i;
    const uF = openF.splice(bPos, 1)[0][1];
    if (!cF[uF]) {
      cF[uF] = 1;
      visitedF.push(uF);
      if (cB[uF] && gF[uF] + gB[uF] < bestTotal) {
        bestTotal = gF[uF] + gB[uF];
        meet = uF;
        break;
      }
      const ux = uF % cols;
      const uy = (uF - ux) / cols;
      for (let k = 0; k < DIRS.length; k++) {
        const [dx, dy, stepLen] = DIRS[k];
        const nx = ux + dx;
        const ny = uy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const v = ny * cols + nx;
        if (cF[v] || cells[v].blocked) continue;
        const t = gF[uF] + stepLen * cells[v].cost;
        if (t < gF[v]) {
          pF[v] = uF;
          gF[v] = t;
          openF.push([t + hToGoal(v), v]);
        }
      }
    }

    // Expand backward step
    bPos = 0;
    for (let i = 1; i < openB.length; i++) if (openB[i][0] < openB[bPos][0]) bPos = i;
    const uB = openB.splice(bPos, 1)[0][1];
    if (!cB[uB]) {
      cB[uB] = 1;
      visitedB.push(uB);
      if (cF[uB] && gF[uB] + gB[uB] < bestTotal) {
        bestTotal = gF[uB] + gB[uB];
        meet = uB;
        break;
      }
      const ux = uB % cols;
      const uy = (uB - ux) / cols;
      for (let k = 0; k < DIRS.length; k++) {
        const [dx, dy, stepLen] = DIRS[k];
        const nx = ux + dx;
        const ny = uy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const v = ny * cols + nx;
        if (cB[v] || cells[v].blocked) continue;
        const t = gB[uB] + stepLen * cells[v].cost;
        if (t < gB[v]) {
          pB[v] = uB;
          gB[v] = t;
          openB.push([t + hToStart(v), v]);
        }
      }
    }
  }

  let finalPath: number[] = [];
  if (meet !== -1) {
    const left = reconstruct(pF, startIdx, meet);
    const right: number[] = [];
    let cur = pB[meet];
    let guard = 0;
    while (cur !== -1 && guard++ < 500) {
      right.push(cur);
      if (cur === goalIdx) break;
      cur = pB[cur];
    }
    finalPath = [...left, ...right];
  }

  return {
    visitedOrder: visitedF,
    visitedOrderBack: visitedB,
    finalPath,
    pathCost: measurePathCost(grid, finalPath),
    nodesExplored: visitedF.length + visitedB.length,
    meetingIdx: meet,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

/** 7. Real Floyd-Warshall All-Pairs Shortest-Path DP over Depot + key delivery hubs */
export function runFloydWarshall(depots: Depot[], routes: RoutePlan[]): FloydResult {
  const nodes: { id: string; label: string; lat: number; lng: number }[] = [];
  if (depots[0]) nodes.push({ id: depots[0].id, label: depots[0].id, lat: depots[0].lat, lng: depots[0].lng });
  for (const r of routes) {
    if (r.stops[0] && nodes.length < 8) {
      nodes.push({ id: r.stops[0].id, label: r.stops[0].id, lat: r.stops[0].lat, lng: r.stops[0].lng });
    }
    const last = r.stops[r.stops.length - 1];
    if (last && last.id !== r.stops[0]?.id && nodes.length < 8) {
      nodes.push({ id: last.id, label: last.id, lat: last.lat, lng: last.lng });
    }
  }

  const n = nodes.length;
  const dist: number[][] = Array.from({ length: n }, () => Array(n).fill(Infinity));
  const hKm = (i: number, j: number) => {
    const r = 6371;
    const dLat = ((nodes[j].lat - nodes[i].lat) * Math.PI) / 180;
    const dLng = ((nodes[j].lng - nodes[i].lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((nodes[i].lat * Math.PI) / 180) *
        Math.cos((nodes[j].lat * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    return 2 * r * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a)))) * 1.28;
  };

  for (let i = 0; i < n; i++) {
    dist[i][i] = 0;
    for (let j = i + 1; j < n; j++) {
      // Sparse initial road links so Floyd-Warshall genuinely relaxes indirect routes
      const direct = hKm(i, j);
      const keepDirect = i === 0 || j === 0 || (i + j) % 2 === 1;
      if (keepDirect) {
        dist[i][j] = direct;
        dist[j][i] = direct;
      }
    }
  }

  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (dist[i][k] + dist[k][j] < dist[i][j]) {
          dist[i][j] = dist[i][k] + dist[k][j];
        }
      }
    }
  }

  const matrixKm = dist.map((row) => row.map((v) => (Number.isFinite(v) ? Number(v.toFixed(1)) : 0)));
  const arcs: { i: number; j: number; km: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      arcs.push({ i, j, km: matrixKm[i][j] });
    }
  }
  return { nodes, matrixKm, arcs };
}

/** 8. Naive Nearest-Neighbor greedy tour baseline for side-by-side 3D comparison */
export function buildGreedyPath(depots: Depot[], routes: RoutePlan[]): { lat: number; lng: number }[] {
  if (!depots.length || !routes.length) return [];
  const allStops = routes.flatMap((r) => r.stops.map((s) => ({ lat: s.lat, lng: s.lng })));
  if (!allStops.length) return [];

  const depot = depots[0];
  const unvisited = [...allStops];
  const path: { lat: number; lng: number }[] = [{ lat: depot.lat, lng: depot.lng }];
  let cur = { lat: depot.lat, lng: depot.lng };

  while (unvisited.length > 0) {
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < unvisited.length; i++) {
      const d = Math.hypot(unvisited[i].lat - cur.lat, unvisited[i].lng - cur.lng);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    cur = unvisited.splice(bestI, 1)[0];
    path.push(cur);
  }
  path.push({ lat: depot.lat, lng: depot.lng });
  return path;
}

/** Executes ALL 6 grid pathfinders on the exact same instance for the live Algorithm Race table */
export function buildAlgorithmRace(
  bfs: SearchTrace,
  dfs: SearchTrace,
  dijkstra: DijkstraTrace,
  bestFirst: SearchTrace,
  astar: SearchTrace,
  biAstar: SearchTrace
): RaceRow[] {
  const ref = Math.max(bfs.nodesExplored, dijkstra.nodesExplored, 1);
  const pct = (n: number) => Math.max(0, Math.round((1 - n / ref) * 100));

  return [
    {
      id: "bi_astar",
      name: "Bidirectional A*",
      formula: "f_F + f_B meet",
      nodesExplored: biAstar.nodesExplored,
      pathSteps: biAstar.finalPath.length,
      pathCost: biAstar.pathCost,
      optimal: "Yes (weighted)",
      prunedPct: pct(biAstar.nodesExplored),
      complexity: "O(b^(d/2))",
      color: "#E7F72E",
      runtimeMs: biAstar.runtimeMs,
    },
    {
      id: "astar",
      name: "A* Heuristic",
      formula: "f(n)=g(n)+h(n)",
      nodesExplored: astar.nodesExplored,
      pathSteps: astar.finalPath.length,
      pathCost: astar.pathCost,
      optimal: "Yes (weighted)",
      prunedPct: pct(astar.nodesExplored),
      complexity: "O(E log V)",
      color: "#C4D600",
      runtimeMs: astar.runtimeMs,
    },
    {
      id: "best_first",
      name: "Greedy Best-First",
      formula: "min h(n)",
      nodesExplored: bestFirst.nodesExplored,
      pathSteps: bestFirst.finalPath.length,
      pathCost: bestFirst.pathCost,
      optimal: "Heuristic",
      prunedPct: pct(bestFirst.nodesExplored),
      complexity: "O(E log V)",
      color: "#F59E0B",
      runtimeMs: bestFirst.runtimeMs,
    },
    {
      id: "dijkstra",
      name: "Dijkstra UCS",
      formula: "dist[v]≤dist[u]+w",
      nodesExplored: dijkstra.nodesExplored,
      pathSteps: dijkstra.finalPath.length,
      pathCost: dijkstra.pathCost,
      optimal: "Yes (weighted)",
      prunedPct: pct(dijkstra.nodesExplored),
      complexity: "O((V+E) log V)",
      color: "#38BDF8",
      runtimeMs: dijkstra.runtimeMs,
    },
    {
      id: "bfs",
      name: "BFS (Level-Order)",
      formula: "FIFO Queue",
      nodesExplored: bfs.nodesExplored,
      pathSteps: bfs.finalPath.length,
      pathCost: bfs.pathCost,
      optimal: "Unweighted",
      prunedPct: pct(bfs.nodesExplored),
      complexity: "O(V + E)",
      color: "#A78BFA",
      runtimeMs: bfs.runtimeMs,
    },
    {
      id: "dfs",
      name: "DFS (Backtracking)",
      formula: "LIFO Stack",
      nodesExplored: dfs.nodesExplored,
      pathSteps: dfs.finalPath.length,
      pathCost: dfs.pathCost,
      optimal: "No",
      prunedPct: pct(dfs.nodesExplored),
      complexity: "O(V + E)",
      color: "#F43F5E",
      runtimeMs: dfs.runtimeMs,
    },
  ];
}
