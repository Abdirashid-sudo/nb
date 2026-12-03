"use client";
import {
  GENDER_OPTIONS,
  STAFF_KIND_OPTIONS,
  US_STATES,
  type ClientDetails,
  type StaffDetails,
} from "@/lib/account-fields";

export function ClientDetailsFields({
  value,
  onChange,
}: {
  value: ClientDetails;
  onChange: (patch: Partial<ClientDetails>) => void;
}) {
  return (
    <>
      <label className="grid gap-1.5 text-sm font-semibold">Company name
        <input className="input" required value={value.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. Valley hospital" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">First name
          <input className="input" required value={value.firstName} onChange={(e) => onChange({ firstName: e.target.value })} placeholder="First name" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Last name
          <input className="input" required value={value.lastName} onChange={(e) => onChange({ lastName: e.target.value })} placeholder="Last name" />
        </label>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">Gender / sex
        <select className="input" required value={value.gender} onChange={(e) => onChange({ gender: e.target.value })}>
          <option value="" disabled>Select an option</option>
          {GENDER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">Company address
        <input className="input" required value={value.companyAddress} onChange={(e) => onChange({ companyAddress: e.target.value })} placeholder="Street, city, state, ZIP" />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">Company phone number
        <input className="input" type="tel" required value={value.phone} onChange={(e) => onChange({ phone: e.target.value })} placeholder="(555) 555-5555" />
      </label>
      <div className="grid gap-3 rounded-xl border border-ink/10 bg-white/60 p-3 sm:grid-cols-2">
        <div className="sm:col-span-2 text-[12px] font-bold uppercase tracking-wider text-muted">Contact person</div>
        <label className="grid gap-1.5 text-sm font-semibold">Name
          <input className="input" required value={value.contactName} onChange={(e) => onChange({ contactName: e.target.value })} placeholder="Ops manager name" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Phone number
          <input className="input" type="tel" required value={value.contactPhone} onChange={(e) => onChange({ contactPhone: e.target.value })} placeholder="(555) 555-5555" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Email address
          <input className="input" type="email" required value={value.contactEmail} onChange={(e) => onChange({ contactEmail: e.target.value })} placeholder="contact@facility.org" />
        </label>
      </div>
    </>
  );
}

export function StaffDetailsFields({
  value,
  onChange,
}: {
  value: StaffDetails;
  onChange: (patch: Partial<StaffDetails>) => void;
}) {
  const isCompany = value.staffKind === "company";
  return (
    <>
      <label className="grid gap-1.5 text-sm font-semibold">Staff type
        <select
          className="input"
          value={value.staffKind}
          onChange={(e) => onChange({ staffKind: e.target.value as StaffDetails["staffKind"] })}
        >
          {STAFF_KIND_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      {isCompany && (
        <label className="grid gap-1.5 text-sm font-semibold">Company name
          <input className="input" value={value.companyName} onChange={(e) => onChange({ companyName: e.target.value })} placeholder="Company legal name" />
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1.5 text-sm font-semibold">First name
          <input className="input" required value={value.firstName} onChange={(e) => onChange({ firstName: e.target.value })} placeholder="First name" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Last name
          <input className="input" required value={value.lastName} onChange={(e) => onChange({ lastName: e.target.value })} placeholder="Last name" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Middle initial
          <input className="input" maxLength={1} value={value.middleInitial} onChange={(e) => onChange({ middleInitial: e.target.value })} placeholder="M" />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {isCompany ? (
          <>
            <label className="grid gap-1.5 text-sm font-semibold">Company TIN
              <input className="input" required value={value.tin} onChange={(e) => onChange({ tin: e.target.value })} placeholder="Tax ID Number" autoComplete="off" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">SSN (optional)
              <input className="input" value={value.ssn} onChange={(e) => onChange({ ssn: e.target.value })} placeholder="Optional" autoComplete="off" />
            </label>
          </>
        ) : (
          <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Social Security Number (SSN)
            <input className="input" required value={value.ssn} onChange={(e) => onChange({ ssn: e.target.value })} placeholder="XXX-XX-XXXX" autoComplete="off" />
          </label>
        )}
      </div>
      <div className="grid gap-3 rounded-xl border border-ink/10 bg-white/60 p-3">
        <div className="text-[12px] font-bold uppercase tracking-wider text-muted">Mailing address</div>
        <label className="grid gap-1.5 text-sm font-semibold">Address 1
          <input className="input" required value={value.address1} onChange={(e) => onChange({ address1: e.target.value })} placeholder="Street address" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Address 2
          <input className="input" value={value.address2} onChange={(e) => onChange({ address2: e.target.value })} placeholder="Apt, suite, unit (optional)" />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1.5 text-sm font-semibold">City
            <input className="input" required value={value.city} onChange={(e) => onChange({ city: e.target.value })} placeholder="City" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">State
            <select className="input" required value={value.state} onChange={(e) => onChange({ state: e.target.value })}>
              <option value="" disabled>Select a state</option>
              {US_STATES.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">ZIP code
            <input className="input" required value={value.zip} onChange={(e) => onChange({ zip: e.target.value })} placeholder="12345" inputMode="numeric" />
          </label>
        </div>
      </div>
    </>
  );
}
