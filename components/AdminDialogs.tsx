"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { CATALOG, STANDARD_RATE } from "@/lib/seed";
import { ClientDetailsFields } from "./AccountFields";
import { clientDetailsError, EMPTY_CLIENT_DETAILS, normalizeClientDetails, type ClientDetails } from "@/lib/account-fields";
import { useDialogBehavior } from "./ui";

export function Modal({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  useDialogBehavior(onClose);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-pine-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="dialog-sheet max-h-[92dvh] overflow-y-auto bg-white shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-ink/[0.08] bg-white/95 p-5 pb-4 backdrop-blur sm:p-6 sm:pb-4">
          <div className="min-w-0">
            <h2 className="truncate text-[18px] font-bold tracking-tight">{title}</h2>
            {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
          </div>
          <button className="btn btn-sm !h-11 !w-11 !rounded-full !p-0 shrink-0" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="p-5 sm:p-6 sm:pt-5">{children}</div>
      </div>
    </div>
  );
}

export function RegisterClient({ onDone }: { onDone: () => void }) {
  const { addClient } = useStore();
  const [form, setForm] = useState<ClientDetails>({ ...EMPTY_CLIENT_DETAILS });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (patch: Partial<ClientDetails>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr("");
        const details = normalizeClientDetails(form);
        const invalid = clientDetailsError(details);
        if (invalid) { setErr(invalid); return; }
        setBusy(true);
        const ok = await addClient(details);
        setBusy(false);
        if (!ok) { setErr("Enter a unique organization name"); return; }
        onDone();
      }}
    >
      <ClientDetailsFields value={form} onChange={update} />
      {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{err}</p>}
      <button className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy}>{busy ? "Creating…" : "Create pending account"}</button>
    </form>
  );
}

export function ManageContract({ index, onTerms }: { index: number; onTerms: (k: number) => void }) {
  const { db, setClientActive } = useStore();
  const c = db.clients[index];
  if (!c) return null;
  return (
    <div className="grid gap-2.5">
      <div className="flex items-center gap-2 rounded-xl bg-sand p-3 text-sm">
        <span className={`dot ${c.active ? "bg-emerald-500" : "bg-amber-500"}`} />
        <span className="font-semibold">{c.active ? "Arrangement active" : "Pending activation"}</span>
        <span className="ml-auto text-muted">{c.contact || "No contact on file"}</span>
      </div>
      {Object.keys(c.rates).map((s, k) => (
        <div key={s} className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 p-3 text-sm shadow-sm">
          <div className="min-w-0">
            <div className="truncate font-bold">{s}</div>
            <div className="tnum text-[12.5px] text-muted">${c.rates[s].base} base · ${c.rates[s].rate}/mi</div>
          </div>
          <button className="btn btn-sm shrink-0" onClick={() => onTerms(k)}>Edit terms</button>
        </div>
      ))}
      {Object.keys(c.rates).length === 0 && (
        <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-sm text-muted">No services yet — add the first customized service.</p>
      )}
      <button className="btn border-dashed" onClick={() => onTerms(-1)}>+ Add customized service</button>
      {Object.keys(c.rates).length > 0 && (
        <button
          className="btn"
          onClick={() => { void setClientActive(index, !c.active); }}
        >
          {c.active ? "Pause account" : "Activate account"}
        </button>
      )}
    </div>
  );
}

export function TermsForm({ clientIdx, termIdx, onDone }: { clientIdx: number; termIdx: number; onDone: () => void }) {
  const { db, saveTerms } = useStore();
  const c = db.clients[clientIdx];
  const s = Object.keys(c.rates)[termIdx];
  const t = (s ? c.rates[s] : STANDARD_RATE) as typeof STANDARD_RATE & { service?: string };
  const [service, setService] = useState(s || "");
  const [form, setForm] = useState({
    base: t.base, rate: t.rate,
    basis: t.basis as string, units: t.units as string,
    returnMode: t.returnMode as string,
    premium: t.premium, tier: t.tier, discount: t.discount,
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string | number) => setForm((p) => ({ ...p, [k]: v }));
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!service.trim()) { alert("Choose a service name."); return; }
        setBusy(true);
        const ok = await saveTerms(clientIdx, service.trim(), {
          base: +form.base, rate: +form.rate,
          basis: form.basis as "Previous stop" | "Original pickup",
          units: form.units as "Per item" | "Per trip",
          returnMode: form.returnMode as "One way" | "Mileage premium" | "Round trip",
          premium: +form.premium, tier: Math.trunc(+form.tier), discount: +form.discount,
        });
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <label className="grid gap-1.5 text-sm font-semibold">Service name
        <input className="input" list="catalog" required readOnly={!!s} value={service} onChange={(e) => setService(e.target.value)} placeholder="e.g. Specimen tubes" />
        <datalist id="catalog">{CATALOG.map((v) => <option key={v}>{v}</option>)}</datalist>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Base fee ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.base} onChange={(e) => set("base", +e.target.value)} required /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Rate / mi ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.rate} onChange={(e) => set("rate", +e.target.value)} required /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Mileage origin
          <select className="input" value={form.basis} onChange={(e) => set("basis", e.target.value)}>
            <option>Previous stop</option><option>Original pickup</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Mileage charge
          <select className="input" value={form.units} onChange={(e) => set("units", e.target.value)}>
            <option>Per item</option><option>Per trip</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Return allowance
          <select className="input" value={form.returnMode} onChange={(e) => set("returnMode", e.target.value)}>
            <option>One way</option><option>Mileage premium</option><option>Round trip</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Premium (%)<input className="input tnum" type="number" min={0} value={form.premium} onChange={(e) => set("premium", +e.target.value)} /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Full-price items<input className="input tnum" type="number" min={0} step={1} value={form.tier} onChange={(e) => set("tier", +e.target.value)} /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Discount %<input className="input tnum" type="number" min={0} max={100} value={form.discount} onChange={(e) => set("discount", +e.target.value)} /></label>
      </div>
      <button className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save terms"}</button>
    </form>
  );
}
