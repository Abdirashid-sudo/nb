"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { CATALOG, STANDARD_RATE } from "@/lib/seed";
import { ClientDetailsFields } from "./AccountFields";
import { clientDetailsError, EMPTY_CLIENT_DETAILS, normalizeClientDetails, type ClientDetails } from "@/lib/account-fields";
import type { QuantityTier, RateTerms } from "@/lib/types";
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
      <fieldset className="grid gap-3 rounded-xl border border-ink/10 bg-white/60 p-3">
        <legend className="label px-1">Contract record</legend>
        <p className="text-[12px] text-muted">A client account number is generated automatically.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-semibold">Client-provided identifier
            <input className="input" value={form.companyIdentifier ?? ""} onChange={(e) => update({ companyIdentifier: e.target.value })} placeholder="Their company/team number" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Tax ID number
            <input className="input" value={form.taxId ?? ""} onChange={(e) => update({ taxId: e.target.value })} placeholder="EIN / Tax ID" autoComplete="off" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Billing contact name
            <input className="input" value={form.billingContactName ?? ""} onChange={(e) => update({ billingContactName: e.target.value })} placeholder="Billing contact" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Billing contact phone
            <input className="input" type="tel" value={form.billingContactPhone ?? ""} onChange={(e) => update({ billingContactPhone: e.target.value })} placeholder="(555) 555-5555" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Billing contact email
            <input className="input" type="email" value={form.billingContactEmail ?? ""} onChange={(e) => update({ billingContactEmail: e.target.value })} placeholder="billing@facility.org" />
          </label>
        </div>
      </fieldset>
      {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{err}</p>}
      <button className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy}>{busy ? "Creating…" : "Create pending account"}</button>
    </form>
  );
}

