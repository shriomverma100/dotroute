import React from "react";
import { motion } from "motion/react";
import type { ConvergencePoint } from "../types";
import { HARDWARE_SPRING, SHEET_EASE } from "./MotionPrimitives";

export const ConvergenceChart: React.FC<{
  points: ConvergencePoint[];
  height?: number;
  dark?: boolean;
}> = ({ points, height = 220, dark = false }) => {
  if (points.length === 0) {
    return (
      <div className="flex h-[180px] items-center justify-center rounded-2xl border border-dashed border-[#D6D6CE] text-[12px] text-[#7A7A73]">
        Run PyVRP solver to render live convergence telemetry.
      </div>
    );
  }

  const W = 640;
  const H = height;
  const PL = 56;
  const PR = 18;
  const PT = 20;
  const PB = 34;

  const maxIter = Math.max(...points.map((p) => p.iter), 1);
  const allVals = points.flatMap((p) => [p.best_cost, p.current_cost]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const pad = Math.max(20, (rawMax - rawMin) * 0.14);
  const yMin = Math.max(0, rawMin - pad);
  const yMax = rawMax + pad;

  const sx = (iter: number) => PL + (iter / maxIter) * (W - PL - PR);
  const sy = (cost: number) => PT + (1 - (cost - yMin) / Math.max(yMax - yMin, 1)) * (H - PT - PB);

  const bestPath = points.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.iter).toFixed(1)},${sy(p.best_cost).toFixed(1)}`).join(" ");
  const curPath = points.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.iter).toFixed(1)},${sy(p.current_cost).toFixed(1)}`).join(" ");
  const areaPath = `${bestPath} L${sx(points[points.length - 1].iter).toFixed(1)},${H - PB} L${sx(points[0].iter).toFixed(1)},${H - PB} Z`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1];
  const ink = dark ? "#E8E8E2" : "#181817";
  const muted = dark ? "rgba(255,255,255,0.42)" : "rgba(20,20,19,0.42)";
  const line = dark ? "rgba(255,255,255,0.08)" : "rgba(20,20,19,0.08)";
  const animKey = `${points.length}-${points[points.length - 1].best_cost}`;
  const lastX = sx(points[points.length - 1].iter);
  const lastY = sy(points[points.length - 1].best_cost);

  return (
    <svg key={animKey} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
      {gridLines.map((t) => {
        const y = PT + t * (H - PT - PB);
        const val = yMax - t * (yMax - yMin);
        return (
          <g key={t}>
            <line x1={PL} y1={y} x2={W - PR} y2={y} stroke={line} strokeDasharray={t === 1 ? undefined : "3 5"} />
            <text x={PL - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill={muted} fontFamily="JetBrains Mono, monospace">
              {Math.round(val).toLocaleString("en-IN")}
            </text>
          </g>
        );
      })}
      {/* Area fade in */}
      <motion.path
        d={areaPath}
        fill={dark ? "rgba(231,247,46,0.12)" : "rgba(231,247,46,0.34)"}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.7, delay: 0.25 }}
      />
      {/* Current noisy ILS trajectory */}
      <motion.path
        d={curPath}
        fill="none"
        stroke={dark ? "rgba(255,255,255,0.24)" : "rgba(20,20,19,0.18)"}
        strokeWidth="1.2"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.85, ease: SHEET_EASE }}
      />
      {/* Best cost curve */}
      <motion.path
        d={bestPath}
        fill="none"
        stroke={dark ? "#E7F72E" : ink}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.0, ease: SHEET_EASE }}
      />
      {/* Start & End nodes */}
      <circle cx={sx(points[0].iter)} cy={sy(points[0].best_cost)} r="4" fill={dark ? "#F4F4EE" : "#181817"} />
      <motion.g
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.88, ...HARDWARE_SPRING }}
        style={{ transformOrigin: `${lastX}px ${lastY}px` }}
      >
        <circle cx={lastX} cy={lastY} r="9" fill="none" stroke="#E7F72E" strokeWidth="1.4">
          <animate attributeName="r" from="5" to="14" dur="2.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" from="0.8" to="0" dur="2.2s" repeatCount="indefinite" />
        </circle>
        <circle cx={lastX} cy={lastY} r="5" fill="#E7F72E" stroke="#181817" strokeWidth="2" />
      </motion.g>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const x = PL + t * (W - PL - PR);
        const it = Math.round(t * maxIter);
        return (
          <text key={t} x={x} y={H - 12} textAnchor="middle" fontSize="10" fill={muted} fontFamily="JetBrains Mono, monospace">
            {it.toLocaleString()}
          </text>
        );
      })}
      <text x={(PL + W - PR) / 2} y={H - 1} textAnchor="middle" fontSize="9.5" fill={muted} fontFamily="JetBrains Mono, monospace">
        ILS ITERATIONS
      </text>
    </svg>
  );
};

