import React from "react";
import { motion } from "motion/react";
import type { ViewId } from "../types";
import {
  BrandMark,
  IconBolt,
  IconCompass,
  IconCpu,
  IconEye,
  IconLoader,
  IconManifest,
  IconRoute,
} from "./Icons";
import { HARDWARE_SPRING, LiveBeacon } from "./MotionPrimitives";

interface TopNavProps {
  activeView: ViewId;
  onChangeView: (view: ViewId) => void;
  scenarioName: string;
  runId?: string;
  solving: boolean;
  onQuickSolve: () => void;
  onOpenPalette?: () => void;
  pyvrpVersion: string;
}

const NAV_ITEMS: { id: ViewId; label: string; Icon: React.FC<{ size?: number }> }[] = [
  { id: "overview", label: "Explore", Icon: IconCompass },
  { id: "dispatch", label: "Dispatch", Icon: IconRoute },
  { id: "engine", label: "Engine", Icon: IconCpu },
  { id: "manifest", label: "Manifest", Icon: IconManifest },
  { id: "watchtower", label: "Watchtower", Icon: IconEye },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeView,
  onChangeView,
  scenarioName,
  runId,
  solving,
  onQuickSolve,
  onOpenPalette,
  pyvrpVersion,
}) => {
  return (
    <motion.header
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className="no-print sticky top-0 z-40 w-full bg-[#EFEFEA]/92 backdrop-blur-md"
    >
      <div className="mx-auto flex w-full max-w-[1440px] items-stretch">
        {/* Left light brand bay matching GlassVault act01-landing & act06 */}
        <motion.button
          type="button"
          whileHover={{ x: 1 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => onChangeView("overview")}
          className="group flex shrink-0 items-center gap-2.5 pl-6 pr-5 py-4 text-left focus:outline-none cursor-pointer"
        >
          <BrandMark size={26} className="transition-transform duration-300 group-hover:rotate-90" />
          <div className="flex flex-col leading-none">
            <span className="text-[19px] font-semibold tracking-[-0.04em] text-[#141413]">
              dotroute
            </span>
            <span className="font-mono-num mt-0.5 text-[9px] uppercase tracking-[0.14em] text-[#7A7A73]">
              pyvrp {pyvrpVersion}
            </span>
          </div>
        </motion.button>

        {/* Smooth organic S-curve shoulder transitioning into obsidian canopy */}
        <svg
          width="54"
          height="74"
          viewBox="0 0 54 74"
          fill="none"
          preserveAspectRatio="none"
          className="hidden md:block shrink-0 -mr-[1px]"
          aria-hidden="true"
        >
          <path
            d="M0 0H54V74H49C26 74 22 44 13 18C9 6.5 4.8 1.5 0 0Z"
            fill="#1A1A19"
          />
        </svg>

        {/* Obsidian curved navigation canopy */}
        <div className="flex flex-1 items-center justify-between gap-4 bg-[#1A1A19] px-5 py-3 md:rounded-bl-none rounded-bl-[26px] md:rounded-br-[28px] rounded-br-[24px] dot-grid-dark overflow-hidden">
          {/* Center-left pill tabs with shared layoutId glide */}
          <nav
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeView === id;
              return (
                <motion.button
                  key={id}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => onChangeView(id)}
                  className={`relative flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium transition-colors cursor-pointer ${
                    active ? "text-[#141413]" : "bg-[#2F2F2D]/90 text-[#D8D8D2] hover:bg-[#3A3A37] hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeNavPill"
                      transition={HARDWARE_SPRING}
                      className="absolute inset-0 rounded-full bg-[#FFFFFF] shadow-[0_2px_8px_rgba(0,0,0,0.28)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    <Icon size={15} />
                    <span>{label}</span>
                  </span>
                </motion.button>
              );
            })}
          </nav>

          {/* Right status + Acid Volt primary action pill */}
          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden lg:flex flex-col items-end leading-tight mr-1">
              <div className="flex items-center gap-2 text-[11px] font-medium text-[#E5E5DF]">
                <LiveBeacon color={solving ? "#E7F72E" : "#D71921"} size={6} />
                <span className="truncate max-w-[160px]">{scenarioName}</span>
              </div>
              <span className="font-mono-num text-[10px] text-[#9A9A92]">
                {solving ? "optimizing…" : runId ? `${runId} · HGS/ILS` : "idle · ready"}
              </span>
            </div>

            {onOpenPalette && (
              <button
                type="button"
                onClick={onOpenPalette}
                title="Command Palette (Ctrl+K)"
                className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#3B3B36] bg-[#262624] px-3 py-2 font-mono-num text-[11px] text-[#DCDCD4] hover:border-[#E7F72E] hover:text-white transition-colors cursor-pointer"
              >
                <span>Ctrl K</span>
              </button>
            )}

            <motion.button
              type="button"
              onClick={onQuickSolve}
              disabled={solving}
              whileHover={{ scale: solving ? 1 : 1.03 }}
              whileTap={{ scale: 0.95 }}
              transition={HARDWARE_SPRING}
              className="flex items-center gap-2 rounded-full bg-[#E7F72E] px-4 py-2.5 text-[13px] font-semibold text-[#141413] transition-colors hover:bg-[#DCF01D] disabled:opacity-75 cursor-pointer"
            >
              {solving ? <IconLoader size={14} /> : <IconBolt size={14} />}
              <span>{solving ? "Solving…" : "Run solver"}</span>
            </motion.button>
          </div>
        </div>
      </div>
    </motion.header>
  );
};
