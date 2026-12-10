"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Camera,
  CheckCircle2,
  FileText,
  Fingerprint,
  Lock,
  Sparkles,
  ArrowRight,
} from "lucide-react";

const STAGES = [
  {
    id: "lost",
    title: "Lost Report",
    detail: "Photo, location & private clues",
    icon: FileText,
    accent: "text-[#087578] border-[#168B8D]/25 bg-[#D4EEEA]",
  },
  {
    id: "fingerprint",
    title: "Visual Clues",
    detail: "Colour, brand & distinctive marks",
    icon: Fingerprint,
    accent: "text-violet-700 border-violet-200 bg-violet-100/80",
  },
  {
    id: "match",
    title: "Smart Match",
    detail: "Weighted clues & difference checks",
    icon: Sparkles,
    accent: "text-[#087578] border-[#168B8D]/25 bg-[#D4EEEA]",
  },
  {
    id: "investigation",
    title: "Trail Check",
    detail: "Authorised camera trail review",
    icon: Camera,
    accent: "text-amber-700 border-amber-200 bg-amber-100/80",
  },
  {
    id: "verification",
    title: "Verification",
    detail: "Private ownership challenge",
    icon: Lock,
    accent: "text-violet-700 border-violet-200 bg-violet-100/80",
  },
  {
    id: "recovery",
    title: "Recovery",
    detail: "Staff approval & handover",
    icon: CheckCircle2,
    accent: "text-emerald-700 border-emerald-200 bg-emerald-100/80",
  },
];

export function PipelineAnimation() {
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = React.useState(0);

  React.useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % STAGES.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, [reduced]);

  return (
    <div
      className="retrace-glass-card rounded-[24px] p-5 sm:p-6"
      aria-label="RETRACE six-stage recovery pipeline"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#087578]">
          End-to-End Recovery Pipeline
        </span>
        <span className="text-xs font-medium text-[#546D67]">
          Stage {activeIndex + 1} of {STAGES.length}: {STAGES[activeIndex]?.title}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          const isActive = idx === activeIndex;
          return (
            <motion.button
              key={stage.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              animate={
                reduced
                  ? undefined
                  : {
                      y: isActive ? -3 : 0,
                    }
              }
              transition={{ duration: 0.2 }}
              className={`relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                isActive
                  ? "border-[#168B8D] bg-white shadow-sm"
                  : "border-white bg-white/65 hover:bg-white/90"
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className={`inline-flex rounded-xl border p-2 ${stage.accent}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {idx < STAGES.length - 1 && (
                  <ArrowRight
                    className="hidden h-3.5 w-3.5 text-[#546D67] lg:block"
                    aria-hidden="true"
                  />
                )}
              </div>
              <p className="mt-3 text-xs font-semibold text-[#213D37]">{stage.title}</p>
              <p className="mt-1 text-[11px] leading-snug text-[#546D67]">{stage.detail}</p>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
