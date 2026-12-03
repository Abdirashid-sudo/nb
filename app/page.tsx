"use client";
import Link from "next/link";
import { useState } from "react";
import { FleetMap } from "@/components/ui";
import { WhyWorkWith } from "@/components/WhyWorkWith";
import { Logo } from "@/components/Logo";
import { ClientDetailsFields } from "@/components/AccountFields";
import { clientDetailsError, EMPTY_CLIENT_DETAILS, normalizeClientDetails, type ClientDetails } from "@/lib/account-fields";

const SERVICES = [
  ["🧪", "Laboratory Specimens", "Transportation of laboratory samples, diagnostic materials and testing supplies between collection and testing facilities."],
  ["🔧", "Surgical Instruments & Trays", "Transportation between hospitals, surgical centers, equipment suppliers and sterilization facilities."],
  ["❄", "Temperature-Sensitive Transport", "Coolant-verified drivers for temperature-sensitive legs."],
  ["⚡", "Scheduled & Time-Sensitive Deliveries", "Deadline-conflict checking before a driver is ever assigned."],
  ["📸", "Delivery Confirmation", "At-stop photo evidence with review queue for exceptions."],
  ["📋", "Customized Service Arrangements", "Per-service rate cards — quoted prices lock at submission."],
];

const STEPS = [
  ["1", "Request", "Client or dispatch submits a multi-stop request with customized pricing."],
  ["2", "Assign", "Eligibility checks cooler, lift, capacity, clearance and deadlines."],
  ["3", "Track", "Live queue, driver route order, ETAs and instructions with acknowledgement."],
  ["4", "Confirm", "Delivery confirmation at the approved stop, reviewed before close-out."],
];

