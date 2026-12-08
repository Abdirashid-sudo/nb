"use client";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { AuditEvent } from "@/lib/types";
import { Badge, Card, EmptyState, SectionHeader } from "./ui";

const shortTime = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
};

function detail(value: unknown): string {
  if (value === undefined || value === null) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function AuditLog() {
  const { db } = useStore();
  const events = db.auditEvents ?? [];
  const [query, setQuery] = useState("");
  const [entity, setEntity] = useState("All");
  const [result, setResult] = useState("All");

  const entityTypes = useMemo(
    () => Array.from(new Set(events.map((event) => event.entityType).filter(Boolean))).sort(),
    [events]
  );

  const filtered = events.filter((event) => {
    if (entity !== "All" && event.entityType !== entity) return false;
    if (result !== "All" && event.result !== result) return false;
    if (!query.trim()) return true;
    const haystack = [
      event.action,
      event.actorName,
      event.actorEmail,
      event.actorRole,
      event.entityType,
      event.entityId,
      event.reason,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  return (
    <div className="grid gap-4">
      <Card>
        <SectionHeader
          eyebrow="Security"
          title="Audit history"
          sub="Who did what, when, to which record, the result, and the before/after values. Access is restricted to Admin and Manager."
        />
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px_140px]">
          <input
            className="input !min-h-[40px]"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search action, user, record, reason…"
          />
          <select className="input !min-h-[40px]" value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option>All</option>
            {entityTypes.map((type) => <option key={type}>{type}</option>)}
          </select>
          <select className="input !min-h-[40px]" value={result} onChange={(e) => setResult(e.target.value)}>
            <option>All</option>
            <option value="success">success</option>
            <option value="failure">failure</option>
          </select>
        </div>
      </Card>

      <Card className="!p-0 overflow-hidden">
        <div className="p-4 sm:p-5">
          <SectionHeader eyebrow="Log" title={`${filtered.length} event${filtered.length === 1 ? "" : "s"}`} sub="Most recent first (latest 500 loaded)." />
        </div>
        <div className="divide-y divide-ink/[0.07]">
          {filtered.map((event) => <AuditRow key={event.id} event={event} />)}
          {filtered.length === 0 && <div className="p-4"><EmptyState title="No matching events" /></div>}
        </div>
      </Card>
    </div>
  );
}

function AuditRow({ event }: { event: AuditEvent }) {
  return (
    <details className="px-4 py-3 text-[12.5px] sm:px-5">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
        <span className="tnum shrink-0 text-muted">{shortTime(event.createdAt)}</span>
        <span className="shrink-0 font-semibold">{event.action}</span>
        <Badge tone={event.result === "success" ? "green" : "red"}>{event.result}</Badge>
        {event.entityType && (
          <span className="shrink-0 rounded-full bg-sand px-2 py-0.5 text-[11.5px] text-muted">
            {event.entityType}{event.entityId ? ` #${event.entityId}` : ""}
          </span>
        )}
        <span className="min-w-0 truncate text-muted">
          {event.actorName || event.actorEmail || "System"}
          {event.actorRole ? ` · ${event.actorRole}` : ""}
        </span>
      </summary>
      <div className="mt-2 grid gap-1 text-muted">
        {event.reason && <div><b className="text-ink">Reason:</b> {event.reason}</div>}
        {event.ip && <div><b className="text-ink">IP:</b> {event.ip}</div>}
        {event.userAgent && <div className="truncate"><b className="text-ink">Device:</b> {event.userAgent}</div>}
        {event.oldValues !== undefined && (
          <div><b className="text-ink">Before:</b><pre className="mt-0.5 overflow-x-auto whitespace-pre-wrap rounded-lg bg-sand p-2">{detail(event.oldValues)}</pre></div>
        )}
        {event.newValues !== undefined && (
          <div><b className="text-ink">After:</b><pre className="mt-0.5 overflow-x-auto whitespace-pre-wrap rounded-lg bg-sand p-2">{detail(event.newValues)}</pre></div>
        )}
        {event.metadata !== undefined && (
          <div><b className="text-ink">Context:</b><pre className="mt-0.5 overflow-x-auto whitespace-pre-wrap rounded-lg bg-sand p-2">{detail(event.metadata)}</pre></div>
        )}
      </div>
    </details>
  );
}
