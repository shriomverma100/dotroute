import React, { useState } from "react";
import { motion } from "motion/react";
import { fmtInr } from "../api";
import type { RunResult } from "../types";
import { buildGoogleMapsRouteUrl } from "../utils/geo";
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconPrinter,
  IconQr,
  IconSnowflake,
  MiniQrSvg,
} from "../components/Icons";
import { HARDWARE_SPRING, SHEET_EASE } from "../components/MotionPrimitives";

interface ManifestViewProps {
  run: RunResult | null;
  onToggleDelivery: (stopId: string, delivered: boolean, proofHash: string) => void;
}

export const ManifestView: React.FC<ManifestViewProps> = ({ run, onToggleDelivery }) => {
  const [activeRouteIdx, setActiveRouteIdx] = useState(0);

  if (!run || run.routes.length === 0) {
    return (
      <div className="py-16 text-center text-[14px] text-[#6E6E67]">
        Run the optimizer from Dispatch to generate driver manifests and QR proof cards.
      </div>
    );
  }

  const route = run.routes[Math.min(activeRouteIdx, run.routes.length - 1)];
  const totalDelivered = route.stops.filter((s) => run.deliveries?.[s.id]?.delivered).length;
  const allDeliveredCount = run.routes.reduce(
    (sum, r) => sum + r.stops.filter((s) => run.deliveries?.[s.id]?.delivered).length,
    0
  );

  return (
    <div className="space-y-6 pb-14 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F72E] px-3 py-1 font-mono-num text-[11px] font-semibold text-[#141413]">
            <IconQr size={13} />
            <span>QR Proof-of-Delivery Manifest</span>
          </div>
          <h1 className="mt-3 text-[36px] sm:text-[44px] font-normal tracking-[-0.035em] text-[#141413]">
            Driver route cards
          </h1>
        </div>

        <div className="no-print flex items-center gap-3">
          <div className="rounded-full border border-[#D4D4CC] bg-[#F8F8F5] px-4 py-2 font-mono-num text-[12px] text-[#141413]">
            {allDeliveredCount}/{run.kpis.stops_served} confirmed
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 rounded-full bg-[#181817] px-4 py-2 text-[13px] font-medium text-[#E7F72E] hover:bg-[#2E2E2B] cursor-pointer"
          >
            <IconPrinter size={14} />
            <span>Print manifest</span>
          </button>
        </div>
      </div>

      {/* Vehicle selector pill strip with sliding layoutId */}
      <div className="no-print flex flex-wrap gap-2">
        {run.routes.map((rt, idx) => {
          const active = idx === activeRouteIdx;
          const deliv = rt.stops.filter((s) => run.deliveries?.[s.id]?.delivered).length;
          return (
            <motion.button
              key={rt.route_id}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => setActiveRouteIdx(idx)}
              className={`relative flex items-center gap-2.5 rounded-full border px-4 py-2 text-[13px] transition-colors cursor-pointer ${
                active
                  ? "border-[#181817] text-white"
                  : "border-[#D4D4CC] bg-[#F8F8F5] text-[#141413] hover:border-[#181817]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="activeVehiclePill"
                  transition={HARDWARE_SPRING}
                  className="absolute inset-0 rounded-full bg-[#181817]"
                />
              )}
              <span className="relative z-10 flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: active ? "#E7F72E" : rt.color }} />
                <span className="font-mono-num font-semibold">{rt.vehicle_label}</span>
                <span className={`font-mono-num text-[11px] ${active ? "text-[#B8B8B0]" : "text-[#7A7A72]"}`}>
                  {deliv}/{rt.stop_count}
                </span>
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Dark hardware summary banner for active route */}
      <div className="rounded-[24px] bg-[#181817] p-6 text-[#F8F8F5] dot-grid-dark border border-[#2C2C2A]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#9E9E96]">
              {run.run_id} · {route.depot_name}
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-dot text-[38px] font-bold leading-none text-[#E7F72E]">
                {route.vehicle_label}
              </span>
              <span className="text-[15px] text-[#DCDCD4]">
                {route.vehicle_type} · {route.primary_zone}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono-num text-[12px]">
            <div>
              <div className="text-[10px] text-[#8E8E86]">SHIFT</div>
              <div className="text-[15px] text-white">{route.start_label}–{route.end_label}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#8E8E86]">LOAD</div>
              <div className="text-[15px] text-white">
                {route.load}/{route.capacity} ({route.utilization_pct}%)
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8E8E86]">DISTANCE</div>
              <div className="text-[15px] text-white">{route.distance_km.toFixed(1)} km</div>
            </div>
            <div>
              <div className="text-[10px] text-[#8E8E86]">PROGRESS</div>
              <div className="text-[15px] text-[#E7F72E]">
                {totalDelivered}/{route.stop_count} done
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8E8E86]">EST COST</div>
              <div className="text-[15px] text-white">{fmtInr(route.cost_inr)}</div>
            </div>
            <a
              href={buildGoogleMapsRouteUrl(route, run.depots)}
              target="_blank"
              rel="noreferrer"
              className="no-print inline-flex items-center gap-1.5 rounded-full bg-[#E7F72E] px-3.5 py-2 text-[12px] font-semibold text-[#141413] hover:bg-[#DCF01D] transition-colors"
            >
              <span>Google Maps</span>
              <IconArrowRight size={12} />
            </a>
          </div>
        </div>

        {/* Hairline capacity & delivery progress bar */}
        <div className="mt-5 h-2 w-full rounded-full bg-[#2E2E2B] overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(totalDelivered / Math.max(route.stop_count, 1)) * 100}%` }}
            transition={{ duration: 0.45, ease: SHEET_EASE }}
            className="h-full rounded-full bg-[#E7F72E]"
          />
        </div>
      </div>

      {/* Stop-by-stop QR Proof Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {route.stops.map((st) => {
          const entry = run.deliveries?.[st.id];
          const done = Boolean(entry?.delivered);
          return (
            <motion.div
              key={st.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: SHEET_EASE }}
              className={`p-5 flex items-start justify-between gap-4 transition-colors ${
                done ? "gv-card-volt" : "gv-card"
              }`}
            >
              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-dot flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[14px] font-bold ${
                      done ? "bg-[#181817] text-[#E7F72E]" : "bg-[#EFEFEA] text-[#141413] border border-[#D4D4CC]"
                    }`}
                  >
                    {String(st.seq).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[15px] font-semibold text-[#141413] truncate">
                      <span>{st.name}</span>
                      {st.cold_chain && <IconSnowflake size={13} className="text-[#0284C7] shrink-0" />}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6A6A63]">
                      {st.id} · {st.zone} · {st.building_type} · {st.demand} pkg ({st.weight_kg} kg)
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#DDDDD5] px-2.5 py-0.5 text-[#141413]">
                    <IconClock size={11} /> ETA {st.arrival_label}
                  </span>
                  <span className="rounded-full bg-white border border-[#DDDDD5] px-2.5 py-0.5 text-[#5C5C57]">
                    TW {st.tw_label}
                  </span>
                  <span className="rounded-full bg-white border border-[#DDDDD5] px-2.5 py-0.5 text-[#5C5C57]">
                    Dwell {st.service_min}m
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      st.status === "delayed"
                        ? "bg-[#FBE8E9] text-[#D71921]"
                        : st.status === "tight"
                        ? "bg-[#FEF3E2] text-[#9A3412]"
                        : "bg-[#EFEFEA] text-[#3F3F3A]"
                    }`}
                  >
                    Slack {st.slack_min >= 0 ? `+${st.slack_min}` : st.slack_min}m
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono-num text-[10.5px] text-[#6E6E67]">
                    proof {st.proof_hash}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleDelivery(st.id, !done, st.proof_hash)}
                    className={`no-print inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
                      done
                        ? "bg-[#181817] text-[#E7F72E] hover:bg-[#2F2F2C]"
                        : "bg-[#E7F72E] text-[#141413] hover:bg-[#DCF01D]"
                    }`}
                  >
                    <IconCheck size={12} />
                    <span>{done ? "Delivered" : "Confirm handoff"}</span>
                  </button>
                </div>
              </div>

              <MiniQrSvg seed={`${run.run_id}:${st.id}:${st.proof_hash}`} size={66} inverted={done} />
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
