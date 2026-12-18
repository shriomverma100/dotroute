import React from "react";
import { motion } from "motion/react";
import { fmtInr } from "../api";
import type { PyVRPInfo, RunResult, ViewId } from "../types";
import {
  IconArrowRight,
  IconBolt,
  IconCpu,
  IconEye,
  IconManifest,
  IconRoute,
  IconShieldCheck,
  IconSpark,
} from "../components/Icons";
import {
  CountUpMetric,
  HARDWARE_SPRING,
  LiveBeacon,
  SHEET_EASE,
  StaggerCard,
  StaggerRow,
} from "../components/MotionPrimitives";

interface OverviewViewProps {
  run: RunResult | null;
  pyvrpInfo: PyVRPInfo | null;
  onNavigate: (view: ViewId) => void;
  onRunDemo: () => void;
  solving: boolean;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  run,
  pyvrpInfo,
  onNavigate,
  onRunDemo,
  solving,
}) => {
  const pipelineSteps = [
    {
      num: "01",
      title: "Ingest delivery stops",
      body: "Load curated city grids, upload CSV manifests, or click the tactical map to place stops with cargo load & time windows.",
      active: false,
    },
    {
      num: "02",
      title: "AI traffic & dwell model",
      body: "Diurnal congestion, weather friction, and a Ridge Regression dwell predictor calibrate every road leg before routing.",
      active: false,
    },
    {
      num: "03",
      title: "PyVRP ILS optimization",
      body: "The vendored PyVRP C++ engine executes granular relocate, swap, and 2-opt tail moves across heterogeneous vehicles.",
      active: false,
    },
    {
      num: "04",
      title: "Verified route dispatch",
      body: "Drivers receive sequence cards with QR proof-of-delivery hashes, SLA buffers, and live cost & CO2 savings vs greedy.",
      active: true,
    },
  ];

  const modules: {
    title: string;
    body: string;
    cta: string;
    view: ViewId;
    Icon: React.FC<{ size?: number }>;
  }[] = [
    {
      title: "Fleet Planner",
      body: "Configure scenarios, add stops live on the vector map, and run constraints with instant pre-flight verification.",
      cta: "Open Dispatch",
      view: "dispatch",
      Icon: IconRoute,
    },
    {
      title: "AI Estimator",
      body: "Inspect the Ridge dwell-time model trained on 1,200 delivery logs plus time-of-day and monsoon traffic curves.",
      cta: "Inspect AI Lab",
      view: "engine",
      Icon: IconSpark,
    },
    {
      title: "PyVRP Engine",
      body: "Explore real convergence curves, tune ILS parameters, and benchmark classic VRPLIB instances from vendor/PyVRP.",
      cta: "Launch Engine",
      view: "engine",
      Icon: IconCpu,
    },
    {
      title: "Driver Manifest",
      body: "Print-ready route timelines with deterministic SVG QR proofs and persistent delivery confirmation toggles.",
      cta: "View Manifest",
      view: "manifest",
      Icon: IconManifest,
    },
    {
      title: "Watchtower",
      body: "Audit SLA slack histograms, fleet load balance, carbon savings, and export CSV, JSON, or GeoJSON plans.",
      cta: "Open Watchtower",
      view: "watchtower",
      Icon: IconEye,
    },
  ];

  return (
    <div className="space-y-10 pb-14">
      {/* Hero section modeled directly on GlassVault act01-landing.png */}
      <section className="pt-8 md:pt-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: SHEET_EASE }}
          className="inline-flex items-center gap-2 rounded-full bg-[#E7F72E] px-3.5 py-1.5 text-[12px] font-semibold text-[#141413]"
        >
          <IconShieldCheck size={14} />
          <span>AI × PyVRP last-mile routing</span>
        </motion.div>

        <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.06, ease: SHEET_EASE }}
            className="max-w-[740px]"
          >
            <h1 className="text-[46px] sm:text-[62px] lg:text-[72px] font-normal leading-[0.98] tracking-[-0.04em] text-[#141413]">
              Every stop, optimal.
            </h1>
            <p className="mt-5 max-w-[650px] text-[16px] sm:text-[17px] leading-[1.6] text-[#4E4E49]">
              Orders pass through diurnal traffic calibration and ML dwell-time prediction before
              the native <span className="font-mono-num text-[15px] text-[#141413]">PyVRP</span>{" "}
              Iterated Local Search solver cuts dead mileage, enforces hard time windows, and
              proves every saving against a greedy baseline.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.14, ease: SHEET_EASE }}
            className="flex flex-wrap items-center gap-3 shrink-0 pb-1"
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              transition={HARDWARE_SPRING}
              onClick={() => onNavigate("dispatch")}
              className="rounded-full bg-[#E7F72E] px-6 py-3 text-[14px] font-semibold text-[#141413] transition-colors hover:bg-[#DCF01D] cursor-pointer"
            >
              Open dispatch console
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={HARDWARE_SPRING}
              onClick={onRunDemo}
              disabled={solving}
              className="rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-6 py-3 text-[14px] font-medium text-[#141413] transition-colors hover:border-[#181817] cursor-pointer disabled:opacity-60"
            >
              {solving ? "Solving…" : "Re-run live demo"}
            </motion.button>
          </motion.div>
        </div>
      </section>

      {/* 4-step architectural pipeline matching act01-landing.png */}
      <StaggerRow delay={0.12} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {pipelineSteps.map((step) => (
          <StaggerCard key={step.num}>
            <motion.div
              whileHover={{ y: -3 }}
              transition={HARDWARE_SPRING}
              className={`flex h-full flex-col justify-between p-6 min-h-[168px] ${
                step.active ? "gv-card-volt" : "gv-card"
              }`}
            >
              <div>
                <div className="font-dot text-[15px] font-bold tracking-[0.06em] text-[#5C5C57]">
                  {step.num}
                </div>
                <h2 className="mt-2.5 text-[16px] font-semibold tracking-[-0.015em] text-[#141413]">
                  {step.title}
                </h2>
                <p className="mt-2 text-[13.5px] leading-[1.52] text-[#4E4E49]">{step.body}</p>
              </div>
            </motion.div>
          </StaggerCard>
        ))}
      </StaggerRow>

      {/* 5 Role / Module cards matching act01-landing.png */}
      <section>
        <div className="mb-3.5 text-[14px] font-medium text-[#3A3A36]">
          Choose how you operate
        </div>
        <StaggerRow delay={0.18} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {modules.map(({ title, body, cta, view, Icon }) => (
            <StaggerCard key={title}>
              <motion.button
                type="button"
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                transition={HARDWARE_SPRING}
                onClick={() => onNavigate(view)}
                className="gv-card gv-card-interactive group flex h-full w-full flex-col justify-between p-5 text-left min-h-[196px] cursor-pointer"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFEFEA] border border-[#DFDFD8] text-[#141413] transition-colors group-hover:bg-[#181817] group-hover:text-[#E7F72E]">
                      <Icon size={16} />
                    </div>
                    <span className="text-[15px] font-semibold tracking-[-0.015em] text-[#141413]">
                      {title}
                    </span>
                  </div>
                  <p className="mt-4 text-[13px] leading-[1.55] text-[#52524D]">{body}</p>
                </div>
                <div className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#141413]">
                  <span>{cta}</span>
                  <IconArrowRight size={13} className="transition-transform duration-200 group-hover:translate-x-1" />
                </div>
              </motion.button>
            </StaggerCard>
          ))}
        </StaggerRow>
      </section>

      {/* Bottom Live Solver Telemetry section mirroring "Live from the chain / Fund flow" */}
      <section className="border-t border-[#D8D8D0] pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono-num text-[12px] uppercase tracking-[0.08em] text-[#6B6B64]">
              Live from PyVRP
            </div>
            <h2 className="mt-1 text-[34px] sm:text-[40px] font-normal tracking-[-0.03em] text-[#141413]">
              Fleet in motion
            </h2>
          </div>

          {pyvrpInfo && (
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-3.5 py-1.5 font-mono-num text-[11px] text-[#4E4E49]">
              <LiveBeacon color="#D71921" size={7} />
              <span>vendor/PyVRP @ {pyvrpInfo.commit}</span>
              <span className="text-[#9A9A92]">·</span>
              <span>v{pyvrpInfo.installed_version}</span>
            </div>
          )}
        </div>

        {run && (
          <>
            {/* Dot-matrix Nothing-style KPI hardware strip with animated counters */}
            <StaggerRow delay={0.1} className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StaggerCard>
                <div className="h-full rounded-[22px] bg-[#181817] p-5 text-[#F8F8F5] dot-grid-dark">
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9E9E96]">
                    Distance Saved vs Greedy
                  </div>
                  <div className="font-dot mt-2 text-[42px] leading-none font-bold text-[#E7F72E]">
                    <CountUpMetric
                      value={run.comparison.distance_saved_pct}
                      decimals={1}
                      prefix={run.comparison.distance_saved_pct >= 0 ? "+" : ""}
                      suffix="%"
                    />
                  </div>
                  <div className="font-mono-num mt-2 text-[11px] text-[#B8B8B0]">
                    {run.kpis.total_distance_km} km total · {run.comparison.distance_saved_km} km cut
                  </div>
                </div>
              </StaggerCard>

              <StaggerCard>
                <div className="gv-card h-full p-5">
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#6E6E67]">
                    Total Dispatch Cost
                  </div>
                  <div className="font-dot mt-2 text-[40px] leading-none font-bold text-[#141413]">
                    <CountUpMetric value={run.kpis.total_cost_inr} prefix="₹" locale />
                  </div>
                  <div className="font-mono-num mt-2 text-[11px] text-[#576700]">
                    {run.comparison.cost_saved_pct.toFixed(1)}% lower than naive baseline
                  </div>
                </div>
              </StaggerCard>

              <StaggerCard>
                <div className="gv-card h-full p-5">
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#6E6E67]">
                    Time-Window SLA
                  </div>
                  <div className="font-dot mt-2 text-[40px] leading-none font-bold text-[#141413]">
                    <CountUpMetric value={run.kpis.sla_compliance_pct} decimals={0} suffix="%" />
                  </div>
                  <div className="font-mono-num mt-2 text-[11px] text-[#5C5C57]">
                    {run.kpis.stops_served}/{run.kpis.stops_total} stops · {run.kpis.vehicles_used} active vehicles
                  </div>
                </div>
              </StaggerCard>

              <StaggerCard>
                <div className="gv-card h-full p-5">
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#6E6E67]">
                    ILS Search Throughput
                  </div>
                  <div className="font-dot mt-2 text-[40px] leading-none font-bold text-[#141413]">
                    <CountUpMetric value={run.solver.num_iterations} locale />
                  </div>
                  <div className="font-mono-num mt-2 text-[11px] text-[#5C5C57]">
                    iters in {run.solver.runtime_s.toFixed(2)}s · {run.kpis.co2_kg} kg CO2
                  </div>
                </div>
              </StaggerCard>
            </StaggerRow>

            {/* Preview table styled like GlassVault act06 "Money in motion" */}
            <div className="mt-5 gv-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E3E3DC] font-mono-num text-[11px] uppercase tracking-[0.06em] text-[#6E6E67]">
                      <th className="py-3.5 pl-6 pr-3 font-medium">#</th>
                      <th className="py-3.5 px-3 font-medium">Vehicle · Zone</th>
                      <th className="py-3.5 px-3 font-medium">Distance</th>
                      <th className="py-3.5 px-3 font-medium">Cost</th>
                      <th className="py-3.5 px-3 font-medium">Stops</th>
                      <th className="py-3.5 pl-3 pr-6 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {run.routes.map((rt, i) => (
                      <tr
                        key={rt.route_id}
                        onClick={() => onNavigate("dispatch")}
                        className="border-b border-[#ECECE6] last:border-b-0 hover:bg-[#F1F1EB] transition-colors cursor-pointer"
                      >
                        <td className="py-4 pl-6 pr-3 font-mono-num text-[13px] text-[#6A6A63]">
                          {i}
                        </td>
                        <td className="py-4 px-3">
                          <div className="flex items-center gap-2.5 text-[14px]">
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: rt.color }} />
                            <span className="font-mono-num font-semibold text-[#141413]">
                              {rt.vehicle_label}
                            </span>
                            <span className="text-[#7E7E76]">· {rt.primary_zone}</span>
                          </div>
                        </td>
                        <td className="py-4 px-3 font-mono-num text-[13.5px] text-[#141413]">
                          {rt.distance_km.toFixed(1)} km
                        </td>
                        <td className="py-4 px-3 font-mono-num text-[13.5px] text-[#141413]">
                          {fmtInr(rt.cost_inr)}
                        </td>
                        <td className="py-4 px-3 font-mono-num text-[13.5px] text-[#141413]">
                          {rt.stop_count} stops
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${
                              rt.status === "delayed"
                                ? "bg-[#FBE8E9] text-[#D71921]"
                                : rt.status === "tight"
                                ? "bg-[#FEF3E2] text-[#9A3412]"
                                : "bg-[#E7F72E] text-[#141413]"
                            }`}
                          >
                            <IconBolt size={11} />
                            <span>
                              {rt.status === "delayed"
                                ? `${rt.late_stops} late TW`
                                : rt.status === "tight"
                                ? "SLA tight"
                                : "Route optimal"}
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
