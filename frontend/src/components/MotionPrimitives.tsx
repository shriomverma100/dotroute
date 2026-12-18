import React, { useEffect, useState } from "react";
import { animate, motion, useMotionValue } from "motion/react";

export const HARDWARE_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};

export const SOFT_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 26,
  mass: 0.9,
};

export const SHEET_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const VIEW_TRANSITION = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.28, ease: SHEET_EASE },
};

/** Animates numeric KPI readouts smoothly whenever the target value updates */
export const CountUpMetric: React.FC<{
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  locale?: boolean;
  className?: string;
}> = ({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  locale = false,
  className = "",
}) => {
  const mv = useMotionValue(0);
  const [display, setDisplay] = useState(() =>
    formatMetric(value, decimals, prefix, suffix, locale)
  );

  useEffect(() => {
    const controls = animate(mv, value, {
      duration: 0.65,
      ease: SHEET_EASE,
      onUpdate: (latest) => {
        setDisplay(formatMetric(latest, decimals, prefix, suffix, locale));
      },
    });
    return () => controls.stop();
  }, [value, decimals, prefix, suffix, locale, mv]);

  return <span className={className}>{display}</span>;
};

function formatMetric(
  n: number,
  decimals: number,
  prefix: string,
  suffix: string,
  locale: boolean
): string {
  const rounded = decimals > 0 ? Number(n.toFixed(decimals)) : Math.round(n);
  const body = locale
    ? rounded.toLocaleString("en-IN", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : rounded.toFixed(decimals);
  return `${prefix}${body}${suffix}`;
}

export const StaggerRow: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = "", delay = 0 }) => (
  <motion.div
    initial="hidden"
    animate="show"
    variants={{
      hidden: {},
      show: {
        transition: {
          staggerChildren: 0.055,
          delayChildren: delay,
        },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = "" }) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 14, scale: 0.985 },
      show: {
        opacity: 1,
        y: 0,
        scale: 1,
        transition: { duration: 0.36, ease: SHEET_EASE },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Crisp hardware sonar ring indicator for live beacons */
export const LiveBeacon: React.FC<{ color?: string; size?: number }> = ({
  color = "#D71921",
  size = 8,
}) => (
  <span
    className="relative inline-flex shrink-0 items-center justify-center"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <span
      className="radar-ring absolute inline-flex h-full w-full rounded-full"
      style={{ backgroundColor: color }}
    />
    <span
      className="relative inline-flex rounded-full"
      style={{ width: size, height: size, backgroundColor: color }}
    />
  </span>
);
