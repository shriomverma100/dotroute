import React from "react";
import { motion } from "motion/react";
import { api, fmtInr } from "../api";
import type { RunResult, RunSummary } from "../types";
import { IconCheck, IconDownload, IconEye, IconShieldCheck } from "../components/Icons";
import { SHEET_EASE } from "../components/MotionPrimitives";

interface WatchtowerViewProps {
  run: RunResult | null;
  history: RunSummary[];
  onLoadRun: (runId: string) => void;
}

export const WatchtowerView: React.FC<WatchtowerViewProps> = ({ run, history, onLoadRun }) => {
  if (!run) {
    return (
      <div className="py-16 text-center text-[14px] text-[#6E6E67]">
        No optimization runs recorded yet.
      </div>
    );
  }

  const maxSlackCount = Math.max(...run.analytics.slack_histogram.map((b) => b.count), 1);
  const maxZoneStops = Math.max(...run.analytics.zone_distribution.map((z) => z.stops), 1);

  return (
    <div className="space-y-7 pb-14 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#181817] px-3 py-1 font-mono-num text-[11px] text-[#E7F72E]">
            <IconEye size={13} />
            <span>SLA Watchtower · Audit & Export Ledger</span>
          </div>
          <h1 className="mt-3 text-[36px] sm:text-[44px] font-normal tracking-[-0.035em] text-[#141413]">
            Fleet audit & savings
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["csv", "json", "geojson"] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => {
                const url = api.exportUrl(run.run_id, fmt);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${run.run_id}.${fmt}`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                if (url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-4 py-2 font-mono-num text-[12px] font-medium text-[#141413] hover:border-[#181817] transition-colors cursor-pointer"
            >
              <IconDownload size={13} />
              <span>Export {fmt.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      {/* PyVRP vs Greedy Honest Side-by-Side Comparison */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Distance delta",
            value: `${run.comparison.distance_saved_km >= 0 ? "-" : "+"}${Math.abs(run.comparison.distance_saved_km).toFixed(1)} km`,
            sub: `${run.kpis.total_distance_km} km vs ${run.comparison.baseline.total_distance_km} km greedy`,
            pct: `${run.comparison.distance_saved_pct.toFixed(1)}% saved`,
            dark: true,
          },
          {
            label: "Cost savings",
            value: fmtInr(Math.max(0, run.comparison.cost_saved_inr)),
            sub: `${fmtInr(run.kpis.total_cost_inr)} vs ${fmtInr(run.comparison.baseline.total_cost_inr)} greedy`,
            pct: `${run.comparison.cost_saved_pct.toFixed(1)}% lower`,
            dark: false,
          },
          {
            label: "CO2 avoided",
            value: `${Math.max(0, run.comparison.co2_saved_kg).toFixed(2)} kg`,
            sub: `${run.kpis.co2_kg} kg projected vs ${run.comparison.baseline.co2_kg} kg greedy`,
            pct: "per shift",
            dark: false,
          },
          {
            label: "Cost per stop",
            value: fmtInr(run.kpis.cost_per_stop_inr),
            sub: `${run.kpis.avg_utilization_pct.toFixed(0)}% avg load utilization`,
            pct: `${run.kpis.sla_compliance_pct}% SLA`,
            dark: false,
          },
        ].map((card) => (
          <div
            key={card.label}
            className={
              card.dark
                ? "rounded-[22px] bg-[#181817] p-5 text-[#F8F8F5] dot-grid-dark"
                : "gv-card p-5"
            }
          >
            <div className={`font-mono-num text-[10px] uppercase tracking-[0.12em] ${card.dark ? "text-[#9A9A92]" : "text-[#6E6E67]"}`}>
              {card.label}
            </div>
            <div className={`font-dot mt-2 text-[34px] font-bold leading-none ${card.dark ? "text-[#E7F72E]" : "text-[#141413]"}`}>
              {card.value}
            </div>
            <div className={`mt-2 flex items-center justify-between font-mono-num text-[10.5px] ${card.dark ? "text-[#B8B8B0]" : "text-[#5C5C57]"}`}>
              <span className="truncate pr-2">{card.sub}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${card.dark ? "bg-[#2C2C2A] text-[#E7F72E]" : "bg-[#F4F9CC] text-[#475500]"}`}>
                {card.pct}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Charts row: Time-Window Slack Histogram + Fleet Utilization + Zone Distribution */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Slack Histogram */}
        <div className="gv-card p-6 space-y-4">
          <div>
            <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
              SLA distribution
            </div>
            <h2 className="text-[17px] font-semibold text-[#141413]">Time-window slack</h2>
          </div>
          <div className="flex items-end justify-between gap-2.5 h-[160px] pt-4 border-b border-[#E3E3DC] pb-2">
            {run.analytics.slack_histogram.map((b) => {
              const hPct = (b.count / maxSlackCount) * 100;
              return (
                <div key={b.label} className="flex flex-1 flex-col items-center justify-end h-full gap-1.5">
                  <span className="font-mono-num text-[11px] font-semibold text-[#141413]">
                    {b.count}
                  </span>
                  <motion.div
                    className="w-full rounded-t-xl origin-bottom"
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.55, ease: SHEET_EASE }}
                    style={{
                      height: `${Math.max(b.count > 0 ? 10 : 2, hPct * 0.78)}%`,
                      backgroundColor:
                        b.tone === "alert"
                          ? "#D71921"
                          : b.tone === "warn"
                          ? "#E7F72E"
                          : "#181817",
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-5 gap-1 text-center font-mono-num text-[9.5px] text-[#6E6E67]">
            {run.analytics.slack_histogram.map((b) => (
              <span key={`lbl-${b.label}`}>{b.label}</span>
            ))}
          </div>
        </div>

        {/* Fleet Utilization Bars */}
        <div className="gv-card p-6 space-y-4">
          <div>
            <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
              Vehicle capacity
            </div>
            <h2 className="text-[17px] font-semibold text-[#141413]">Load utilization</h2>
          </div>
          <div className="space-y-3">
            {run.analytics.fleet_breakdown.map((f) => (
              <div key={f.vehicle} className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-mono-num font-semibold text-[#141413]">
                    {f.vehicle}{" "}
                    <span className="font-normal text-[#7A7A72]">({f.stops} stops)</span>
                  </span>
                  <span className="font-mono-num text-[#141413]">{f.utilization_pct.toFixed(0)}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#E8E8E0] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, f.utilization_pct)}%` }}
                    transition={{ duration: 0.65, ease: SHEET_EASE }}
                    style={{
                      backgroundColor: f.utilization_pct > 85 ? "#D71921" : f.utilization_pct > 65 ? "#181817" : "#8EA400",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Zone Distribution */}
        <div className="gv-card p-6 space-y-4">
          <div>
            <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#6E6E67]">
              Spatial density
            </div>
            <h2 className="text-[17px] font-semibold text-[#141413]">Stops by zone</h2>
          </div>
          <div className="space-y-2.5">
            {run.analytics.zone_distribution.slice(0, 7).map((z) => (
              <div key={z.zone} className="flex items-center gap-3 text-[12px]">
                <span className="w-24 truncate text-[#4E4E49]">{z.zone}</span>
                <div className="flex-1 h-2 rounded-full bg-[#E8E8E0] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-[#181817]"
                    initial={{ width: 0 }}
                    animate={{ width: `${(z.stops / maxZoneStops) * 100}%` }}
                    transition={{ duration: 0.6, ease: SHEET_EASE }}
                  />
                </div>
                <span className="font-mono-num w-6 text-right font-semibold text-[#141413]">
                  {z.stops}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Persistent Run Ledger (SQLite) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <IconShieldCheck size={16} />
          <h2 className="text-[22px] font-normal tracking-[-0.025em] text-[#141413]">
            Optimization run ledger
          </h2>
        </div>

        <div className="gv-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E3E3DC] font-mono-num text-[11px] uppercase tracking-[0.06em] text-[#6E6E67]">
                  <th className="py-3 pl-6 pr-3 font-medium">Run ID</th>
                  <th className="py-3 px-3 font-medium">Scenario</th>
                  <th className="py-3 px-3 font-medium">Weather</th>
                  <th className="py-3 px-3 font-medium">Distance</th>
                  <th className="py-3 px-3 font-medium">Cost</th>
                  <th className="py-3 px-3 font-medium">Saved</th>
                  <th className="py-3 pl-3 pr-6 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  const active = h.id === run.run_id;
                  return (
                    <tr
                      key={h.id}
                      onClick={() => onLoadRun(h.id)}
                      className={`border-b border-[#ECECE6] last:border-b-0 transition-colors cursor-pointer ${
                        active ? "bg-[#F4F9CC]/60" : "hover:bg-[#F2F2EC]"
                      }`}
                    >
                      <td className="py-3.5 pl-6 pr-3 font-mono-num text-[12.5px] font-semibold text-[#141413]">
                        {h.id}
                      </td>
                      <td className="py-3.5 px-3 text-[13px] text-[#3F3F3A]">{h.scenario_name}</td>
                      <td className="py-3.5 px-3 font-mono-num text-[12px] text-[#6E6E67]">
                        {h.weather}
                      </td>
                      <td className="py-3.5 px-3 font-mono-num text-[13px] text-[#141413]">
                        {h.total_distance_km.toFixed(1)} km
                      </td>
                      <td className="py-3.5 px-3 font-mono-num text-[13px] text-[#141413]">
                        {fmtInr(h.total_cost_inr)}
                      </td>
                      <td className="py-3.5 px-3 font-mono-num text-[12.5px] font-semibold text-[#475500]">
                        {h.distance_saved_pct >= 0 ? "+" : ""}
                        {h.distance_saved_pct.toFixed(1)}%
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            h.is_feasible ? "bg-[#E7F72E] text-[#141413]" : "bg-[#FBE8E9] text-[#D71921]"
                          }`}
                        >
                          <IconCheck size={10} />
                          <span>{active ? "Active" : h.is_feasible ? "Verified" : "Check"}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
