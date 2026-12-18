import type { Depot, RoutePlan } from "../types";

export type AlgoLayer = "ils" | "astar" | "dijkstra" | "greedy" | "all";

export interface GridCell {
  gx: number;
  gy: number;
  cost: number; // road traversal cost (lower on arterials, higher in dense core / obstacles)
  blocked: boolean;
  height: number; // subtle architectural block extrusion
}

export interface UrbanGrid {
  cols: number;
  rows: number;
  cells: GridCell[];
  startIdx: number;
  goalIdx: number;
}

export interface DijkstraTrace {
  visitedOrder: number[];
  costMap: Float32Array;
  parentMap: Int32Array;
  maxCost: number;
  treePaths: number[][];
}

export interface AStarTrace {
  visitedOrder: number[];
  parentMap: Int32Array;
  finalPath: number[];
  pathCost: number;
  nodesExplored: number;
}

function hash2d(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

/** Builds a weighted 28x22 urban street lattice around the depot & stop centroids */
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
      const isArterial = gx % 5 === 2 || gy % 5 === 1 || Math.abs(gx - startGx) === 0 || Math.abs(gy - startGy) === 0;
      const n = hash2d(gx + seedOffset, gy + seedOffset * 3);

      // Scatter light architectural obstacle blocks off arterials so A* & Dijkstra visibly route around them
      const isProtected =
        (Math.abs(gx - startGx) <= 1 && Math.abs(gy - startGy) <= 1) ||
        (Math.abs(gx - goalGx) <= 1 && Math.abs(gy - goalGy) <= 1);
      const blocked = !isArterial && !isProtected && n > 0.87;

      const density = Math.max(0.08, Math.exp(-distCore * distCore * 2.1));
      const cost = blocked ? 999 : isArterial ? 0.85 : 1.0 + density * 1.15 + n * 0.45;
      const height = blocked
        ? 18 + density * 46 + n * 18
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

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [-1, 1, 1.414],
  [1, -1, 1.414],
  [-1, -1, 1.414],
];

/** Real Dijkstra shortest-path wave expansion from the depot cell */
export function runDijkstra(grid: UrbanGrid, targetIndices: number[] = []): DijkstraTrace {
  const { cols, rows, cells, startIdx } = grid;
  const total = cols * rows;
  const dist = new Float32Array(total);
  const parent = new Int32Array(total);
  const visited = new Uint8Array(total);
  dist.fill(1e9);
  parent.fill(-1);
  dist[startIdx] = 0;

  const pq: [number, number][] = [[0, startIdx]];
  const visitedOrder: number[] = [];
  let maxCost = 1;

  while (pq.length > 0) {
    // Small graph (~616 nodes): pop min entry cleanly
    let bestPos = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i][0] < pq[bestPos][0]) bestPos = i;
    }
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

  // Reconstruct shortest-path tree rays to key stops
  const treePaths: number[][] = [];
  for (const tidx of targetIndices) {
    if (tidx < 0 || tidx >= total || parent[tidx] === -1) continue;
    const path: number[] = [];
    let cur = tidx;
    let guard = 0;
    while (cur !== -1 && guard++ < 120) {
      path.push(cur);
      if (cur === startIdx) break;
      cur = parent[cur];
    }
    if (path.length > 1) treePaths.push(path.reverse());
  }

  return { visitedOrder, costMap: dist, parentMap: parent, maxCost, treePaths };
}

/** Real A* guided shortest-path search: f(n) = g(n) + h(n) */
export function runAStar(grid: UrbanGrid, customGoalIdx?: number): AStarTrace {
  const { cols, rows, cells, startIdx } = grid;
  const goalIdx = customGoalIdx ?? grid.goalIdx;
  const total = cols * rows;
  const gScore = new Float32Array(total);
  const fScore = new Float32Array(total);
  const parent = new Int32Array(total);
  const closed = new Uint8Array(total);
  gScore.fill(1e9);
  fScore.fill(1e9);
  parent.fill(-1);

  const gxGoal = goalIdx % cols;
  const gyGoal = (goalIdx - gxGoal) / cols;
  const h = (idx: number) => {
    const x = idx % cols;
    const y = (idx - x) / cols;
    return Math.hypot(x - gxGoal, y - gyGoal) * 0.92;
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = h(startIdx);
  const open: [number, number][] = [[fScore[startIdx], startIdx]];
  const visitedOrder: number[] = [];

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i][0] < open[bestPos][0]) bestPos = i;
    }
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

  const finalPath: number[] = [];
  let cur = goalIdx;
  let guard = 0;
  while (cur !== -1 && guard++ < 150) {
    finalPath.push(cur);
    if (cur === startIdx) break;
    cur = parent[cur];
  }
  finalPath.reverse();

  return {
    visitedOrder,
    parentMap: parent,
    finalPath,
    pathCost: gScore[goalIdx] < 1e8 ? gScore[goalIdx] : 0,
    nodesExplored: visitedOrder.length,
  };
}

/** Real naive Nearest-Neighbor greedy tour for side-by-side 3D visual contrast vs PyVRP */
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
