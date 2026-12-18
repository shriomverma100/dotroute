import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { api, fmtInr } from "../api";
import type {
  BenchmarkEntry,
  BenchmarkResult,
  BuildingType,
  DwellPrediction,
  PyVRPInfo,
  RunResult,
  WeatherType,
} from "../types";
import { BenchmarkPlotSvg, CongestionCurveChart, ConvergenceChart } from "../components/Charts";
import {
  IconAlert,
  IconBolt,
  IconBuilding,
  IconCheck,
  IconCpu,
  IconLoader,
  IconSpark,
} from "../components/Icons";
import { CountUpMetric, HARDWARE_SPRING, SHEET_EASE } from "../components/MotionPrimitives";

interface EngineViewProps {
  run: RunResult | null;
  pyvrpInfo: PyVRPInfo | null;
  onRunCustomParams: (params: { runtime: number; nbGranular: number; penaltyInc: number }) => void;
  solving: boolean;
}

export const EngineView: React.FC<EngineViewProps> = ({
  run,
  pyvrpInfo,
  onRunCustomParams,
  solving,
}) => {
  const [benchmarks, setBenchmarks] = useState<BenchmarkEntry[]>([]);
  const [selectedBench, setSelectedBench] = useState("C201R0.25");
  const [benchRuntime, setBenchRuntime] = useState(1.2);
  const [benchResult, setBenchResult] = useState<BenchmarkResult | null>(null);
  const [benchRunning, setBenchRunning] = useState(false);

  // Advanced PyVRP ILS parameter sliders
  const [customRuntime, setCustomRuntime] = useState(2.5);
  const [nbGranular, setNbGranular] = useState(25);
  const [penaltyInc, setPenaltyInc] = useState(1.5);

  // Interactive AI Dwell-Time Predictor tester
  const [dwPackages, setDwPackages] = useState(4);
  const [dwWeight, setDwWeight] = useState(9.5);
  const [dwBuilding, setDwBuilding] = useState<BuildingType>("apartment");
  const [dwFloor, setDwFloor] = useState(6);
  const [dwParking, setDwParking] = useState(0.62);
  const [dwCold, setDwCold] = useState(false);
  const [dwWeather, setDwWeather] = useState<WeatherType>("rain");
  const [dwSig, setDwSig] = useState(true);
  const [dwellRes, setDwellRes] = useState<DwellPrediction | null>(null);

  useEffect(() => {
    api.listBenchmarks().then((res) => setBenchmarks(res.benchmarks)).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api
        .predictDwell({
          packages: dwPackages,
          weight_kg: dwWeight,
          building_type: dwBuilding,
          floor_level: dwFloor,
          parking_difficulty: dwParking,
          cold_chain: dwCold,
          weather: dwWeather,
          signature_required: dwSig,
          baseline_min: 5.0,
        })
        .then((res) => {
          if (alive) setDwellRes(res);
        })
        .catch(() => {});
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [dwPackages, dwWeight, dwBuilding, dwFloor, dwParking, dwCold, dwWeather, dwSig]);

  const handleRunBench = async () => {
    setBenchRunning(true);
    try {
      const res = await api.runBenchmark(selectedBench, benchRuntime, 42);
      setBenchResult(res);
    } finally {
      setBenchRunning(false);
    }
  };

  return (
    <div className="space-y-7 pb-14 pt-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#181817] px-3 py-1 font-mono-num text-[11px] text-[#E7F72E]">
            <IconCpu size={13} />
            <span>PyVRP Iterated Local Search + ML Observatory</span>
          </div>
          <h1 className="mt-3 text-[36px] sm:text-[44px] font-normal leading-tight tracking-[-0.035em] text-[#141413]">
            Engine & AI lab
          </h1>
        </div>
        {pyvrpInfo && (
          <div className="gv-card px-4 py-2.5 font-mono-num text-[11px] text-[#4E4E49] flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#141413]">vendor/PyVRP</span>
            <span>commit {pyvrpInfo.commit}</span>
            <span>·</span>
            <span>v{pyvrpInfo.installed_version}</span>
            <span>·</span>
            <span>{pyvrpInfo.instance_count} bundled instances</span>
          </div>
        )}
      </div>

      {/* Top Row: Live Convergence Curve (Obsidian Hardware Card) + AI Route Explainer */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-[24px] bg-[#181817] p-6 text-[#F8F8F5] dot-grid-dark border border-[#2C2C2A]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9E9E96]">
                Objective Convergence
              </div>
              <h2 className="mt-0.5 text-[18px] font-medium text-white">
                {run ? `${run.solver.num_iterations.toLocaleString()} ILS iterations · ${run.solver.runtime_s.toFixed(2)}s` : "Awaiting run"}
              </h2>
            </div>
            {run && (
              <div className="flex items-center gap-3 font-mono-num text-[11px]">
                <span className="flex items-center gap-1.5 text-[#E7F72E]">
                  <span className="h-2 w-2 rounded-full bg-[#E7F72E]" /> Best INR
                </span>
                <span className="flex items-center gap-1.5 text-[#9A9A92]">
                  <span className="h-2 w-2 rounded-full bg-[#686862]" /> Current
                </span>
              </div>
            )}
          </div>
          <ConvergenceChart points={run?.convergence ?? []} dark height={240} />
          {run && (
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-[#2E2E2B] pt-4 font-mono-num text-[11px]">
              <div>
                <div className="text-[#8E8E86]">Baseline Greedy</div>
                <div className="text-[16px] font-semibold text-white mt-0.5">
                  {fmtInr(run.comparison.baseline.total_cost_inr)}
                </div>
              </div>
              <div>
                <div className="text-[#8E8E86]">PyVRP Optimal</div>
                <div className="text-[16px] font-semibold text-[#E7F72E] mt-0.5">
                  {fmtInr(run.kpis.total_cost_inr)}
                </div>
              </div>
              <div>
                <div className="text-[#8E8E86]">Net Reduction</div>
                <div className="text-[16px] font-semibold text-[#E7F72E] mt-0.5">
                  -{run.comparison.cost_saved_pct.toFixed(1)}% ({run.comparison.distance_saved_km} km)
                </div>
              </div>
            </div>
          )}
        </div>

        {/* AI Diagnostic Explainer */}
        <div className="gv-card p-6 lg:col-span-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#141413]">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E7F72E] text-[#141413]">
                <IconSpark size={14} />
              </span>
              <span>AI Route Diagnostics</span>
            </div>
            <h2 className="mt-3 text-[16px] font-semibold tracking-[-0.015em] text-[#141413]">
              {run?.explainer.headline ?? "Run solver to inspect AI diagnostics"}
            </h2>
            <ul className="mt-4 space-y-2.5">
              {(run?.explainer.highlights ?? []).map((h, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[13px] leading-snug text-[#3F3F3A]">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#E7F72E] text-[#141413]">
                    <IconCheck size={10} />
                  </span>
                  <span>{h}</span>
                </li>
              ))}
              {(run?.explainer.warnings ?? []).map((w, i) => (
                <li key={`w-${i}`} className="flex items-start gap-2.5 text-[13px] leading-snug text-[#7C3A06]">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#FEF3E2] text-[#B45309]">
                    <IconAlert size={10} />
                  </span>
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>

          {run && (
            <div className="grid grid-cols-3 gap-2 border-t border-[#E4E4DC] pt-4 font-mono-num text-[11px]">
              <div className="rounded-xl bg-[#EFEFEA] p-2.5">
                <div className="text-[#6E6E67]">Load spread</div>
                <div className="font-semibold text-[#141413] mt-0.5">{run.explainer.load_spread_pct}%</div>
              </div>
              <div className="rounded-xl bg-[#EFEFEA] p-2.5">
                <div className="text-[#6E6E67]">Tight stops</div>
                <div className="font-semibold text-[#141413] mt-0.5">{run.explainer.tight_stop_count}</div>
              </div>
              <div className="rounded-xl bg-[#EFEFEA] p-2.5">
                <div className="text-[#6E6E67]">Late stops</div>
                <div className={`font-semibold mt-0.5 ${run.explainer.late_stop_count > 0 ? "text-[#D71921]" : "text-[#141413]"}`}>
                  {run.explainer.late_stop_count}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Middle Row: Interactive ML Dwell-Time Predictor + Diurnal Traffic Curve */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="gv-card p-6 lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
                Ridge Regression · n={run?.ai_dwell_model.samples_trained ?? 1200} logs
              </div>
              <h2 className="mt-0.5 text-[18px] font-semibold tracking-[-0.015em] text-[#141413]">
                Live stop dwell-time predictor
              </h2>
            </div>
            <div className="rounded-full bg-[#F4F9CC] border border-[#CBDC24] px-3 py-1 font-mono-num text-[11px] font-semibold text-[#141413]">
              R² = {run?.ai_dwell_model.train_r2 ?? 0.97} · RMSE {run?.ai_dwell_model.train_rmse_min ?? 0.59}m
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-3.5 text-[12.5px]">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">Building type</span>
                  <IconBuilding size={13} className="text-[#5C5C57]" />
                </div>
                <select
                  value={dwBuilding}
                  onChange={(e) => setDwBuilding(e.target.value as BuildingType)}
                  className="w-full rounded-xl border border-[#D4D4CC] bg-white px-3 py-2 text-[12.5px] font-medium focus:border-[#181817] focus:outline-none"
                >
                  <option value="locker">Smart Locker</option>
                  <option value="house">Independent Home</option>
                  <option value="warehouse">Retail / Warehouse</option>
                  <option value="commercial">Office / Commercial</option>
                  <option value="apartment">High-Rise Apartment</option>
                  <option value="hospital">Clinic / Hospital</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">Packages</span>
                  <span className="font-mono-num font-semibold">{dwPackages}</span>
                </div>
                <input type="range" min={1} max={14} value={dwPackages} onChange={(e) => setDwPackages(Number(e.target.value))} className="dr-slider" />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">Cargo weight</span>
                  <span className="font-mono-num font-semibold">{dwWeight.toFixed(1)} kg</span>
                </div>
                <input type="range" min={1} max={55} step={0.5} value={dwWeight} onChange={(e) => setDwWeight(Number(e.target.value))} className="dr-slider" />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">Floor level</span>
                  <span className="font-mono-num font-semibold">F{dwFloor}</span>
                </div>
                <input type="range" min={0} max={14} value={dwFloor} onChange={(e) => setDwFloor(Number(e.target.value))} className="dr-slider" />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">Parking difficulty</span>
                  <span className="font-mono-num font-semibold">{Math.round(dwParking * 100)}%</span>
                </div>
                <input type="range" min={0} max={1} step={0.05} value={dwParking} onChange={(e) => setDwParking(Number(e.target.value))} className="dr-slider" />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDwCold((v) => !v)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
                    dwCold ? "border-[#181817] bg-[#181817] text-[#E7F72E]" : "border-[#D4D4CC] bg-white text-[#5C5C57]"
                  }`}
                >
                  Cold-chain
                </button>
                <button
                  type="button"
                  onClick={() => setDwSig((v) => !v)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
                    dwSig ? "border-[#181817] bg-[#181817] text-[#E7F72E]" : "border-[#D4D4CC] bg-white text-[#5C5C57]"
                  }`}
                >
                  Signature OTP
                </button>
                <select
                  value={dwWeather}
                  onChange={(e) => setDwWeather(e.target.value as WeatherType)}
                  className="rounded-full border border-[#D4D4CC] bg-white px-2.5 py-1 text-[11px] font-medium"
                >
                  <option value="clear">Clear</option>
                  <option value="fog">Fog</option>
                  <option value="rain">Rain</option>
                  <option value="heavy_rain">Monsoon</option>
                </select>
              </div>
            </div>

            {/* Live prediction readout + feature attribution bars */}
            <div className="rounded-2xl border border-[#E3E3DC] bg-[#F2F2EC] p-4 flex flex-col justify-between">
              <div>
                <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
                  Predicted stop duration
                </div>
                <div className="mt-1.5 flex items-baseline gap-2.5">
                  <span className="font-dot text-[46px] font-bold leading-none text-[#141413]">
                    {dwellRes ? <CountUpMetric value={dwellRes.predicted_min} decimals={1} /> : "—"}
                  </span>
                  <span className="font-mono-num text-[13px] text-[#5C5C57]">min</span>
                  {dwellRes && (
                    <span className="ml-auto rounded-full bg-[#E7F72E] px-2.5 py-0.5 font-mono-num text-[10px] font-semibold text-[#141413]">
                      {dwellRes.delta_vs_static_min >= 0 ? "+" : ""}
                      {dwellRes.delta_vs_static_min}m vs 5m static
                    </span>
                  )}
                </div>
                {dwellRes && (
                  <div className="font-mono-num mt-1 text-[10.5px] text-[#6E6E67]">
                    90% CI: [{dwellRes.confidence_low_min}m – {dwellRes.confidence_high_min}m]
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2">
                <div className="font-mono-num text-[9.5px] uppercase tracking-[0.1em] text-[#7A7A72]">
                  Feature contributions (minutes)
                </div>
                {(dwellRes?.attributions ?? []).slice(0, 6).map((a) => {
                  const pct = Math.min(100, (Math.abs(a.delta_min) / 3.5) * 100);
                  const pos = a.delta_min >= 0;
                  return (
                    <div key={a.feature} className="space-y-0.5">
                      <div className="flex justify-between font-mono-num text-[10px]">
                        <span className="text-[#3E3E39]">{a.label}</span>
                        <span className={pos ? "text-[#141413]" : "text-[#576700]"}>
                          {pos ? "+" : ""}
                          {a.delta_min.toFixed(2)}m
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#DFDFD7] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.35, ease: SHEET_EASE }}
                          className="h-full rounded-full"
                          style={{ backgroundColor: pos ? "#181817" : "#9BB100" }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Diurnal congestion + Advanced PyVRP ILS knobs */}
        <div className="lg:col-span-5 space-y-5">
          <div className="gv-card p-6">
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
                  Diurnal traffic factor
                </div>
                <h2 className="text-[16px] font-semibold text-[#141413]">
                  Urban speed multiplier curve
                </h2>
              </div>
              {run && (
                <span className="font-mono-num text-[11px] rounded-full bg-[#FBE8E9] text-[#D71921] px-2.5 py-0.5 font-semibold">
                  {run.traffic.diurnal_multiplier.toFixed(2)}x @ {run.config.departure_label}
                </span>
              )}
            </div>
            <CongestionCurveChart
              series={run?.traffic.congestion_curve ?? []}
              activeMinute={run?.config.departure_minute ?? 540}
            />
          </div>

          <div className="gv-card p-6 space-y-4">
            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
                Native PyVRP SolveParams
              </div>
              <h2 className="text-[16px] font-semibold text-[#141413]">
                Tune Iterated Local Search
              </h2>
            </div>

            <div className="space-y-3 text-[12px]">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">MaxRuntime budget</span>
                  <span className="font-mono-num font-semibold">{customRuntime.toFixed(1)}s</span>
                </div>
                <input type="range" min={0.5} max={10} step={0.5} value={customRuntime} onChange={(e) => setCustomRuntime(Number(e.target.value))} className="dr-slider" />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">NeighbourhoodParams.num_neighbours</span>
                  <span className="font-mono-num font-semibold">{nbGranular}</span>
                </div>
                <input type="range" min={6} max={50} step={1} value={nbGranular} onChange={(e) => setNbGranular(Number(e.target.value))} className="dr-slider" />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#5C5C57]">PenaltyParams.penalty_increase</span>
                  <span className="font-mono-num font-semibold">{penaltyInc.toFixed(2)}x</span>
                </div>
                <input type="range" min={1.1} max={2.5} step={0.05} value={penaltyInc} onChange={(e) => setPenaltyInc(Number(e.target.value))} className="dr-slider" />
              </div>
            </div>

            <button
              type="button"
              disabled={solving}
              onClick={() => onRunCustomParams({ runtime: customRuntime, nbGranular, penaltyInc })}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#181817] py-2.5 text-[13px] font-semibold text-[#E7F72E] hover:bg-[#2C2C2A] disabled:opacity-60 cursor-pointer"
            >
              {solving ? <IconLoader size={14} /> : <IconBolt size={14} />}
              <span>{solving ? "Running tuned ILS…" : "Re-solve with tuned params"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom: VRPLIB Benchmark Runner straight from vendor/PyVRP */}
      <section className="gv-card p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#6E6E67]">
              Standard academic validation · pyvrp.read()
            </div>
            <h2 className="mt-1 text-[24px] font-normal tracking-[-0.025em] text-[#141413]">
              VRPLIB & Solomon benchmark runner
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedBench}
              onChange={(e) => setSelectedBench(e.target.value)}
              className="rounded-full border border-[#D4D4CC] bg-white px-4 py-2 text-[12.5px] font-medium focus:border-[#181817] focus:outline-none"
            >
              {benchmarks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.category})
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 rounded-full border border-[#D4D4CC] bg-white px-3 py-1.5 font-mono-num text-[11px]">
              <span className="text-[#6E6E67]">Budget:</span>
              <input
                type="number"
                min={0.5}
                max={6}
                step={0.5}
                value={benchRuntime}
                onChange={(e) => setBenchRuntime(Math.max(0.5, Math.min(6, Number(e.target.value) || 1)))}
                className="w-11 text-center font-semibold focus:outline-none"
              />
              <span>s</span>
            </div>
            <button
              type="button"
              disabled={benchRunning}
              onClick={handleRunBench}
              className="flex items-center gap-2 rounded-full bg-[#E7F72E] px-5 py-2 text-[13px] font-semibold text-[#141413] hover:bg-[#DCF01D] disabled:opacity-60 cursor-pointer"
            >
              {benchRunning ? <IconLoader size={14} /> : <IconCpu size={14} />}
              <span>{benchRunning ? "Running…" : "Run benchmark"}</span>
            </button>
          </div>
        </div>

        {benchResult ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-center">
            <div className="lg:col-span-5 h-[260px]">
              <BenchmarkPlotSvg depots={benchResult.depots} routes={benchResult.routes} />
            </div>
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-[#EFEFEA] p-3.5">
                  <div className="font-mono-num text-[10px] text-[#6E6E67]">Cost</div>
                  <div className="font-dot text-[24px] font-bold text-[#141413]">
                    {Math.round(benchResult.cost).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#EFEFEA] p-3.5">
                  <div className="font-mono-num text-[10px] text-[#6E6E67]">Routes</div>
                  <div className="font-dot text-[24px] font-bold text-[#141413]">
                    {benchResult.num_routes}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#EFEFEA] p-3.5">
                  <div className="font-mono-num text-[10px] text-[#6E6E67]">Iterations</div>
                  <div className="font-dot text-[24px] font-bold text-[#141413]">
                    {benchResult.num_iterations.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#EFEFEA] p-3.5">
                  <div className="font-mono-num text-[10px] text-[#6E6E67]">Feasible</div>
                  <div className="font-mono-num text-[16px] font-bold mt-1 text-[#475500]">
                    {benchResult.is_feasible ? "VERIFIED" : "INFEASIBLE"}
                  </div>
                </div>
              </div>
              <div className="text-[12.5px] text-[#5C5C57]">
                Solved <span className="font-mono-num font-semibold text-[#141413]">{benchResult.benchmark.filename}</span> ({benchResult.num_clients} clients, {benchResult.num_depots} depot, {benchResult.num_vehicle_types} vehicle type) directly via <span className="font-mono-num">pyvrp.read()</span> in {benchResult.runtime_s.toFixed(2)}s.
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#D4D4CC] bg-[#F2F2EC] p-6 text-center text-[13px] text-[#6E6E67]">
            Choose any benchmark from <span className="font-mono-num">vendor/PyVRP</span> above and click Run benchmark to solve and visualize exact routes.
          </div>
        )}
      </section>
    </div>
  );
};