export default function LandingPage() {
  const [requested, setRequested] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState<ClientDetails & { email: string; note: string }>({
    ...EMPTY_CLIENT_DETAILS,
    email: "",
    note: "Account Manager",
  });

  const updateForm = (patch: Partial<ClientDetails>) => setForm((current) => ({ ...current, ...patch }));

  const registerOrganization = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const details = normalizeClientDetails(form);
    const invalid = clientDetailsError(details);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/register-organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...details,
          email: form.email,
          note: `Primary role: ${form.note}`,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok || json.error) {
        setError(typeof json.error === "string" ? json.error : "Could not submit your registration.");
        return;
      }
      setRequested(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-sand">
      {/* Top nav */}
      <header className="sticky top-0 z-30 border-b border-ink/[0.08] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center" aria-label="NB Courier home">
            <Logo className="h-11 w-auto sm:h-12" priority />
          </Link>
          <nav className="ml-auto hidden items-center gap-5 text-sm font-medium text-ink/70 md:flex" aria-label="Site">
            <a href="#services" className="hover:text-ink">Services</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#coverage" className="hover:text-ink">Coverage</a>
            <a href="#access" className="hover:text-ink">Client registration</a>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            <Link href="/login" className="btn btn-sm whitespace-nowrap sm:!min-h-[44px] sm:!px-4 sm:!text-sm">Sign in</Link>
            <a href="#access" className="btn btn-primary btn-sm hidden whitespace-nowrap sm:inline-flex sm:!min-h-[44px] sm:!px-4 sm:!text-sm">Create a Client Account</a>
            <button
              type="button"
              className="btn btn-sm !px-3 md:hidden"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                {menuOpen ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {menuOpen && (
          <div id="site-menu" className="border-t border-ink/10 bg-white px-4 pb-4 pt-2 md:hidden">
            <nav aria-label="Mobile site navigation" className="grid gap-1 text-sm font-medium text-ink/80">
              <a href="#services" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 hover:bg-sand">Services</a>
              <a href="#how" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 hover:bg-sand">How it works</a>
              <a href="#coverage" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 hover:bg-sand">Coverage</a>
              <a href="#access" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 hover:bg-sand">Client registration</a>
            </nav>
            <div className="mt-2">
              <Link href="/login" className="btn btn-primary w-full">Sign in</Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="overflow-hidden bg-pine-950 text-white">
          <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime-soft ring-1 ring-white/15">
                <span className="dot bg-emerald-400" /> Specialized Medical Transportation
              </p>
              <h1 className="mt-4 text-[34px] font-bold leading-[1.08] tracking-tight sm:text-[52px]">
                Medical courier your surgical schedule can trust.
              </h1>
              <p className="mt-4 max-w-[56ch] text-[15px] leading-relaxed text-white/75 sm:text-[17px]">
                Scheduled & Time-Sensitive Deliveries for clinics, labs and surgical centers —
                with eligibility-checked assignment, live tracking and delivery confirmation at every stop.
              </p>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <Link href="/login" className="btn btn-lg !border-transparent !bg-lime-soft !text-pine-950 hover:!bg-white">
                  Sign in to your workspace →
                </Link>
                <a href="#access" className="btn btn-lg !border-white/25 !bg-transparent !text-white hover:!bg-white/10">
                  Create a Client Account
                </a>
              </div>
              <div className="mt-6">
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/50">Mobile apps · Coming soon</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex cursor-not-allowed items-center gap-2.5 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-2 opacity-70"
                    title="iOS app — coming soon"
                    aria-label="iOS app, coming soon"
                  >
                    <svg viewBox="0 0 384 512" className="h-6 w-6 shrink-0 text-white" fill="currentColor" aria-hidden>
                      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
                    </svg>
                    <span className="leading-tight">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/60">Download on the</span>
                      <span className="block text-[15px] font-bold text-white">App Store</span>
                    </span>
                  </span>
                  <span
                    className="inline-flex cursor-not-allowed items-center gap-2.5 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-2 opacity-70"
                    title="Android app — coming soon"
                    aria-label="Android app, coming soon"
                  >
                    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-white" fill="currentColor" aria-hidden>
                      <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5z" />
                    </svg>
                    <span className="leading-tight">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/60">Get it on</span>
                      <span className="block text-[15px] font-bold text-white">Google Play</span>
                    </span>
                  </span>
                </div>
              </div>
              <dl className="mt-8 grid max-w-[520px] grid-cols-3 gap-3 text-center">
                {[
                  ["On-time", "7/9", "confirmation-reviewed"],
                  ["Time-sensitive", "< 45 min", "deadline checks"],
                  ["Coverage", "50 states", "specialized network"],
                ].map(([l, v, h]) => (
                  <div key={l} className="rounded-2xl bg-white/[0.07] px-2 py-3 ring-1 ring-white/10">
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-white/60">{l}</dt>
                    <dd className="tnum mt-1 text-[20px] font-bold">{v}</dd>
                    <dd className="text-[11px] text-white/55">{h}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[11.5px] text-white/45">Production SLAs are customized per client.</p>
            </div>
            <div className="rounded-3xl bg-white p-4 text-ink shadow-pop sm:p-5">
              <div className="label">Live operations</div>
              <div className="mt-1 text-[18px] font-bold tracking-tight">Dispatch desk · 10:30 AM</div>
              <div className="mt-3"><FleetMap /></div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[["6", "active"], ["2", "in transit"], ["2/3", "online"]].map(([v, l]) => (
                  <div key={l} className="rounded-xl bg-sand px-2 py-2">
                    <div className="tnum text-[17px] font-bold">{v}</div>
                    <div className="text-[11px] font-medium text-muted">{l}</div>
                  </div>
                ))}
              </div>
              <Link href="/login" className="btn btn-primary mt-4 w-full">Open the workspace</Link>
              <p className="mt-2 text-center text-[12px] text-muted">One account per role — assigned by your administrator.</p>
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="services" className="mx-auto max-w-[1280px] scroll-mt-20 px-4 py-12 sm:px-6">
          <div className="label">What We Transport</div>
          <h2 className="mt-1 text-[26px] font-bold tracking-tight sm:text-[32px]">Supporting Healthcare at Every Step.</h2>
          <p className="mt-1 max-w-[70ch] text-[14px] text-muted">Specialized courier services designed to support the movement of medical supplies, equipment, instruments and laboratory materials between healthcare facilities and their service partners.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map(([icon, t, d]) => (
              <div key={t} className="card card-hover">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-pine-100 text-xl" aria-hidden>{icon}</span>
                <h3 className="mt-3 text-[16px] font-bold">{t}</h3>
                <p className="mt-1 text-[13.5px] leading-snug text-muted">{d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How */}
        <section id="how" className="border-y border-ink/[0.08] bg-white">
          <div className="mx-auto max-w-[1280px] scroll-mt-20 px-4 py-12 sm:px-6">
            <div className="label">How it works</div>
            <h2 className="mt-1 text-[26px] font-bold tracking-tight sm:text-[32px]">Request to delivery confirmation in four steps</h2>
            <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([n, t, d]) => (
                <li key={t} className="rounded-2xl border border-ink/10 p-4 shadow-sm">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-pine-800 text-sm font-bold text-white tnum">{n}</span>
                  <h3 className="mt-2.5 text-[15px] font-bold">{t}</h3>
                  <p className="mt-1 text-[13px] leading-snug text-muted">{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Coverage + roles */}
        <section id="coverage" className="mx-auto grid max-w-[1280px] scroll-mt-20 gap-4 px-4 py-12 sm:px-6 lg:grid-cols-2">
          <div className="card">
            <div className="label">Coverage</div>
            <h2 className="section-title mt-0.5 !text-[22px]">Regional Expertise. Interstate Capability.</h2>
            <p className="section-sub">
              Based in Minnesota, NB Courier supports the transportation needs of healthcare organizations across the region, with interstate transportation available through coordinated service arrangements.
            </p>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              Whether you require recurring transportation between facilities, an urgent pickup or a longer-distance delivery, we work with your organization to develop a service arrangement aligned with your operational requirements.
            </p>
            <div className="mt-3"><FleetMap /></div>
          </div>
          <div id="roles" className="card scroll-mt-24 !border-pine-800/20 !bg-pine-950 !text-white">
            <div className="label !text-lime-soft">Sign in</div>
            <h2 className="mt-0.5 text-[22px] font-bold tracking-tight">One account, one workspace</h2>
            <p className="mt-1 text-[13.5px] text-white/70">Roles are assigned by your administrator. You only ever see what your role is allowed to see.</p>
            <div className="mt-4 grid gap-2">
              {[
                ["⬣ Operations", "Dispatchers, managers, admins — live queue, fleet, exceptions, customized arrangements.", "/login"],
                ["● Drivers", "Route order, ETAs, instructions, pickup and delivery confirmation capture.", "/login"],
                ["◈ Clients", "Request deliveries, track stops, review customized service pricing.", "/login"],
              ].map(([t, d, href]) => (
                <Link key={t as string} href={href as string} className="flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3.5 ring-1 ring-white/10 transition hover:bg-white/[0.12]">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold">{t}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-white/60">{d as string}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-white/50" aria-hidden>→</span>
                </Link>
              ))}
            </div>
            <Link href="/login" className="btn mt-4 w-full !border-transparent !bg-lime-soft !text-pine-950 hover:!bg-white">Sign in →</Link>
          </div>
        </section>

        {/* Approach */}
        <section id="approach" className="border-y border-ink/[0.08] bg-white">
          <div className="mx-auto max-w-[1280px] scroll-mt-20 px-4 py-12 sm:px-6">
            <div className="label">Our Approach</div>
            <h2 className="mt-1 text-[26px] font-bold tracking-tight sm:text-[32px]">More Than a Pickup and Delivery</h2>
            <div className="mt-3 grid max-w-[80ch] gap-3 text-[14px] leading-relaxed text-muted">
              <p>
                We understand that medical transportation is part of a larger healthcare operation. A delayed instrument tray, misplaced specimen or missed delivery can affect schedules, resources and patient care.
              </p>
              <p>
                At NB Courier, our approach is centered on understanding your transportation requirements, coordinating deliveries with your team and maintaining communication throughout the process.
              </p>
              <p>
                We work with healthcare organizations to develop transportation arrangements that support their daily operations, recurring needs and time-sensitive requests.
              </p>
            </div>
          </div>
        </section>

        <WhyWorkWith />

        {/* Access */}
        <section id="access" className="mx-auto max-w-[1280px] scroll-mt-20 px-4 pb-14 sm:px-6">
          <div className="card !p-6 sm:!p-8">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
              <div>
                <div className="label">Create a Client Account</div>
                <h2 className="mt-1 text-[24px] font-bold tracking-tight sm:text-[28px]">New to NB Courier?</h2>
                <p className="mt-2 max-w-[52ch] text-[14px] leading-relaxed text-muted">
                  Client organizations register here for review by an NB Courier administrator.
                  Once approved, your Account Manager can sign in and manage your team.
                  NB Courier staff accounts are provisioned internally and are not requested here.
                </p>
                <ul className="mt-4 space-y-2 text-[13.5px]">
                  {[["✓ Chain-of-custody confirmation", "Photo evidence gated to the approved stop"], ["✓ Customized pricing", "Rate cards locked at submission"], ["✓ Role-scoped access", "Financials and admin stay restricted"]].map(([t, d]) => (
                    <li key={t} className="flex gap-2.5"><span className="font-bold">{t}</span><span className="text-muted">— {d}</span></li>
                  ))}
                </ul>
              </div>
              {requested ? (
                <div role="status" className="grid gap-3 rounded-2xl bg-sand p-5 text-center sm:p-6">
                  <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-xl text-emerald-800" aria-hidden>✓</span>
                  <div>
                    <p className="text-[16px] font-bold">Registration submitted</p>
                    <p className="mt-1 text-[13px] text-muted">
                      Thanks — your organization is pending review. An NB Courier
                      administrator will approve it, then your account manager can
                      sign in and manage your team.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <button className="btn" type="button" onClick={() => setRequested(false)}>Send another</button>
                    <Link href="/login" className="btn btn-primary">Go to sign-in →</Link>
                  </div>
                </div>
              ) : (
                <form className="grid gap-3 rounded-2xl bg-sand p-4 sm:p-5" onSubmit={registerOrganization}>
                  <label className="grid gap-1.5 text-sm font-semibold">Work email
                    <input className="input" type="email" required placeholder="you@facility.org" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
                  </label>
                  <ClientDetailsFields value={form} onChange={updateForm} />
                  <label className="grid gap-1.5 text-sm font-semibold">Primary role
                    <select className="input" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}>
                      <option>Account Manager</option>
                      <option>Account Supervisor</option>
                      <option>Operational User</option>
                    </select>
                  </label>
                  {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{error}</p>}
                  <button className="btn btn-primary btn-lg" type="submit" disabled={submitting} aria-busy={submitting}>
                    {submitting ? "Submitting…" : "Create a Client Account"}
                  </button>
                  <p className="text-center text-[12px] text-muted">Registrations are reviewed before access is granted. Already provisioned? <Link href="/login" className="font-bold text-pine-800 underline">Sign in</Link>.</p>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/10 bg-white">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-3 px-4 py-5 text-[13px] text-muted sm:px-6">
          <Link href="/" className="inline-flex items-center" aria-label="NB Courier home">
            <Logo className="h-9 w-auto" />
          </Link>
          <span className="ml-auto flex gap-2">
            <a href="#access" className="btn btn-sm">Client registration</a>
            <Link href="/login" className="btn btn-sm">Sign in</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
