"use client";
import React, { useEffect, useRef } from "react";

type BadgeTone = "gray" | "blue" | "violet" | "green" | "amber" | "red";

export function statusTone(status: string): BadgeTone {
  if (/delivered/i.test(status)) return "green";
  if (/in.?transit/i.test(status)) return "violet";
  if (/assigned/i.test(status)) return "blue";
  if (/risk|urgent|fail|offline|paused|pending|review/i.test(status)) return "amber";
  return "gray";
}

/**
 * Locks background scroll and wires Escape for sheet/dialog surfaces.
 * Keeps the latest onClose without re-binding during renders.
 */
export function useDialogBehavior(onClose: () => void, enabled = true) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled]);
}

export function Badge({
  children,
  warn,
  tone,
}: {
  children: React.ReactNode;
  warn?: boolean;
  tone?: BadgeTone;
}) {
  const t = tone ?? (warn ? "amber" : "gray");
  // Back-compat: isWarnStatus callers pass warn for attention states
  return <span className={`badge badge-${t}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone = statusTone(status);
  const dot =
    tone === "green" ? "bg-emerald-500"
    : tone === "violet" ? "bg-violet-500"
    : tone === "blue" ? "bg-blue-500"
    : tone === "amber" ? "bg-amber-500"
    : "bg-slate-400";
  return (
    <span className={`badge badge-${tone}`}>
      <span className={`dot ${dot}`} aria-hidden />
      {status}
    </span>
  );
}

export function isWarnStatus(s: string) {
  return /risk|Urgent|Pending|Unassigned|Offline|Pending review/i.test(s);
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function SectionHeader({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="label">{eyebrow}</div>}
        <h2 className="section-title mt-0.5">{title}</h2>
        {sub && <p className="section-sub">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon = "📦",
  title,
  body,
  action,
}: {
  icon?: string;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid place-items-center gap-1 rounded-xl border border-dashed border-ink/15 bg-sand/60 px-4 py-8 text-center">
      <div className="text-2xl" aria-hidden>{icon}</div>
      <p className="text-sm font-bold text-ink">{title}</p>
      {body && <p className="max-w-[36ch] text-[13px] text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const cls = size === "sm" ? "h-8 w-8 text-[11px]" : "h-10 w-10 text-[13px]";
  return (
    <span
      aria-hidden
      className={`grid ${cls} shrink-0 place-items-center rounded-full bg-pine-800 font-bold text-white`}
    >
      {initials}
    </span>
  );
}

export function FleetMap() {
  return (
    <div className="overflow-hidden rounded-xl border border-ink/10">
      <svg
        className="block h-[188px] w-full bg-[#e3ecdc]"
        viewBox="0 0 360 193"
      role="img"
      aria-label="National route diagram"
      >
        <defs>
          <pattern id="blocks" width="30" height="24" patternTransform="rotate(-18)" patternUnits="userSpaceOnUse">
            <rect width="30" height="24" fill="#dbe5d2" />
            <rect width="27" height="20" fill="#eaf0de" rx="3" />
          </pattern>
          <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodOpacity="0.25" />
          </filter>
        </defs>
        <rect width="360" height="193" fill="url(#blocks)" />
        <path d="M160 -10 Q130 35 180 70 T204 125 T245 200" fill="none" stroke="#a9cfd3" strokeWidth="13" strokeLinecap="round" />
        <path d="M20 165 L84 119 L135 117 L169 75 L257 58 L321 27" fill="none" stroke="#35584e" strokeWidth="3.5" strokeDasharray="7 5" strokeLinecap="round" />
        {/* depot */}
        <g filter="url(#soft)">
          <circle cx="20" cy="165" r="6" fill="#0f2e2b" stroke="white" strokeWidth="2.5" />
        </g>
        <g fill="#164c40" stroke="white" strokeWidth="2.5">
          <circle cx="84" cy="119" r="7" />
          <circle cx="169" cy="75" r="7" />
          <circle cx="257" cy="58" r="7" />
        </g>
        <g fontSize="11" fontFamily="Inter, Arial" fontWeight="700" fill="#223f3a">
          <text x="14" y="150">North</text>
          <text x="176" y="98">Central</text>
          <text x="264" y="44">East</text>
        </g>
        <g fontSize="9" fontFamily="Inter, Arial" fontWeight="600" fill="#4a635c">
          <text x="26" y="180">Depot</text>
        </g>
      </svg>
      <div className="flex items-center gap-3 bg-white px-3 py-2 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-1 w-4 rounded-full bg-[#35584e]" /> Active route</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-1 w-4 rounded-full bg-[#a9cfd3]" /> River corridor</span>
        <span className="ml-auto tnum">3 stops · 28 mi</span>
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  tone = "pine",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: string;
  tone?: "pine" | "amber" | "green" | "violet" | "blue";
}) {
  const bg =
    tone === "amber" ? "bg-amber-100 text-amber-900"
    : tone === "green" ? "bg-emerald-100 text-emerald-900"
    : tone === "violet" ? "bg-violet-100 text-violet-900"
    : tone === "blue" ? "bg-blue-100 text-blue-900"
    : "bg-pine-100 text-pine-900";
  return (
    <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
      {icon && (
        <span className={`kpi-icon ${bg}`} aria-hidden>
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <div className="truncate text-[12.5px] font-medium text-muted">{label}</div>
        <div className="tnum truncate text-[26px] font-bold leading-8 tracking-tight text-ink sm:text-[30px]">
          {value}
        </div>
        {hint && <div className="mt-0.5 truncate text-[12px] text-muted">{hint}</div>}
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="grid gap-1.5 text-[13px]">
      <span className="font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-muted">{hint}</span>}
    </label>
  );
}