export const CongestionCurveChart: React.FC<{
  series: { hour: number; label: string; multiplier: number; avg_speed_kmh: number }[];
  activeMinute: number;
}> = ({ series, activeMinute }) => {
  if (!series.length) return null;
  const W = 540;
  const H = 165;
  const PL = 38;
  const PR = 16;
  const PT = 18;
  const PB = 28;
  const minH = series[0].hour;
  const maxH = series[series.length - 1].hour;
  const activeHour = activeMinute / 60;
  const sx = (hr: number) => PL + ((hr - minH) / Math.max(maxH - minH, 1)) * (W - PL - PR);
  const sy = (mult: number) => PT + (1 - (mult - 0.85) / 0.9) * (H - PT - PB);

  const lineD = series.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.hour).toFixed(1)},${sy(p.multiplier).toFixed(1)}`).join(" ");
  const activeX = sx(Math.max(minH, Math.min(maxH, activeHour)));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
      {[1.0, 1.3, 1.6].map((v) => (
        <g key={v}>
          <line x1={PL} y1={sy(v)} x2={W - PR} y2={sy(v)} stroke="rgba(20,20,19,0.08)" strokeDasharray="3 4" />
          <text x={PL - 6} y={sy(v) + 3.5} textAnchor="end" fontSize="9.5" fill="#7A7A73" fontFamily="JetBrains Mono, monospace">
            {v.toFixed(1)}x
          </text>
        </g>
      ))}
      <motion.line
        animate={{ x1: activeX, x2: activeX }}
        transition={HARDWARE_SPRING}
        y1={PT}
        y2={H - PB}
        stroke="#D71921"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      <motion.path
        d={lineD}
        fill="none"
        stroke="#181817"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease: SHEET_EASE }}
      />
      {series.map((p) => (
        <circle
          key={p.hour}
          cx={sx(p.hour)}
          cy={sy(p.multiplier)}
          r={Math.abs(p.hour - activeHour) < 0.6 ? 4.2 : 2.6}
          fill={Math.abs(p.hour - activeHour) < 0.6 ? "#E7F72E" : "#181817"}
          stroke="#181817"
          strokeWidth="1"
        />
      ))}
      {series
        .filter((_, i) => i % 2 === 0)
        .map((p) => (
          <text key={`lbl-${p.hour}`} x={sx(p.hour)} y={H - 8} textAnchor="middle" fontSize="9.5" fill="#7A7A73" fontFamily="JetBrains Mono, monospace">
            {p.label.slice(0, 2)}h
          </text>
        ))}
    </svg>
  );
};

export const BenchmarkPlotSvg: React.FC<{
  depots: { idx: number; x: number; y: number }[];
  routes: { route_id: string; points: { x: number; y: number; kind: "depot" | "client" }[] }[];
}> = ({ depots, routes }) => {
  const allPts = [...depots, ...routes.flatMap((r) => r.points)];
  if (!allPts.length) return null;
  const W = 420;
  const H = 260;
  const PAD = 28;
  const minX = Math.min(...allPts.map((p) => p.x));
  const maxX = Math.max(...allPts.map((p) => p.x));
  const minY = Math.min(...allPts.map((p) => p.y));
  const maxY = Math.max(...allPts.map((p) => p.y));
  const sx = (x: number) => PAD + ((x - minX) / Math.max(maxX - minX, 1)) * (W - PAD * 2);
  const sy = (y: number) => PAD + (1 - (y - minY) / Math.max(maxY - minY, 1)) * (H - PAD * 2);

  const colors = ["#F4F4EE", "#E7F72E", "#FF4E54", "#9CA3AF", "#67E8F9", "#FDBA74"];
  const animKey = `${routes.length}-${allPts.length}`;

  return (
    <svg key={animKey} viewBox={`0 0 ${W} ${H}`} className="w-full h-full rounded-2xl bg-[#161615] dot-grid-dark border border-[#2C2C2A]">
      {routes.map((r, ri) => {
        const c = colors[ri % colors.length];
        const d = r.points.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
        return (
          <g key={r.route_id}>
            <motion.path
              d={d}
              fill="none"
              stroke={c}
              strokeWidth="1.7"
              strokeOpacity="0.85"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.75, delay: ri * 0.09, ease: SHEET_EASE }}
            />
            {r.points
              .filter((p) => p.kind === "client")
              .map((p, pi) => (
                <motion.circle
                  key={pi}
                  cx={sx(p.x)}
                  cy={sy(p.y)}
                  r="2.8"
                  fill={c}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.25 + ri * 0.06 + pi * 0.015, ...HARDWARE_SPRING }}
                />
              ))}
          </g>
        );
      })}
      {depots.map((d) => (
        <rect
          key={d.idx}
          x={sx(d.x) - 5.5}
          y={sy(d.y) - 5.5}
          width="11"
          height="11"
          rx="3"
          fill="#E7F72E"
          stroke="#161615"
          strokeWidth="2"
        />
      ))}
    </svg>
  );
};
