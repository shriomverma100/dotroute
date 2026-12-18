import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SHEET_EASE } from "./MotionPrimitives";

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose, items }) => {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.label.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q) ||
      (item.hint || "").toLowerCase().includes(q)
    );
  });

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: SHEET_EASE }}
            className="relative z-10 w-full max-w-[580px] overflow-hidden rounded-[24px] border border-[#353530] bg-[#181817] text-[#F8F8F5] shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[#2C2C29] px-5 py-3.5">
              <span className="font-mono-num rounded-md bg-[#2A2A27] px-1.5 py-0.5 text-[10px] text-[#E7F72E]">
                CMD
              </span>
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to view, algorithm, scenario, or action…"
                className="flex-1 bg-transparent text-[14px] text-white placeholder:text-[#8E8E86] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="font-mono-num rounded-full border border-[#3A3A36] px-2 py-0.5 text-[10px] text-[#B8B8B0] cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div className="max-h-[360px] overflow-y-auto p-2 space-y-1">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-[12.5px] text-[#8E8E86]">
                  No matching commands for “{query}”.
                </div>
              ) : (
                filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.run();
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-left hover:bg-[#2A2A27] transition-colors cursor-pointer"
                  >
                    <div>
                      <div className="text-[13px] font-medium text-white">{item.label}</div>
                      <div className="font-mono-num text-[10px] text-[#8E8E86]">{item.group}</div>
                    </div>
                    {item.hint && (
                      <span className="font-mono-num rounded-full bg-[#242422] border border-[#383834] px-2 py-0.5 text-[10px] text-[#E7F72E]">
                        {item.hint}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