export function ManageContract({ index, onTerms }: { index: number; onTerms: (k: number) => void }) {
  const { db, setClientActive } = useStore();
  const c = db.clients[index];
  if (!c) return null;
  const clientKey = c.id ?? String(c.slot ?? index);
  const versions = (db.contractVersions ?? [])
    .filter((v) => v.clientId === clientKey)
    .slice()
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || b.version - a.version);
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
            <div className="tnum text-[12.5px] text-muted">
              ${c.rates[s].base} base · ${c.rates[s].rate}/mi
              {c.rates[s].includedMiles ? ` · ${c.rates[s].includedMiles} mi included` : ""}
              {c.rates[s].pricingModel ? ` · ${c.rates[s].pricingModel}` : ""}
            </div>
            {(c.rates[s].itemTypes?.length || c.rates[s].locations?.length) && (
              <div className="mt-0.5 truncate text-[11.5px] text-muted">
                {c.rates[s].itemTypes?.length ? `Items: ${c.rates[s].itemTypes!.join(", ")}` : ""}
                {c.rates[s].itemTypes?.length && c.rates[s].locations?.length ? " · " : ""}
                {c.rates[s].locations?.length ? `Locations: ${c.rates[s].locations!.join(", ")}` : ""}
              </div>
            )}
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
      {versions.length > 0 && (
        <div className="mt-1 border-t border-ink/[0.07] pt-3">
          <div className="label">Version history</div>
          <div className="mt-2 grid gap-1.5">
            {versions.slice(0, 12).map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-sand px-3 py-2 text-[12.5px]">
                <b className="truncate">{v.service}</b>
                <span className="tnum rounded-full bg-white px-2 py-0.5 font-bold ring-1 ring-ink/10">v{v.version}</span>
                <span className={`rounded-full px-2 py-0.5 font-semibold ${v.status === "Active" ? "bg-emerald-100 text-emerald-800" : "bg-ink/10 text-ink/60"}`}>
                  {v.status}
                </span>
                {v.contractNumber && <span className="text-muted">{v.contractNumber}</span>}
                <span className="ml-auto shrink-0 text-muted">
                  {v.approvedBy ? `by ${v.approvedBy}` : ""}
                  {v.approvedAt ? ` · ${new Date(v.approvedAt).toLocaleDateString()}` : ""}
                </span>
                {v.effectiveDate && <span className="w-full text-muted">Effective {v.effectiveDate}{v.expirationDate ? ` → ${v.expirationDate}` : ""}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <ContractDocuments index={index} clientKey={clientKey} serviceOptions={Object.keys(c.rates)} />
    </div>
  );
}

export function ContractDocuments({
  index,
  clientKey,
  serviceOptions,
}: {
  index: number;
  clientKey: string;
  serviceOptions: string[];
}) {
  const { db, uploadContractDocument, contractDocumentUrl, serverMode } = useStore();
  const documents = (db.contractDocuments ?? [])
    .filter((document) => document.clientId === clientKey)
    .slice()
    .sort((a, b) => (b.uploadedAt ?? "").localeCompare(a.uploadedAt ?? "") || b.version - a.version);
  const [kind, setKind] = useState("Agreement");
  const [service, setService] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  return (
    <div className="mt-1 border-t border-ink/[0.07] pt-3">
      <div className="label">Contract documents</div>
      <div className="mt-2 grid gap-2">
        {documents.map((document) => (
          <div key={document.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-sand px-3 py-2 text-[12.5px]">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{document.fileName}</div>
              <div className="truncate text-muted">
                {document.kind} · v{document.version}
                {document.service ? ` · ${document.service}` : ""}
                {document.uploadedBy ? ` · ${document.uploadedBy}` : ""}
                {document.uploadedAt ? ` · ${new Date(document.uploadedAt).toLocaleDateString()}` : ""}
              </div>
            </div>
            <span className={`rounded-full px-2 py-0.5 font-semibold ${document.status === "Signed" ? "bg-emerald-100 text-emerald-800" : "bg-ink/10 text-ink/60"}`}>
              {document.status}
            </span>
            <button
              className="btn btn-sm"
              disabled={!document.storagePath}
              onClick={async () => {
                const url = await contractDocumentUrl(document.id);
                if (url) window.open(url, "_blank", "noopener,noreferrer");
              }}
            >
              {document.storagePath ? "Open" : "Local only"}
            </button>
          </div>
        ))}
        {documents.length === 0 && (
          <p className="rounded-xl border border-dashed border-ink/20 p-3 text-center text-[12.5px] text-muted">No contract documents yet.</p>
        )}
      </div>

      <form
        className="mt-2 grid gap-2 rounded-xl border border-ink/10 p-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setErr("");
          if (!file) {
            setErr("Choose a document to upload.");
            return;
          }
          setBusy(true);
          const ok = await uploadContractDocument(index, {
            file,
            kind: kind as "Agreement" | "Signed agreement" | "Amendment",
            service: service || undefined,
            effectiveDate: effectiveDate || undefined,
            notes: notes.trim() || undefined,
          });
          setBusy(false);
          if (ok) {
            setFile(null);
            setNotes("");
            setEffectiveDate("");
          }
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-[12px] font-semibold">Type
            <select className="input !min-h-[38px] text-[13px]" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option>Agreement</option><option>Signed agreement</option><option>Amendment</option>
            </select>
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">Service (optional)
            <select className="input !min-h-[38px] text-[13px]" value={service} onChange={(e) => setService(e.target.value)}>
              <option value="">Entire contract</option>
              {serviceOptions.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">Effective date
            <input className="input !min-h-[38px] text-[13px]" type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">Document
            <input className="input !min-h-[38px] text-[13px]" type="file" accept=".pdf,.doc,.docx,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        </div>
        <label className="grid gap-1 text-[12px] font-semibold">Notes
          <input className="input !min-h-[38px] text-[13px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Signed copy returned 12 Jan" />
        </label>
        {err && <p role="alert" className="text-[12px] font-semibold text-red-700">{err}</p>}
        {!serverMode && <p className="text-[11.5px] text-muted">Demo mode records metadata only; files require Supabase storage.</p>}
        <button className="btn btn-sm" type="submit" disabled={busy} aria-busy={busy}>{busy ? "Uploading…" : "Upload document"}</button>
      </form>
    </div>
  );
}

type ReturnChoice = "One way" | "Mileage premium" | "Double mileage" | "Defined return leg";

interface TierRow {
  upTo: string;
  rate: string;
  discount: string;
}

const TIER_INPUT = "input tnum !min-h-[38px] text-[13px]";

const listValue = (value: string): string[] | undefined => {
  const items = value.split(",").map((item) => item.trim()).filter(Boolean);
  return items.length ? items : undefined;
};

export function TermsForm({ clientIdx, termIdx, onDone }: { clientIdx: number; termIdx: number; onDone: () => void }) {
  const { db, saveTerms } = useStore();
  const c = db.clients[clientIdx];
  const s = Object.keys(c.rates)[termIdx];
  const t: RateTerms = (s ? c.rates[s] : STANDARD_RATE) as RateTerms;
  const clientKey = c.id ?? String(c.slot ?? clientIdx);
  const activeVersion = (db.contractVersions ?? [])
    .filter((v) => v.clientId === clientKey && v.service === s && v.status === "Active")
    .sort((a, b) => b.version - a.version)[0];

  const defaultReturn: ReturnChoice =
    t.returnMethod === "Defined return leg"
      ? "Defined return leg"
      : t.returnMethod === "Double mileage" || t.returnMode === "Round trip"
        ? "Double mileage"
        : t.returnMode === "Mileage premium"
          ? "Mileage premium"
          : "One way";
  const defaultQuantity: RateTerms["quantityMode"] =
    t.quantityMode ??
    (t.units === "Per trip"
      ? "None"
      : t.tier > 0 || t.discount > 0
        ? "Tiered per item"
        : "Per item");

  const [service, setService] = useState(s || "");
  const [form, setForm] = useState({
    base: t.base,
    rate: t.rate,
    premium: t.premium,
    tier: t.tier,
    discount: t.discount,
    pricingModel: t.pricingModel ?? "Mileage from first mile",
    includedMiles: t.includedMiles ?? 0,
    includedMilesScope: t.includedMilesScope ?? "Entire request",
    excessRate: t.excessRate ?? t.rate,
    baseScope: t.baseScope ?? "Entire request",
    distanceMethod:
      t.distanceMethod ??
      (t.basis === "Original pickup"
        ? "Original pickup to each destination"
        : "Consecutive segments by destination quantity"),
    returnChoice: defaultReturn,
    returnMiles: t.returnMiles ?? 0,
    quantityMode: defaultQuantity as string,
    tierReset: t.tierReset ?? "Each destination",
    stopsEnabled: t.stopsEnabled ?? false,
    includedStops: t.includedStops ?? 0,
    extraStopFee: t.extraStopFee ?? 0,
    stopChargeBasis: t.stopChargeBasis ?? "Delivery visits",
    stopChargeScope: t.stopChargeScope ?? "Entire request",
    waitingEnabled: t.waitingEnabled ?? false,
    includedWaitMinutes: t.includedWaitMinutes ?? 0,
    waitIncrementMinutes: t.waitIncrementMinutes ?? 10,
    waitIncrementRate: t.waitIncrementRate ?? 0,
    partialIncrement: t.partialIncrement ?? "Round up",
    waitingScope: t.waitingScope ?? "Per order",
    minimumQuantity: t.minimumQuantity ?? 0,
    minimumAffectsTiers: t.minimumAffectsTiers !== false,
    minimumCharge: t.minimumCharge ?? 0,
    minimumChargeScope: t.minimumChargeScope ?? "Transportation only",
    currency: t.currency ?? "USD",
    contractNumber: t.contractNumber ?? activeVersion?.contractNumber ?? "",
    effectiveDate: t.effectiveDate ?? activeVersion?.effectiveDate ?? "",
    expirationDate: t.expirationDate ?? activeVersion?.expirationDate ?? "",
    itemTypes: (t.itemTypes ?? activeVersion?.terms.itemTypes ?? []).join(", "),
    locations: (t.locations ?? activeVersion?.terms.locations ?? []).join(", "),
  });
  const [tierRows, setTierRows] = useState<TierRow[]>(
    (t.tiers ?? []).map((tier) => ({
      upTo: tier.upTo === null ? "" : String(tier.upTo),
      rate: tier.rate === undefined ? "" : String(tier.rate),
      discount: tier.discountPct === undefined ? "" : String(tier.discountPct),
    }))
  );
  const [busy, setBusy] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const set = (k: string, v: any) => setForm((p) => ({ ...p, [k]: v }));
  const tiered = form.quantityMode === "Tiered per item";

  const updateTier = (index: number, patch: Partial<TierRow>) =>
    setTierRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!service.trim()) { alert("Choose a service name."); return; }
        const tiers: QuantityTier[] | undefined =
          tiered && tierRows.length
            ? tierRows.map((row) => {
                const upTo = row.upTo.trim() === "" ? null : Math.trunc(+row.upTo);
                if (row.rate.trim() !== "") {
                  return { upTo, rate: +row.rate };
                }
                if (row.discount.trim() !== "") {
                  return { upTo, discountPct: +row.discount };
                }
                return { upTo, rate: +form.rate };
              })
            : undefined;
        const returnMode: RateTerms["returnMode"] =
          form.returnChoice === "Double mileage"
            ? "Round trip"
            : form.returnChoice === "Mileage premium"
              ? "Mileage premium"
              : "One way";
        const returnMethod: RateTerms["returnMethod"] =
          form.returnChoice === "Double mileage"
            ? "Double mileage"
            : form.returnChoice === "Defined return leg"
              ? "Defined return leg"
              : undefined;
        setBusy(true);
        const ok = await saveTerms(clientIdx, service.trim(), {
          base: +form.base,
          rate: +form.rate,
          premium: +form.premium,
          tier: Math.trunc(+form.tier),
          discount: +form.discount,
          basis: form.distanceMethod === "Original pickup to each destination" ? "Original pickup" : "Previous stop",
          units: form.quantityMode === "None" ? "Per trip" : "Per item",
          returnMode,
          returnMethod,
          returnMiles: +form.returnMiles,
          pricingModel: form.pricingModel as RateTerms["pricingModel"],
          includedMiles: +form.includedMiles,
          includedMilesScope: form.includedMilesScope as RateTerms["includedMilesScope"],
          excessRate: +form.excessRate,
          baseScope: form.baseScope as RateTerms["baseScope"],
          distanceMethod: form.distanceMethod as RateTerms["distanceMethod"],
          quantityMode: form.quantityMode as RateTerms["quantityMode"],
          tiers,
          tierReset: form.tierReset as RateTerms["tierReset"],
          stopsEnabled: form.stopsEnabled,
          includedStops: Math.trunc(+form.includedStops),
          extraStopFee: +form.extraStopFee,
          stopChargeBasis: form.stopChargeBasis as RateTerms["stopChargeBasis"],
          stopChargeScope: form.stopChargeScope as RateTerms["stopChargeScope"],
          waitingEnabled: form.waitingEnabled,
          includedWaitMinutes: Math.trunc(+form.includedWaitMinutes),
          waitIncrementMinutes: Math.trunc(+form.waitIncrementMinutes),
          waitIncrementRate: +form.waitIncrementRate,
          partialIncrement: form.partialIncrement as RateTerms["partialIncrement"],
          waitingScope: form.waitingScope as RateTerms["waitingScope"],
          minimumQuantity: Math.trunc(+form.minimumQuantity),
          minimumAffectsTiers: form.minimumAffectsTiers,
          minimumCharge: +form.minimumCharge,
          minimumChargeScope: form.minimumChargeScope as RateTerms["minimumChargeScope"],
          currency: form.currency.trim() || "USD",
          contractNumber: form.contractNumber.trim() || undefined,
          effectiveDate: form.effectiveDate || undefined,
          expirationDate: form.expirationDate || undefined,
          itemTypes: listValue(form.itemTypes),
          locations: listValue(form.locations),
        });
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <label className="grid gap-1.5 text-sm font-semibold">Service name
        <input className="input" list="catalog" required readOnly={!!s} value={service} onChange={(e) => setService(e.target.value)} placeholder="e.g. Specimen tubes" />
        <datalist id="catalog">{CATALOG.map((v) => <option key={v}>{v}</option>)}</datalist>
      </label>

      <fieldset className="grid gap-3 rounded-xl border border-ink/10 p-3">
        <legend className="label px-1">Contract record</legend>
        <p className="text-[12px] text-muted">Saving creates a new version and supersedes the previous one; existing orders keep their original pricing.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Contract number
            <input className="input" value={form.contractNumber} onChange={(e) => set("contractNumber", e.target.value)} placeholder="e.g. NB-2026-0142" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Effective date
            <input className="input" type="date" value={form.effectiveDate} onChange={(e) => set("effectiveDate", e.target.value)} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Expiration date
            <input className="input" type="date" value={form.expirationDate} onChange={(e) => set("expirationDate", e.target.value)} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Applicable item types
            <input className="input" value={form.itemTypes} onChange={(e) => set("itemTypes", e.target.value)} placeholder="Comma separated, e.g. Surgical trays, Specimen tubes" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Applicable locations
            <input className="input" value={form.locations} onChange={(e) => set("locations", e.target.value)} placeholder="Comma separated, e.g. Main depot, Valley hospital" />
          </label>
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Base fee ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.base} onChange={(e) => set("base", +e.target.value)} required /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Standard rate / mi ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.rate} onChange={(e) => set("rate", +e.target.value)} required /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Pricing model
          <select className="input" value={form.pricingModel} onChange={(e) => set("pricingModel", e.target.value)}>
            <option>Mileage from first mile</option>
            <option>Base fee with included mileage</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Base fee applies
          <select className="input" value={form.baseScope} onChange={(e) => set("baseScope", e.target.value)}>
            <option>Entire request</option><option>Each destination</option><option>Each item</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Included miles<input className="input tnum" type="number" step="0.1" min={0} value={form.includedMiles} onChange={(e) => set("includedMiles", +e.target.value)} /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Included miles apply
          <select className="input" value={form.includedMilesScope} onChange={(e) => set("includedMilesScope", e.target.value)}>
            <option>Entire request</option><option>Each destination</option><option>Each segment</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Additional-mile rate ($)
          <input className="input tnum" type="number" step="0.01" min={0} value={form.excessRate} onChange={(e) => set("excessRate", +e.target.value)} />
        </label>
      </div>

      <label className="grid gap-1.5 text-sm font-semibold">Distance method
        <select className="input" value={form.distanceMethod} onChange={(e) => set("distanceMethod", e.target.value)}>
          <option>Original pickup to each destination</option>
          <option>Consecutive segments by destination quantity</option>
          <option>Consecutive segments by onboard quantity</option>
        </select>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Return treatment
          <select className="input" value={form.returnChoice} onChange={(e) => set("returnChoice", e.target.value)}>
            <option>One way</option><option>Mileage premium</option><option>Double mileage</option><option>Defined return leg</option>
          </select>
        </label>
        {form.returnChoice === "Mileage premium" && (
          <label className="grid gap-1.5 text-sm font-semibold">Premium (%)<input className="input tnum" type="number" min={0} value={form.premium} onChange={(e) => set("premium", +e.target.value)} /></label>
        )}
        {form.returnChoice === "Defined return leg" && (
          <label className="grid gap-1.5 text-sm font-semibold">Return miles<input className="input tnum" type="number" step="0.1" min={0} value={form.returnMiles} onChange={(e) => set("returnMiles", +e.target.value)} /></label>
        )}
      </div>

      <fieldset className="grid gap-3 rounded-xl border border-ink/10 p-3">
        <legend className="label px-1">Quantity</legend>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-semibold">Quantity effect
            <select className="input" value={form.quantityMode} onChange={(e) => set("quantityMode", e.target.value)}>
              <option>None</option><option>Per item</option><option>Tiered per item</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Tiers reset
            <select className="input" value={form.tierReset} onChange={(e) => set("tierReset", e.target.value)}>
              <option>Entire request</option><option>Each destination</option><option>Each segment</option>
            </select>
          </label>
        </div>
        {tiered && (
          <div className="grid gap-2">
            <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-[11px] font-bold uppercase tracking-wider text-muted">
              <span>Up to item</span><span>Rate / mi</span><span>Discount %</span><span />
            </div>
            {tierRows.map((row, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
                <input className={TIER_INPUT} type="number" min={1} placeholder="onward" value={row.upTo} onChange={(e) => updateTier(i, { upTo: e.target.value })} />
                <input className={TIER_INPUT} type="number" min={0} step="0.01" placeholder="rate" value={row.rate} onChange={(e) => updateTier(i, { rate: e.target.value })} />
                <input className={TIER_INPUT} type="number" min={0} max={100} placeholder="0" value={row.discount} onChange={(e) => updateTier(i, { discount: e.target.value })} />
                <button type="button" className="btn btn-sm btn-ghost !text-red-700" onClick={() => setTierRows((rows) => rows.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            <button type="button" className="btn btn-sm border-dashed" onClick={() => setTierRows((rows) => [...rows, { upTo: "", rate: "", discount: "" }])}>+ Add tier</button>
            {tierRows.length === 0 && (
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-sm font-semibold">Full-price items<input className="input tnum" type="number" min={0} step={1} value={form.tier} onChange={(e) => set("tier", +e.target.value)} /></label>
                <label className="grid gap-1.5 text-sm font-semibold">Discount %<input className="input tnum" type="number" min={0} max={100} value={form.discount} onChange={(e) => set("discount", +e.target.value)} /></label>
              </div>
            )}
          </div>
        )}
      </fieldset>

      <fieldset className="grid gap-3 rounded-xl border border-ink/10 p-3">
        <legend className="label px-1">Stops</legend>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-pine-800" checked={form.stopsEnabled} onChange={(e) => set("stopsEnabled", e.target.checked)} />
          Charge for additional stops
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-semibold">Included stops<input className="input tnum" type="number" min={0} value={form.includedStops} onChange={(e) => set("includedStops", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Extra-stop fee ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.extraStopFee} onChange={(e) => set("extraStopFee", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Counts as a stop
            <select className="input" value={form.stopChargeBasis} onChange={(e) => set("stopChargeBasis", e.target.value)}>
              <option>Delivery visits</option><option>Pickup visits</option><option>Both</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Allowance scope
            <select className="input" value={form.stopChargeScope} onChange={(e) => set("stopChargeScope", e.target.value)}>
              <option>Entire request</option><option>Each destination</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset className="grid gap-3 rounded-xl border border-ink/10 p-3">
        <legend className="label px-1">Waiting time</legend>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-pine-800" checked={form.waitingEnabled} onChange={(e) => set("waitingEnabled", e.target.checked)} />
          Charge for waiting time
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-semibold">Included minutes<input className="input tnum" type="number" min={0} value={form.includedWaitMinutes} onChange={(e) => set("includedWaitMinutes", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Billing increment (min)<input className="input tnum" type="number" min={1} value={form.waitIncrementMinutes} onChange={(e) => set("waitIncrementMinutes", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Amount per increment ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.waitIncrementRate} onChange={(e) => set("waitIncrementRate", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Partial increments
            <select className="input" value={form.partialIncrement} onChange={(e) => set("partialIncrement", e.target.value)}>
              <option>Round up</option><option>Proportional</option><option>Full increments only</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Allowance scope
            <select className="input" value={form.waitingScope} onChange={(e) => set("waitingScope", e.target.value)}>
              <option>Per order</option><option>Per stop</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset className="grid gap-3 rounded-xl border border-ink/10 p-3">
        <legend className="label px-1">Minimums</legend>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-semibold">Minimum quantity<input className="input tnum" type="number" min={0} value={form.minimumQuantity} onChange={(e) => set("minimumQuantity", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Minimum charge ($)<input className="input tnum" type="number" step="0.01" min={0} value={form.minimumCharge} onChange={(e) => set("minimumCharge", +e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm font-semibold">Minimum charge scope
            <select className="input" value={form.minimumChargeScope} onChange={(e) => set("minimumChargeScope", e.target.value)}>
              <option>Transportation only</option><option>Final total</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Currency<input className="input" value={form.currency} onChange={(e) => set("currency", e.target.value)} placeholder="USD" /></label>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-pine-800" checked={form.minimumAffectsTiers} onChange={(e) => set("minimumAffectsTiers", e.target.checked)} />
          Minimum quantity also affects mileage tiers
        </label>
      </fieldset>

      <button className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save terms"}</button>
    </form>
  );
}
