"use client";

import { useStore } from "@/lib/store";

export function GlobalBusy() {
  const { busy } = useStore();
  if (busy <= 0) return null;
  return (
    <div
      className="fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden bg-pine-800/10"
      role="status"
      aria-label="Saving changes"
    >
      <div className="h-full w-full animate-pulse bg-pine-800/70" />
    </div>
  );
}

const TONE_CLASSES = {
  success: "border-emerald-600/25 bg-emerald-50 text-emerald-900",
  error: "border-red-600/25 bg-red-50 text-red-800",
  info: "border-pine-800/20 bg-white text-ink",
} as const;

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:items-end"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === "error" ? "alert" : "status"}
          className={`pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-3.5 py-3 text-sm shadow-pop ${TONE_CLASSES[toast.tone]}`}
        >
          <p className="min-w-0 flex-1 leading-snug">{toast.message}</p>
          <button
            type="button"
            className="shrink-0 rounded-md px-1 text-current/60 transition hover:text-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/40"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
