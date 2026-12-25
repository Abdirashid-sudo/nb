"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  AccountStatus,
  AccountType,
  Client,
  ClientEventAction,
  ContractDocumentKind,
  DbShape,
  RateTerms,
  Role,
} from "./types";
import { isClientRole } from "./types";
import { SITES, seedDb } from "./seed";
import { supabaseBrowser, isSupabaseConfigured } from "./supabase";
import { isDemoMode } from "./supabase-config";
import { reason } from "./dispatch";
import { buildPricingSnapshot, priceContract, waitingChargeFor } from "./pricing";
import { invoiceDueDate, invoiceEligibility, invoiceLineFromOrder, invoiceTotals } from "./invoices";
import type { ClientDetails, StaffDetails } from "./account-fields";

/** Server mode = Supabase configured and demo bypass off. All business reads
 *  and writes go through scoped API routes; the browser never holds data the
 *  role may not see. Otherwise the app runs on the local demo snapshot. */
const SERVER_MODE = isSupabaseConfigured && !isDemoMode;

const LS_KEY = "nb.review.v2";
const LS_TS_KEY = "nb.review.v2.updatedAt";
const PREFS_KEY = "nb.prefs.v1";

interface Prefs {
  saved: Record<string, string[]>;
  filter: string;
  notes: Record<string, [string, string]>;
}

const DEFAULT_PREFS: Prefs = { saved: {}, filter: "All", notes: {} };

export type ToastTone = "success" | "error" | "info";

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface InviteResult {
  ok: boolean;
  emailSent: boolean;
  emailError?: string | null;
}

export type AddStaffInput = StaffDetails & {
  email: string;
  role: Role;
  displayName?: string;
  driverIdx?: number | null;
};

export type UpdateStaffInput = StaffDetails & {
  userId: string;
  role: Role;
  displayName?: string;
  driverIdx?: number | null;
};

function loadPrefs(): Prefs {
  try {
    if (typeof window === "undefined") return DEFAULT_PREFS;
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      saved: p.saved || {},
      filter: p.filter || "All",
      notes: p.notes || {},
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {}
}

function mergeDb(parsed: Partial<DbShape> | null | undefined): DbShape {
  const seed = seedDb();
  if (!parsed) return seed;
  return {
    ...seed,
    ...parsed,
    drivers: Array.isArray(parsed.drivers) && parsed.drivers.length ? parsed.drivers : seed.drivers,
    orders: Array.isArray(parsed.orders) ? parsed.orders : seed.orders,
    clients: Array.isArray(parsed.clients) && parsed.clients.length ? parsed.clients : seed.clients,
    team: { ...seed.team, ...(parsed.team || {}) },
  };
}

/** Server snapshots are authoritative: missing shape falls back to empty
 *  values, never to the local seed — the seed is not real workspace data. */
function mergeServerDb(parsed: Partial<DbShape> | null | undefined): DbShape {
  const team = parsed && typeof parsed.team === "object" ? parsed.team as Partial<DbShape["team"]> : {};
  return {
    staff: Array.isArray(parsed?.staff) ? parsed!.staff : [],
    orgUsers: Array.isArray(parsed?.orgUsers) ? parsed!.orgUsers : [],
    drivers: Array.isArray(parsed?.drivers) ? parsed!.drivers : [],
    orders: Array.isArray(parsed?.orders) ? parsed!.orders : [],
    msgs: Array.isArray(parsed?.msgs) ? parsed!.msgs : [],
    notes: {},
    interval: typeof parsed?.interval === "number" ? parsed!.interval : 5,
    financial: parsed?.financial ?? true,
    clients: Array.isArray(parsed?.clients) ? parsed!.clients : [],
    contractVersions: Array.isArray(parsed?.contractVersions) ? parsed!.contractVersions : [],
    contractDocuments: Array.isArray(parsed?.contractDocuments) ? parsed!.contractDocuments : [],
    invoices: Array.isArray(parsed?.invoices) ? parsed!.invoices : [],
    auditEvents: Array.isArray(parsed?.auditEvents) ? parsed!.auditEvents : [],
    emailMessages: Array.isArray(parsed?.emailMessages) ? parsed!.emailMessages : [],
    clientLocations: Array.isArray(parsed?.clientLocations) ? parsed!.clientLocations : [],
    clientDepartments: Array.isArray(parsed?.clientDepartments) ? parsed!.clientDepartments : [],
    team: {
      posts: Array.isArray(team.posts) ? team.posts : [],
      plans: Array.isArray(team.plans) ? team.plans : [],
      groups: [],
      saved: {},
      muted: [],
      filter: "All",
    },
  };
}

function loadLocal(): DbShape {
  try {
    if (typeof window === "undefined") return seedDb();
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return seedDb();
    return mergeDb(JSON.parse(raw) as Partial<DbShape>);
  } catch {
    return seedDb();
  }
}

function readLocalTs(): number {
  try {
    return Number(localStorage.getItem(LS_TS_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeLocal(next: DbShape, ts: number) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(next));
    localStorage.setItem(LS_TS_KEY, String(ts));
  } catch {
    // Storage can be unavailable (private mode) — keep in-memory state.
  }
}

function pushRemote(next: DbShape, ts: number) {
  if (SERVER_MODE) return; // Server mode persists through API routes instead.
  const sb = supabaseBrowser();
  if (!sb || !isSupabaseConfigured) return;
  sb.from("app_state")
    .upsert({ id: "demo", data: next, updated_at: new Date(ts).toISOString() })
    .then(() => {}, () => {});
}

function saveState(next: DbShape) {
  const ts = Date.now();
  writeLocal(next, ts);
  pushRemote(next, ts);
}

export interface AddressSnapshotInput {
  address: string;
  label?: string;
  locationId?: string;
  custom?: boolean;
}

export interface NewRequestStopInput {
  dest: string;
  qty: number;
  address?: string;
  label?: string;
  locationId?: string;
  custom?: boolean;
}

export interface NewRequestInput {
  accountIdx: number;
  service: string;
  origin: string;
  stops: NewRequestStopInput[];
  pickup?: AddressSnapshotInput;
  contents: string;
  contact: string;
  phone: string;
  instructions: string;
  weight: number;
  due: number;
  cool: boolean;
  status?: "Draft" | "Unassigned";
}

export interface QuickOrderInput {
  from: string;
  to: string;
  cargo: string;
  qty: number;
  weight: number;
  due: number;
  mins: number;
  cool: boolean;
}

export interface OrderEditInput {
  id: number;
  from: string;
  to: string;
  cargo: string;
  description: string;
  contact: string;
  phone: string;
  instructions: string;
  qty: number;
  weight: number;
  cool: boolean;
  due: number;
  urgent: boolean;
}

export interface ClientLocationInput {
  id?: string;
  name: string;
  label?: string;
  address?: string;
  street?: string;
  suite?: string;
  city?: string;
  state?: string;
  zip?: string;
  phone?: string;
  contact?: string;
  notes?: string;
  active?: boolean;
}

export interface ClientDepartmentInput {
  id?: string;
  name: string;
  contactName?: string;
  contactEmail?: string;
  phone?: string;
  notes?: string;
  active?: boolean;
}

export interface WaitingInput {
  orderId: number;
  arrival?: string;
  waitStart?: string;
  waitEnd?: string;
  waitMinutes?: number;
  reason: string;
  explanation?: string;
}

export interface ContractDocumentInput {
  file: File;
  kind: ContractDocumentKind;
  service?: string;
  effectiveDate?: string;
  notes?: string;
}

export interface ReadinessPatch {
  lift: number;
  cap: number;
  cool: boolean;
  uniform: boolean;
  clear: boolean;
}

interface Store {
  db: DbShape;
  /** Server mode only: true once the role-scoped snapshot has loaded.
   *  Until then the UI must not render — the seed is not real data. */
  ready: boolean;
  /** Fixed role from Supabase profiles (or demo session) — never user-selectable. */
  role: Role;
  /** Staff vs client-organization account type from the profile. */
  accountType: AccountType;
  /** Account lifecycle state enforced by the server. */
  accountStatus: AccountStatus;
  /** Organization id for client accounts (null for staff). */
  organizationId: string | null;
  /** Fixed driver slot from profile (role Driver). */
  driverIdx: number;
  /** Fixed client slot from profile (client roles). */
  clientIndex: number;
  userEmail: string;
  displayName: string;
  tab: string;
  setTab: (t: string) => void;
  filter: string;
  setFilter: (f: string) => void;
  activeOrder: number | null;
  setActiveOrder: (id: number | null) => void;
  serverMode: boolean;
  usingSupabase: boolean;
  notice: string | null;
  dismissNotice: () => void;
  /** In-flight requests across the workspace, for global progress feedback. */
  busy: number;
  toasts: Toast[];
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
  refresh: () => Promise<boolean>;
  assignDriver: (orderId: number, slot: number) => Promise<boolean>;
  sendInstruction: (orderId: number, text: string) => Promise<boolean>;
  ackInstruction: (key: number) => Promise<boolean>;
  resolveCase: (orderId: number) => Promise<boolean>;
  reviewProof: (orderId: number, approve: boolean) => Promise<boolean>;
  confirmPickup: (orderId: number, note: string) => Promise<boolean>;
  captureProof: (orderId: number, loc: string) => Promise<boolean>;
  requestAssistance: (orderId: number) => Promise<boolean>;
  deleteOrder: (orderId: number) => Promise<boolean>;
  updateOrder: (input: OrderEditInput) => Promise<boolean>;
  submitRequest: (input: NewRequestInput) => Promise<boolean>;
  quickOrder: (input: QuickOrderInput) => Promise<boolean>;
  setDriverOnline: (i: number, online: boolean) => Promise<boolean>;
  saveReadiness: (i: number, patch: ReadinessPatch) => Promise<boolean>;
  setClientActive: (i: number, active: boolean) => Promise<boolean>;
  saveTerms: (clientIdx: number, service: string, terms: RateTerms) => Promise<boolean>;
  addClient: (input: ClientDetails) => Promise<boolean>;
  reviewOrganization: (index: number, approve: boolean, reason?: string) => Promise<boolean>;
  setClientStatus: (index: number, status: AccountStatus, reason?: string) => Promise<boolean>;
  updateClientDetails: (index: number, details: ClientDetails) => Promise<boolean>;
  saveClientLocation: (index: number, input: ClientLocationInput) => Promise<boolean>;
  saveClientDepartment: (index: number, input: ClientDepartmentInput) => Promise<boolean>;
  uploadContractDocument: (index: number, input: ContractDocumentInput) => Promise<boolean>;
  recordWaiting: (input: WaitingInput) => Promise<boolean>;
  generateInvoice: (clientIdx: number, periodStart: string, periodEnd: string) => Promise<boolean>;
  finalizeInvoice: (invoiceId: string) => Promise<boolean>;
  adjustInvoice: (invoiceId: string, amount: number, reason: string, orderId?: number) => Promise<boolean>;
  submitOrder: (orderId: number) => Promise<boolean>;
  contractDocumentUrl: (documentId: string) => Promise<string | null>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  retryEmailMessage: (messageId: string) => Promise<boolean>;
  setProfileStatus: (userId: string, status: AccountStatus) => Promise<boolean>;
  addStaffMember: (input: AddStaffInput) => Promise<InviteResult>;
  updateStaffMember: (input: UpdateStaffInput) => Promise<boolean>;
  inviteClientUser: (input: { email: string; organizationId: string; role: Role; displayName?: string }) => Promise<InviteResult>;
  manageOrgUser: (userId: string, role: Role, status: AccountStatus) => Promise<boolean>;
  updateClientUser: (userId: string, role: Role, status: AccountStatus, displayName?: string) => Promise<boolean>;
  setFinancial: (v: boolean) => Promise<boolean>;
  setReminderInterval: (v: number) => Promise<boolean>;
  sendTeamMessage: (kind: string, target: string, body: string, freq: string) => Promise<boolean>;
  markTeamRead: (key: string) => Promise<boolean>;
  setTeamFilter: (f: string) => void;
  toggleSavedBenefit: (id: string) => void;
  saveReviewNote: (i: number, status: string, text: string) => void;
  resetDemo: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const clientStatus = (client: Pick<Client, "status" | "active">): AccountStatus =>
  client.status ?? (client.active ? "active" : "pending");

function statusAction(previous: AccountStatus, next: AccountStatus): ClientEventAction {
  if (next === "suspended") return "suspended";
  if (next === "deactivated") return previous === "pending" ? "rejected" : "deactivated";
  if (previous === "pending") return "approved";
  if (previous === "suspended") return "reactivated";
  if (previous === "deactivated") return "reapproved";
  return "activated";
}

function recordClientEvent(
  client: Client,
  action: ClientEventAction,
  reason: string,
  actor: string
) {
  const at = new Date().toISOString();
  client.statusReason = reason || undefined;
  client.statusBy = actor;
  client.statusAt = at;
  client.events = [...(client.events ?? []), { action, reason: reason || undefined, actor, at }];
}

function pushDemoNotification(db: DbShape, purpose: string, recipient: string | undefined, subject: string) {
  db.emailMessages = db.emailMessages ?? [];
  db.emailMessages.unshift({
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    purpose,
    recipient: recipient || "operations@nbcourier.test",
    subject,
    status: "skipped",
    channel: "email",
    error: "Demo mode — email delivery is simulated.",
    attempts: 1,
  });
}

export function StoreProvider({
  children,
  initialRole,
  initialDriverIdx = 0,
  initialClientIdx = 0,
  userEmail = "",
  displayName = "",
  accountType = "staff",
  accountStatus = "active",
  organizationId = null,
}: {
  children: React.ReactNode;
  initialRole: Role;
  initialDriverIdx?: number;
  initialClientIdx?: number;
  userEmail?: string;
  displayName?: string;
  accountType?: AccountType;
  accountStatus?: AccountStatus;
  organizationId?: string | null;
}) {
  const [db, setDb] = useState<DbShape>(() => seedDb());
  const dbRef = useRef<DbShape>(db);
  const prefsRef = useRef<Prefs>(loadPrefs());
  const [role] = useState<Role>(initialRole);
  const [driverIdx] = useState(initialDriverIdx);
  const [clientIndex, setClientIndex] = useState(initialClientIdx);
  const [tab, setTab] = useState(
    initialRole === "Driver" ? "My route" : isClientRole(initialRole) ? "Client portal" : "Dispatch board"
  );
  const [filter, setFilter] = useState("All");
  const [activeOrder, setActiveOrder] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ready, setReady] = useState(!SERVER_MODE);
  const [busy, setBusy] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = ++toastSeq.current;
      setToasts((current) => [...current, { id, message, tone }]);
      if (typeof window !== "undefined") {
        window.setTimeout(() => dismissToast(id), 5200);
      }
    },
    [dismissToast]
  );

  const overlayPrefs = useCallback((next: DbShape): DbShape => {
    const p = prefsRef.current;
    return {
      ...next,
      notes: p.notes,
      team: { ...next.team, saved: p.saved, filter: p.filter, groups: [], muted: [] },
    };
  }, []);

  const applyLocal = useCallback((next: DbShape) => {
    dbRef.current = next;
    setDb(next);
    saveState(next);
  }, []);

  const applyServer = useCallback(
    (next: DbShape): void => {
      const merged = overlayPrefs(mergeServerDb(next));
      if (accountType === "client") {
        const byOrg = organizationId
          ? merged.clients.findIndex((client) => client.id === organizationId)
          : -1;
        const bySlot = merged.clients.findIndex((client) => client.slot === initialClientIdx);
        const resolved = byOrg >= 0 ? byOrg : bySlot >= 0 ? bySlot : 0;
        setClientIndex(resolved);
      }
      dbRef.current = merged;
      setDb(merged);
    },
    [accountType, initialClientIdx, organizationId, overlayPrefs]
  );

  const refresh = useCallback(async (): Promise<boolean> => {
    if (!SERVER_MODE) {
      const local = loadLocal();
      dbRef.current = local;
      setDb(local);
      return true;
    }
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      const j = (await r.json().catch(() => ({}))) as { db?: DbShape; error?: string };
      if (!r.ok || !j.db) {
        setNotice(typeof j.error === "string" ? j.error : "Could not load workspace data.");
        return false;
      }
      applyServer(j.db);
      setReady(true);
      return true;
    } catch {
      setNotice("Could not load workspace data. Check your connection and try again.");
      return false;
    }
  }, [applyServer]);

  // Initial load: local snapshot, or the role-scoped server snapshot.
  // Server mode starts NOT ready so the seed snapshot is never rendered.
  useEffect(() => {
    let cancelled = false;
    if (!SERVER_MODE) {
      const local = loadLocal();
      dbRef.current = local;
      setDb(local);

      const onStorage = (event: StorageEvent) => {
        if (event.key !== LS_KEY) return;
        const local = loadLocal();
        dbRef.current = local;
        setDb(local);
      };
      if (typeof window !== "undefined") window.addEventListener("storage", onStorage);

      const sb = supabaseBrowser();
      if (!sb || !isSupabaseConfigured) {
        return () => {
          cancelled = true;
          if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
        };
      }

      sb.from("app_state")
        .select("data, updated_at")
        .eq("id", "demo")
        .maybeSingle()
        .then(({ data, error }) => {
          if (cancelled || error || !data?.data) return;
          const remoteTs = Date.parse(String(data.updated_at)) || 0;
          if (remoteTs <= readLocalTs()) return;
          const merged = mergeDb(data.data as Partial<DbShape>);
          dbRef.current = merged;
          setDb(merged);
          writeLocal(merged, remoteTs);
        });
      return () => {
        cancelled = true;
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    }

    // On failure ready stays false: the page shows a retry panel instead of
    // rendering the seed snapshot as if it were real workspace data.
    void refresh();
  }, [refresh]);

  const call = useCallback(
    async (path: string, body: unknown): Promise<boolean> => {
      setBusy((count) => count + 1);
      try {
        const r = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok || j.error) {
          const message = typeof j.error === "string" ? j.error : "Request failed.";
          setNotice(message);
          pushToast(message, "error");
          return false;
        }
        await refresh();
        return true;
      } catch {
        const message = "Network error. Check your connection and try again.";
        setNotice(message);
        pushToast(message, "error");
        return false;
      } finally {
        setBusy((count) => Math.max(0, count - 1));
      }
    },
    [pushToast, refresh]
  );

  const mutateLocal = useCallback(
    (fn: (db: DbShape) => void) => {
      const next = clone(dbRef.current);
      fn(next);
      applyLocal(next);
    },
    [applyLocal]
  );

  // Reminder loop for unacknowledged driver instructions
  useEffect(() => {
    if (role !== "Driver") return;
    const t = setInterval(() => {
      const pending = dbRef.current.msgs.find(
        (m) =>
          m.driver === driverIdx &&
          !m.ack &&
          Date.now() - m.last >= dbRef.current.interval * 60000
      );
      if (!pending) return;
      const next = clone(dbRef.current);
      const target = next.msgs.find((m) => m.key === pending.key);
      if (!target) return;
      target.last = Date.now();
      dbRef.current = next;
      setDb(next);
      if (!SERVER_MODE) writeLocal(next, Date.now());
    }, 10000);
    return () => clearInterval(t);
  }, [role, driverIdx]);

  // ---------- actions ----------

  const assignDriver = useCallback(
    async (orderId: number, slot: number): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/assignments", { orderId, driverSlot: slot });
      const r = reason(dbRef.current, orderId, slot);
      if (r) {
        setNotice(`Cannot assign: ${r}.`);
        return false;
      }
      const name = dbRef.current.drivers[slot]?.name ?? "Driver";
      mutateLocal((db) => {
        const o = db.orders.find((x) => x.id === orderId);
        if (!o) return;
        o.driver = slot;
        o.status = "Assigned";
        o.history.push(`Assigned to ${name} · ${new Date().toLocaleTimeString()}`);
        const client = o.account != null ? db.clients[o.account] : undefined;
        pushDemoNotification(db, "order_assigned", client?.contactEmail || client?.registrationEmail, `Order NB-${orderId} assigned to ${name}`);
      });
      return true;
    },
    [call, mutateLocal]
  );

  const sendInstruction = useCallback(
    async (orderId: number, text: string): Promise<boolean> => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      if (SERVER_MODE) return call("/api/instructions", { orderId, text: trimmed });
      mutateLocal((db) => {
        const o = db.orders.find((x) => x.id === orderId);
        if (!o || o.driver === null) return;
        db.msgs.push({ key: Date.now(), driver: o.driver, id: o.id, text: trimmed, ack: false, last: Date.now() });
        o.history.push(`Instruction sent: ${trimmed}`);
      });
      return true;
    },
    [call, mutateLocal]
  );

  const ackInstruction = useCallback(
    async (key: number): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/instructions/ack", { key });
      mutateLocal((db) => {
        const msg = db.msgs.find((x) => x.key === key);
        if (!msg) return;
        msg.ack = true;
        db.orders.find((o) => o.id === msg.id)?.history.push(`Driver acknowledged: ${msg.text}`);
      });
      return true;
    },
    [call, mutateLocal]
  );

  const transition = useCallback(
    async (orderId: number, action: string, note = "", loc = ""): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/transitions", { orderId, action, note, loc });
      const stamp = new Date().toLocaleTimeString();
      mutateLocal((db) => {
        const o = db.orders.find((x) => x.id === orderId);
        if (!o) return;
        switch (action) {
          case "resolve":
            o.issue = "";
            o.history.push(`Case resolved · ${stamp}`);
            break;
          case "approve": {
            o.status = "Delivered";
            o.failed = false;
            o.deliveredAt = new Date().toISOString();
            o.history.push(`Evidence approved · ${stamp}`);
            const client = o.account != null ? db.clients[o.account] : undefined;
            pushDemoNotification(db, "order_delivered", client?.contactEmail || client?.registrationEmail, `Order NB-${o.id} delivered`);
            break;
          }
          case "reject":
            o.status = "In transit";
            o.failed = false;
            o.history.push(`Evidence rejected · ${stamp}`);
            break;
          case "pickup": {
            o.status = "In transit";
            o.history.push(`Pickup confirmed · ${note} · ${stamp}`);
            const client = o.account != null ? db.clients[o.account] : undefined;
            pushDemoNotification(db, "order_picked_up", client?.contactEmail || client?.registrationEmail, `Order NB-${o.id} picked up`);
            break;
          }
          case "deliver": {
            o.status = "Delivered";
            o.failed = false;
            o.deliveredAt = new Date().toISOString();
            o.history.push(`Simulated at-stop confirmation captured and verified · ${stamp}`);
            const client = o.account != null ? db.clients[o.account] : undefined;
            pushDemoNotification(db, "order_delivered", client?.contactEmail || client?.registrationEmail, `Order NB-${o.id} delivered`);
            break;
          }
          case "offline_proof":
            o.status = "Pending review";
            o.failed = false;
            o.history.push(`Offline confirmation queued · simulated sync required · ${stamp}`);
            break;
          case "wrong_address":
            o.failed = false;
            o.issue = loc;
            o.history.push(`Location mismatch · ordinary confirmation blocked · ${stamp}`);
            break;
          case "camera_failed":
            o.failed = true;
            o.issue = loc;
            o.history.push(`Camera failed · fallback offered · ${stamp}`);
            break;
          case "assist":
            o.issue = "Driver requests dispatch assistance";
            o.history.push(`Assistance requested · ${stamp}`);
            break;
        }
      });
      return true;
    },
    [call, mutateLocal]
  );

  const resolveCase = useCallback((orderId: number) => transition(orderId, "resolve"), [transition]);
  const reviewProof = useCallback(
    (orderId: number, approve: boolean) => transition(orderId, approve ? "approve" : "reject"),
    [transition]
  );
  const confirmPickup = useCallback(
    (orderId: number, note: string) => {
      if (!note.trim()) {
        setNotice("Record a pickup note.");
        return Promise.resolve(false);
      }
      return transition(orderId, "pickup", note.trim());
    },
    [transition]
  );
  const captureProof = useCallback(
    (orderId: number, loc: string) => {
      if (loc === "At approved stop") return transition(orderId, "deliver", "", loc);
      if (loc === "Offline at approved stop") return transition(orderId, "offline_proof", "", loc);
      if (loc === "Wrong address") return transition(orderId, "wrong_address", "", loc);
      return transition(orderId, "camera_failed", "", loc);
    },
    [transition]
  );
  const requestAssistance = useCallback((orderId: number) => transition(orderId, "assist"), [transition]);

  const deleteOrder = useCallback(
    async (orderId: number): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/orders/delete", { id: orderId });
        if (ok) pushToast(`Order NB-${orderId} deleted.`, "success");
        return ok;
      }
      mutateLocal((db) => {
        db.orders = db.orders.filter((order) => order.id !== orderId);
        db.msgs = db.msgs.filter((message) => message.id !== orderId);
      });
      pushToast(`Order NB-${orderId} deleted.`, "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const updateOrder = useCallback(
    async (input: OrderEditInput): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/orders/update", input);
        if (ok) pushToast(`Order NB-${input.id} updated.`, "success");
        return ok;
      }
      const actor = displayName || userEmail || "Admin";
      mutateLocal((db) => {
        const order = db.orders.find((item) => item.id === input.id);
        if (!order) return;
        const before = { from: order.from, to: order.to, qty: order.qty };
        order.from = input.from;
        order.to = input.to;
        order.cargo = input.cargo;
        order.description = input.description || undefined;
        order.contact = input.contact || undefined;
        order.phone = input.phone || undefined;
        order.instructions = input.instructions;
        order.qty = input.qty;
        order.weight = input.weight;
        order.cool = input.cool;
        order.due = input.due;
        order.urgent = input.urgent;

        const pricingRelevant =
          before.to !== input.to || before.qty !== input.qty || before.from !== input.from;
        if (!pricingRelevant) {
          order.history = [...order.history, "Order details updated"];
          return;
        }

        const groupKey = order.request ?? order.id;
        const group = db.orders
          .filter((item) => (item.request ?? item.id) === groupKey)
          .sort((a, b) => a.id - b.id);
        const origin = group[0]?.from;
        const stops = group.map((item) => ({ dest: item.to, qty: item.qty }));
        if (!origin || !SITES.includes(origin) || stops.some((stop) => !SITES.includes(stop.dest))) {
          order.history = [
            ...order.history,
            "Order details updated · Pricing revision skipped (destination outside distance matrix)",
          ];
          return;
        }

        const client = order.account != null ? db.clients[order.account] : undefined;
        const clientKey = client ? client.id ?? String(client.slot ?? order.account) : undefined;
        const activeVersion = (db.contractVersions ?? [])
          .filter((v) => v.clientId === clientKey && v.service === input.cargo && v.status === "Active")
          .sort((a, b) => b.version - a.version)[0];
        const terms = activeVersion?.terms ?? client?.rates[input.cargo];
        if (!terms) {
          order.history = [
            ...order.history,
            "Order details updated · Pricing revision skipped (no contract rules for this service)",
          ];
          return;
        }

        const result = priceContract({ origin, stops }, terms);
        const snapshot = buildPricingSnapshot(result, { origin, stops }, {
          contractVersionId: activeVersion?.id,
          contractNumber: activeVersion?.contractNumber,
          version: activeVersion?.version,
          pricingEffectiveDate: activeVersion?.effectiveDate,
        });
        const at = new Date().toISOString();
        group.forEach((item, index) => {
          const line = result.lines[index];
          if (!line) return;
          const previousRevision = item.pricingRevision ?? 1;
          if (item.pricingSnapshot) {
            item.pricingHistory = [
              ...(item.pricingHistory ?? []),
              {
                revision: previousRevision,
                snapshot: item.pricingSnapshot,
                reason: "Order details changed",
                actor,
                at,
              },
            ];
          }
          item.pricingRevision = previousRevision + 1;
          item.value = line.value;
          item.breakdown = line.breakdown;
          item.mi = line.distance;
          item.mins = Math.max(5, line.distance * 2);
          item.pricingSnapshot = snapshot;
          item.contractVersionId = activeVersion?.id;
          item.pricingVersion = activeVersion?.version;
          item.history = [
            ...item.history,
            `Pricing revision ${previousRevision + 1} · re-calculated after order change`,
          ];
        });
      });
      pushToast(`Order NB-${input.id} updated.`, "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const recordWaiting = useCallback(
    async (input: WaitingInput): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/orders/waiting", input);
        if (ok) pushToast(`Waiting recorded for NB-${input.orderId}.`, "success");
        return ok;
      }
      const order = dbRef.current.orders.find((item) => item.id === input.orderId);
      if (!order) return false;
      let minutes = input.waitMinutes;
      if (minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
        minutes =
          input.waitStart && input.waitEnd
            ? Math.max(0, Math.round((Date.parse(input.waitEnd) - Date.parse(input.waitStart)) / 60000))
            : 0;
      }
      minutes = Math.max(0, Math.round(minutes));
      const isCorrection = order.waitMinutes !== undefined && order.waitMinutes !== null;
      if (isCorrection && !input.explanation?.trim()) {
        pushToast("Explain the correction before saving.", "error");
        return false;
      }

      const client = order.account != null ? dbRef.current.clients[order.account] : undefined;
      const clientKey = client ? client.id ?? String(client.slot ?? order.account) : undefined;
      const activeVersion = (dbRef.current.contractVersions ?? [])
        .filter((v) => v.clientId === clientKey && v.service === order.cargo && v.status === "Active")
        .sort((a, b) => b.version - a.version)[0];
      const terms = activeVersion?.terms ?? client?.rates[order.cargo];
      const charge = terms ? waitingChargeFor(terms, { waitMinutes: minutes }).charge : 0;

      const actor = displayName || userEmail || "Staff";
      const at = new Date().toISOString();
      mutateLocal((db) => {
        const target = db.orders.find((item) => item.id === input.orderId);
        if (!target) return;
        if (isCorrection) {
          target.waitingHistory = [
            ...(target.waitingHistory ?? []),
            {
              at,
              actor,
              explanation: input.explanation?.trim(),
              waitStart: target.waitStart,
              waitEnd: target.waitEnd,
              waitMinutes: target.waitMinutes,
              waitReason: target.waitReason,
              waitingCharge: target.waitingCharge,
            },
          ];
        }
        const previousCharge = target.waitingCharge ?? 0;
        target.waitArrival = input.arrival || undefined;
        target.waitStart = input.waitStart || undefined;
        target.waitEnd = input.waitEnd || undefined;
        target.waitMinutes = minutes;
        target.waitReason = input.reason.trim() || undefined;
        target.waitingCharge = charge;
        target.waitRecordedBy = actor;
        target.waitRecordedAt = at;
        target.value = Math.max(0, Math.round((target.value - previousCharge + charge) * 100) / 100);
        target.history = [...target.history, `Waiting recorded · ${minutes} min · $${charge.toFixed(2)}`];
      });
      pushToast(`Waiting recorded for NB-${input.orderId}.`, "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const generateInvoice = useCallback(
    async (clientIdx: number, periodStart: string, periodEnd: string): Promise<boolean> => {
      const client = dbRef.current.clients[clientIdx];
      if (!client) return false;
      const slot = client.slot ?? clientIdx;
      if (SERVER_MODE) {
        const ok = await call("/api/invoices", { action: "generate", clientSlot: slot, periodStart, periodEnd });
        if (ok) pushToast("Invoice generated.", "success");
        return ok;
      }
      const clientId = client.id ?? String(slot);
      const existingInvoices = dbRef.current.invoices ?? [];
      const exists = existingInvoices.find(
        (invoice) =>
          invoice.clientId === clientId &&
          invoice.periodStart === periodStart &&
          invoice.periodEnd === periodEnd &&
          invoice.status !== "Void"
      );
      if (exists) {
        pushToast("An invoice already exists for that period.", "info");
        return true;
      }
      const { eligible: orders, excluded } = invoiceEligibility(
        dbRef.current.orders,
        clientIdx,
        periodStart,
        periodEnd,
        existingInvoices
      );
      if (!orders.length) {
        const why = excluded[0]?.reason ? ` ${excluded[0].reason}.` : "";
        pushToast(`No delivered orders are ready to invoice.${why}`, "error");
        return false;
      }
      const actor = displayName || userEmail || "Staff";
      const now = new Date().toISOString();
      mutateLocal((db) => {
        db.invoices = db.invoices ?? [];
        const lines = orders.map(invoiceLineFromOrder);
        const subtotal = invoiceTotals(lines);
        db.invoices.push({
          id: `inv-${Date.now()}`,
          clientId,
          periodStart,
          periodEnd,
          status: "Draft",
          currency: "USD",
          subtotal,
          adjustments: 0,
          total: subtotal,
          orderCount: lines.length,
          dueDate: invoiceDueDate(periodEnd),
          createdBy: actor,
          createdAt: now,
          lines,
          adjustmentEntries: [],
        });
      });
      pushToast("Invoice generated.", "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const finalizeInvoice = useCallback(
    async (invoiceId: string): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/invoices", { action: "finalize", invoiceId });
        if (ok) pushToast("Invoice finalized and published to the client portal.", "success");
        return ok;
      }
      const invoice = (dbRef.current.invoices ?? []).find((item) => item.id === invoiceId);
      if (!invoice || invoice.status !== "Draft") {
        pushToast("Only draft invoices can be finalized.", "error");
        return false;
      }
      const orderIds = new Set((invoice.lines ?? []).map((line) => line.orderId));
      const conflict = dbRef.current.orders.some(
        (order) => orderIds.has(order.id) && order.invoiceId && order.invoiceId !== invoiceId
      );
      if (conflict) {
        pushToast("One or more orders are already billed on another invoice.", "error");
        return false;
      }
      const actor = displayName || userEmail || "Staff";
      const now = new Date().toISOString();
      mutateLocal((db) => {
        const target = (db.invoices ?? []).find((item) => item.id === invoiceId);
        if (!target) return;
        target.status = "Finalized";
        target.finalizedBy = actor;
        target.finalizedAt = now;
        target.publishedAt = now;
        for (const order of db.orders) {
          if (orderIds.has(order.id)) {
            order.invoiceId = invoiceId;
            order.deliveredAt = order.deliveredAt ?? now;
          }
        }
      });
      pushToast("Invoice finalized and published to the client portal.", "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const adjustInvoice = useCallback(
    async (invoiceId: string, amount: number, reason: string, orderId?: number): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/invoices", { action: "adjust", invoiceId, amount, reason, orderId });
        if (ok) pushToast("Adjustment recorded.", "success");
        return ok;
      }
      const invoice = (dbRef.current.invoices ?? []).find((item) => item.id === invoiceId);
      if (!invoice || invoice.status !== "Finalized") {
        pushToast("Adjustments apply to finalized invoices only.", "error");
        return false;
      }
      const actor = displayName || userEmail || "Staff";
      const now = new Date().toISOString();
      mutateLocal((db) => {
        const target = (db.invoices ?? []).find((item) => item.id === invoiceId);
        if (!target) return;
        target.adjustmentEntries = [
          ...(target.adjustmentEntries ?? []),
          { id: `adj-${Date.now()}`, orderId, amount, reason, createdBy: actor, createdAt: now },
        ];
        target.adjustments = Math.round((target.adjustments + amount) * 100) / 100;
        target.total = Math.round((target.subtotal + target.adjustments) * 100) / 100;
      });
      pushToast("Adjustment recorded.", "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const submitOrder = useCallback(
    async (orderId: number): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/orders/submit", { id: orderId });
        if (ok) pushToast(`Order NB-${orderId} submitted.`, "success");
        return ok;
      }
      mutateLocal((db) => {
        const order = db.orders.find((item) => item.id === orderId);
        if (!order || order.status !== "Draft") return;
        order.status = "Unassigned";
        order.history = [...order.history, "Order submitted"];
        const client = order.account != null ? db.clients[order.account] : undefined;
        pushDemoNotification(db, "order_submitted", client?.contactEmail || client?.registrationEmail, `Order NB-${orderId} submitted`);
      });
      pushToast(`Order NB-${orderId} submitted.`, "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const submitRequest = useCallback(
    async (input: NewRequestInput): Promise<boolean> => {
      if (SERVER_MODE) {
        const client = dbRef.current.clients[input.accountIdx];
        const accountSlot = client?.slot ?? input.accountIdx;
        return call("/api/requests", {
          ...input,
          accountSlot,
          stops: input.stops,
          pickup: input.pickup,
          status: input.status ?? "Unassigned",
        });
      }
      const db = dbRef.current;
      const c = db.clients[input.accountIdx];
      const terms = c?.rates[input.service];
      if (!c || !terms) {
        setNotice("Choose a customized service to price this request.");
        return false;
      }
      const result = priceContract({ origin: input.origin, stops: input.stops }, terms);
      const rows = result.lines;
      if (!rows.length || rows.some((x) => x.distance === 0)) {
        setNotice("Consecutive stops must be different facilities.");
        return false;
      }
      const clientId = c.id ?? String(c.slot ?? input.accountIdx);
      const activeVersion = (db.contractVersions ?? [])
        .filter((v) => v.clientId === clientId && v.service === input.service && v.status === "Active")
        .sort((a, b) => b.version - a.version)[0];
      const snapshot = buildPricingSnapshot(result, { origin: input.origin, stops: input.stops }, {
        contractVersionId: activeVersion?.id,
        contractNumber: activeVersion?.contractNumber,
        version: activeVersion?.version,
        pricingEffectiveDate: activeVersion?.effectiveDate,
      });
      const status = input.status === "Draft" ? "Draft" : "Unassigned";
      mutateLocal((db) => {
        const id = Math.max(...db.orders.map((o) => o.id), 0) + 1;
        const createdAt = new Date().toISOString();
        rows.forEach((x, i) => {
          const stop = input.stops[i];
          db.orders.push({
            id: id + i,
            request: id,
            account: input.accountIdx,
            from: input.origin,
            to: x.dest,
            cargo: input.service,
            description: input.contents,
            contact: input.contact,
            phone: input.phone,
            instructions: input.instructions,
            qty: x.qty,
            weight: input.weight,
            cool: input.cool,
            due: input.due,
            mins: Math.max(5, x.distance * 2),
            mi: x.distance,
            value: x.value,
            breakdown: x.breakdown,
            driver: null,
            status,
            urgent: false,
            issue: "",
            history: [status === "Draft"
              ? `Draft saved · Stop ${i + 1} of ${rows.length}`
              : `Request ${id} · Stop ${i + 1} of ${rows.length} · Customized price recorded`],
            createdAt,
            fromAddress: input.pickup?.address || undefined,
            fromAddressLabel: input.pickup?.label || undefined,
            fromLocationId: input.pickup?.locationId || undefined,
            fromCustomAddress: !!input.pickup?.custom,
            toAddress: stop?.address || undefined,
            toAddressLabel: stop?.label || undefined,
            toLocationId: stop?.locationId || undefined,
            toCustomAddress: !!stop?.custom,
            contractVersionId: activeVersion?.id,
            pricingVersion: activeVersion?.version,
            pricingSnapshot: snapshot,
          });
        });
        if (status !== "Draft") {
          pushDemoNotification(db, "order_submitted", c.contactEmail || c.registrationEmail || c.billingContactEmail, `Order NB-${id} submitted`);
        }
      });
      return true;
    },
    [call, mutateLocal]
  );

  const quickOrder = useCallback(
    async (input: QuickOrderInput): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/quick-orders", input);
      mutateLocal((db) => {
        const id = Math.max(...db.orders.map((o) => o.id), 0) + 1;
        db.orders.push({
          id,
          from: input.from,
          to: input.to,
          cargo: input.cargo,
          qty: input.qty,
          weight: input.weight,
          cool: input.cool,
          mins: input.mins,
          due: input.due,
          driver: null,
          status: "Unassigned",
          instructions: "",
          value: 0,
          mi: 0,
          urgent: false,
          issue: "",
          history: ["Order received · Portal"],
          createdAt: new Date().toISOString(),
        });
        pushDemoNotification(db, "order_submitted", userEmail, `Order NB-${id} submitted`);
      });
      return true;
    },
    [call, mutateLocal]
  );

  const setDriverOnline = useCallback(
    async (i: number, online: boolean): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/fleet/online", { slot: i, online });
      mutateLocal((db) => {
        if (db.drivers[i]) db.drivers[i].online = online;
      });
      return true;
    },
    [call, mutateLocal]
  );

  const saveReadiness = useCallback(
    async (i: number, patch: ReadinessPatch): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/fleet/readiness", { slot: i, ...patch });
      mutateLocal((db) => {
        if (db.drivers[i]) db.drivers[i] = { ...db.drivers[i], ...patch };
      });
      return true;
    },
    [call, mutateLocal]
  );

  const setClientActive = useCallback(
    async (i: number, active: boolean): Promise<boolean> => {
      const slot = dbRef.current.clients[i]?.slot ?? i;
      if (SERVER_MODE) {
        const ok = await call("/api/contracts/active", { slot, active });
        if (ok) pushToast(active ? "Arrangement activated." : "Arrangement paused.", "success");
        return ok;
      }
      mutateLocal((db) => {
        if (db.clients[i]) db.clients[i].active = active;
      });
      pushToast(active ? "Arrangement activated." : "Arrangement paused.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const saveTerms = useCallback(
    async (clientIdx: number, service: string, terms: RateTerms): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/contracts/terms", {
          slot: dbRef.current.clients[clientIdx]?.slot ?? clientIdx,
          service,
          terms,
        });
        if (ok) pushToast("Customized service terms saved.", "success");
        return ok;
      }
      const name = service.trim();
      if (!name) {
        setNotice("Choose a service name.");
        pushToast("Choose a service name.", "error");
        return false;
      }
      const actor = displayName || userEmail || "Staff";
      mutateLocal((db) => {
        const client = db.clients[clientIdx];
        if (!client) return;
        client.rates[name] = { ...terms };
        db.contractVersions = db.contractVersions ?? [];
        const clientId = client.id ?? String(client.slot ?? clientIdx);
        const prior = db.contractVersions.filter(
          (v) => v.clientId === clientId && v.service === name
        );
        const version = prior.reduce((max, v) => Math.max(max, v.version), 0) + 1;
        for (const v of prior) {
          if (v.status === "Active") v.status = "Superseded";
        }
        const now = new Date().toISOString();
        db.contractVersions.push({
          id: `cv-${Date.now()}-${version}`,
          clientId,
          service: name,
          contractNumber: terms.contractNumber,
          version,
          status: "Active",
          currency: terms.currency ?? "USD",
          effectiveDate: terms.effectiveDate,
          expirationDate: terms.expirationDate,
          createdBy: actor,
          approvedBy: actor,
          approvedAt: now,
          createdAt: now,
          terms: { ...terms },
        });
      });
      pushToast("Customized service terms saved.", "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const addClient = useCallback(
    async (input: ClientDetails): Promise<boolean> => {
      const org = input.name.trim();
      if (!org) {
        setNotice("Enter an organization name.");
        pushToast("Enter an organization name.", "error");
        return false;
      }
      if (SERVER_MODE) {
        const ok = await call("/api/contracts/add-client", { ...input, name: org, contact: input.contactName });
        if (ok) pushToast("Organization created and pending review.", "success");
        return ok;
      }
      let ok = true;
      mutateLocal((db) => {
        if (!org || db.clients.some((c) => c.name.toLowerCase() === org.toLowerCase())) {
          ok = false;
          return;
        }
        const slot = db.clients.reduce((max, client) => Math.max(max, client.slot ?? 0), -1) + 1;
        db.clients.push({
          id: `demo-client-${Date.now()}-${slot}`,
          slot,
          accountNumber: `NB-${String(slot).padStart(5, "0")}`,
          name: org,
          contact: input.contactName,
          firstName: input.firstName,
          lastName: input.lastName,
          gender: input.gender,
          companyAddress: input.companyAddress,
          phone: input.phone,
          contactName: input.contactName,
          contactPhone: input.contactPhone,
          contactEmail: input.contactEmail,
          companyIdentifier: input.companyIdentifier,
          taxId: input.taxId,
          billingContactName: input.billingContactName,
          billingContactEmail: input.billingContactEmail,
          billingContactPhone: input.billingContactPhone,
          active: false,
          status: "pending",
          rates: {},
        });
      });
      if (!ok) {
        setNotice("Enter a unique organization name.");
        pushToast("Enter a unique organization name.", "error");
      } else {
        pushToast("Organization created and pending review.", "success");
      }
      return ok;
    },
    [call, mutateLocal, pushToast]
  );

  const setClientStatus = useCallback(
    async (i: number, status: AccountStatus, reason = ""): Promise<boolean> => {
      const client = dbRef.current.clients[i];
      if (!client) return false;
      const trimmed = reason.trim();
      const actor = displayName || userEmail || "Staff";
      const slot = client.slot ?? i;
      if (SERVER_MODE) {
        const ok = await call("/api/admin/organizations", { slot, status, reason: trimmed });
        if (ok) pushToast(`Organization ${status === "active" ? "reactivated" : status}.`, "success");
        return ok;
      }
      const previous = clientStatus(client);
      const action = statusAction(previous, status);
      if (status !== "active" && !trimmed) {
        pushToast("A reason is required.", "error");
        return false;
      }
      mutateLocal((db) => {
        const target = db.clients[i];
        if (!target) return;
        target.status = status;
        target.active = status === "active";
        recordClientEvent(target, action, trimmed, actor);
      });
      pushToast(`Organization status updated to ${status}.`, "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const updateClientDetails = useCallback(
    async (i: number, details: ClientDetails): Promise<boolean> => {
      const client = dbRef.current.clients[i];
      if (!client) return false;
      const slot = client.slot ?? i;
      if (SERVER_MODE) {
        const ok = await call("/api/admin/clients/update", { slot, ...details });
        if (ok) pushToast("Organization details updated.", "success");
        return ok;
      }
      const actor = displayName || userEmail || "Staff";
      mutateLocal((db) => {
        const target = db.clients[i];
        if (!target) return;
        target.name = details.name;
        target.contact = details.contactName;
        target.firstName = details.firstName;
        target.lastName = details.lastName;
        target.gender = details.gender;
        target.companyAddress = details.companyAddress;
        target.phone = details.phone;
        target.contactName = details.contactName;
        target.contactPhone = details.contactPhone;
        target.contactEmail = details.contactEmail;
        target.companyIdentifier = details.companyIdentifier;
        target.taxId = details.taxId;
        target.billingContactName = details.billingContactName;
        target.billingContactEmail = details.billingContactEmail;
        target.billingContactPhone = details.billingContactPhone;
        recordClientEvent(target, "updated", "Organization details updated", actor);
      });
      pushToast("Organization details updated.", "success");
      return true;
    },
    [call, displayName, mutateLocal, pushToast, userEmail]
  );

  const saveClientLocation = useCallback(
    async (i: number, input: ClientLocationInput): Promise<boolean> => {
      const client = dbRef.current.clients[i];
      if (!client) return false;
      const clientId = client.id ?? String(client.slot ?? i);
      if (SERVER_MODE) {
        const ok = await call("/api/admin/clients/locations", { clientId, ...input });
        if (ok) pushToast("Location saved.", "success");
        return ok;
      }
      mutateLocal((db) => {
        db.clientLocations = db.clientLocations ?? [];
        const existing = input.id ? db.clientLocations.find((location) => location.id === input.id) : undefined;
        const value = {
          clientId,
          name: input.name.trim(),
          label: input.label?.trim() || undefined,
          address: input.address?.trim() || undefined,
          street: input.street?.trim() || undefined,
          suite: input.suite?.trim() || undefined,
          city: input.city?.trim() || undefined,
          state: input.state?.trim() || undefined,
          zip: input.zip?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          contact: input.contact?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          active: input.active !== false,
        };
        if (existing) Object.assign(existing, value);
        else db.clientLocations.push({ id: `loc-${Date.now()}`, ...value });
      });
      pushToast("Location saved.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const saveClientDepartment = useCallback(
    async (i: number, input: ClientDepartmentInput): Promise<boolean> => {
      const client = dbRef.current.clients[i];
      if (!client) return false;
      const clientId = client.id ?? String(client.slot ?? i);
      if (SERVER_MODE) {
        const ok = await call("/api/admin/clients/departments", { clientId, ...input });
        if (ok) pushToast("Department saved.", "success");
        return ok;
      }
      mutateLocal((db) => {
        db.clientDepartments = db.clientDepartments ?? [];
        const existing = input.id ? db.clientDepartments.find((department) => department.id === input.id) : undefined;
        const value = {
          clientId,
          name: input.name.trim(),
          contactName: input.contactName?.trim() || undefined,
          contactEmail: input.contactEmail?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          active: input.active !== false,
        };
        if (existing) Object.assign(existing, value);
        else db.clientDepartments.push({ id: `dept-${Date.now()}`, ...value });
      });
      pushToast("Department saved.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const uploadContractDocument = useCallback(
    async (i: number, input: ContractDocumentInput): Promise<boolean> => {
      const client = dbRef.current.clients[i];
      if (!client) return false;
      const clientId = client.id ?? String(client.slot ?? i);
      if (SERVER_MODE) {
        setBusy((count) => count + 1);
        try {
          const form = new FormData();
          form.set("clientId", clientId);
          form.set("slot", String(client.slot ?? i));
          form.set("kind", input.kind);
          form.set("service", input.service ?? "");
          form.set("effectiveDate", input.effectiveDate ?? "");
          form.set("notes", input.notes ?? "");
          form.set("file", input.file);
          const response = await fetch("/api/contracts/documents", { method: "POST", body: form });
          const json = (await response.json().catch(() => ({}))) as { error?: string };
          if (!response.ok || json.error) {
            const message = typeof json.error === "string" ? json.error : "Could not upload the document.";
            setNotice(message);
            pushToast(message, "error");
            return false;
          }
          await refresh();
          pushToast("Contract document uploaded.", "success");
          return true;
        } catch {
          const message = "Network error. Check your connection and try again.";
          setNotice(message);
          pushToast(message, "error");
          return false;
        } finally {
          setBusy((count) => Math.max(0, count - 1));
        }
      }
      const actor = displayName || userEmail || "Staff";
      mutateLocal((db) => {
        db.contractDocuments = db.contractDocuments ?? [];
        const version =
          db.contractDocuments
            .filter((document) => document.clientId === clientId)
            .reduce((max, document) => Math.max(max, document.version), 0) + 1;
        db.contractDocuments.push({
          id: `cd-${Date.now()}`,
          clientId,
          service: input.service || undefined,
          kind: input.kind,
          fileName: input.file.name,
          mimeType: input.file.type || undefined,
          sizeBytes: input.file.size || undefined,
          version,
          status: input.kind === "Signed agreement" ? "Signed" : "Uploaded",
          effectiveDate: input.effectiveDate || undefined,
          notes: input.notes || undefined,
          uploadedBy: actor,
          uploadedAt: new Date().toISOString(),
        });
      });
      pushToast("Contract document recorded (demo stores metadata only).", "info");
      return true;
    },
    [displayName, mutateLocal, pushToast, refresh, userEmail]
  );

  const contractDocumentUrl = useCallback(
    async (documentId: string): Promise<string | null> => {
      if (!SERVER_MODE) return null;
      try {
        const response = await fetch(`/api/contracts/documents?id=${encodeURIComponent(documentId)}`, {
          cache: "no-store",
        });
        const json = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!response.ok || !json.url) {
          const message = typeof json.error === "string" ? json.error : "Could not open the document.";
          pushToast(message, "error");
          return null;
        }
        return json.url;
      } catch {
        pushToast("Network error opening the document.", "error");
        return null;
      }
    },
    [pushToast]
  );

  const reviewOrganization = useCallback(
    async (i: number, approve: boolean, reason = ""): Promise<boolean> => {
      const ok = await setClientStatus(i, approve ? "active" : "deactivated", reason);
      if (ok) pushToast(approve ? "Organization approved." : "Organization rejected.", "success");
      return ok;
    },
    [pushToast, setClientStatus]
  );

  const setProfileStatus = useCallback(
    async (userId: string, status: AccountStatus): Promise<boolean> => {
      const ok = SERVER_MODE
        ? await call("/api/admin/profiles/status", { userId, status })
        : (mutateLocal((db) => {
            const member = db.staff?.find((m) => m.id === userId);
            if (member) member.status = status;
            const orgUser = db.orgUsers?.find((u) => u.id === userId);
            if (orgUser) orgUser.status = status;
          }), true);
      if (ok) pushToast(`Account status updated to ${status}.`, "success");
      return ok;
    },
    [call, mutateLocal, pushToast]
  );

  const addStaffMember = useCallback(
    async (input: AddStaffInput): Promise<InviteResult> => {
      if (!SERVER_MODE) {
        mutateLocal((db) => {
          db.staff = db.staff ?? [];
          db.staff.push({
            id: `demo-staff-${Date.now()}`,
            email: input.email,
            role: input.role,
            accountType: "staff",
            status: "active",
            organizationId: null,
            displayName: input.displayName || `${input.firstName} ${input.lastName}`.trim() || input.email,
            firstName: input.firstName,
            lastName: input.lastName,
            middleInitial: input.middleInitial,
            staffKind: input.staffKind,
            companyName: input.companyName,
            ssn: input.ssn,
            tin: input.tin,
            address1: input.address1,
            address2: input.address2,
            city: input.city,
            state: input.state,
            zip: input.zip,
          });
        });
        pushToast("Staff account created.", "success");
        return { ok: true, emailSent: false };
      }
      setBusy((count) => count + 1);
      try {
        const r = await fetch("/api/admin/staff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const j = (await r.json().catch(() => ({}))) as { error?: string; emailSent?: boolean; emailError?: string | null };
        if (!r.ok || j.error) {
          const message = typeof j.error === "string" ? j.error : "Could not add staff member.";
          setNotice(message);
          pushToast(message, "error");
          return { ok: false, emailSent: false };
        }
        const emailSent = j.emailSent !== false;
        const emailError = j.emailError ?? null;
        if (!emailSent) {
          const message = `Staff account created, but the invitation email could not be sent.${emailError ? ` Reason: ${emailError}` : ""}`;
          setNotice(message);
          pushToast(message, "error");
        } else {
          pushToast("Staff invitation sent.", "success");
        }
        await refresh();
        return { ok: true, emailSent, emailError };
      } catch {
        const message = "Network error. Check your connection and try again.";
        setNotice(message);
        pushToast(message, "error");
        return { ok: false, emailSent: false };
      } finally {
        setBusy((count) => Math.max(0, count - 1));
      }
    },
    [pushToast, refresh]
  );

  const updateStaffMember = useCallback(
    async (input: UpdateStaffInput): Promise<boolean> => {
      if (!SERVER_MODE) {
        mutateLocal((db) => {
          const member = db.staff?.find((m) => m.id === input.userId);
          if (!member) return;
          member.role = input.role;
          member.displayName = input.displayName || `${input.firstName} ${input.lastName}`.trim() || member.displayName;
          member.firstName = input.firstName;
          member.lastName = input.lastName;
          member.middleInitial = input.middleInitial;
          member.staffKind = input.staffKind;
          member.companyName = input.companyName;
          member.ssn = input.ssn;
          member.tin = input.tin;
          member.address1 = input.address1;
          member.address2 = input.address2;
          member.city = input.city;
          member.state = input.state;
          member.zip = input.zip;
        });
        pushToast("Staff information updated.", "success");
        return true;
      }
      const ok = await call("/api/admin/staff/update", {
        userId: input.userId,
        role: input.role,
        displayName: input.displayName,
        driverIdx: input.driverIdx,
        staffKind: input.staffKind,
        companyName: input.companyName,
        firstName: input.firstName,
        lastName: input.lastName,
        middleInitial: input.middleInitial,
        ssn: input.ssn,
        tin: input.tin,
        address1: input.address1,
        address2: input.address2,
        city: input.city,
        state: input.state,
        zip: input.zip,
      });
      if (ok) pushToast("Staff information updated.", "success");
      return ok;
    },
    [call, mutateLocal, pushToast]
  );

  const inviteClientUser = useCallback(
    async (input: { email: string; organizationId: string; role: Role; displayName?: string }): Promise<InviteResult> => {
      if (!SERVER_MODE) {
        const email = input.email.trim().toLowerCase();
        const org = dbRef.current.clients.find((c) => c.id === input.organizationId);
        if (!org) {
          setNotice("Choose an organization.");
          pushToast("Choose an organization.", "error");
          return { ok: false, emailSent: false };
        }
        mutateLocal((db) => {
          db.orgUsers = db.orgUsers ?? [];
          const existing = db.orgUsers.find((u) => u.email.toLowerCase() === email);
          if (existing) {
            existing.role = input.role;
            existing.organizationId = input.organizationId;
            existing.displayName = input.displayName || existing.displayName;
          } else {
            db.orgUsers.push({
              id: `demo-client-${Date.now()}`,
              email,
              role: input.role,
              status: "pending",
              displayName: input.displayName || email,
              organizationId: input.organizationId,
            });
          }
          pushDemoNotification(db, "client_invitation", email, `Invitation to ${org.name} on NB Courier`);
        });
        pushToast("Organization user invitation created.", "success");
        return { ok: true, emailSent: false };
      }
      setBusy((count) => count + 1);
      try {
        const r = await fetch("/api/admin/client-users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const j = (await r.json().catch(() => ({}))) as {
          error?: string;
          emailSent?: boolean;
          emailError?: string | null;
        };
        if (!r.ok || j.error) {
          const message = typeof j.error === "string" ? j.error : "Could not invite organization user.";
          setNotice(message);
          pushToast(message, "error");
          return { ok: false, emailSent: false, emailError: message };
        }
        const emailSent = j.emailSent !== false;
        const emailError = j.emailError ?? null;
        if (!emailSent) {
          const reason = emailError ? ` Reason: ${emailError}` : "";
          const message = `Organization user created, but the invitation email could not be sent.${reason}`;
          setNotice(message);
          pushToast(message, "error");
        } else {
          pushToast("Organization user invitation sent.", "success");
        }
        await refresh();
        return { ok: true, emailSent, emailError };
      } catch {
        const message = "Network error. Check your connection and try again.";
        setNotice(message);
        pushToast(message, "error");
        return { ok: false, emailSent: false };
      } finally {
        setBusy((count) => Math.max(0, count - 1));
      }
    },
    [pushToast, refresh]
  );

  const manageOrgUser = useCallback(
    async (userId: string, role: Role, status: AccountStatus): Promise<boolean> => {
      const ok = SERVER_MODE
        ? await call("/api/org/users", { userId, role, status })
        : (mutateLocal((db) => {
            const member = db.orgUsers?.find((u) => u.id === userId);
            if (member) { member.role = role; member.status = status; }
            const staffMember = db.staff?.find((m) => m.id === userId);
            if (staffMember) { staffMember.role = role; staffMember.status = status; }
          }), true);
      if (ok) pushToast("Organization access updated.", "success");
      return ok;
    },
    [call, mutateLocal, pushToast]
  );

  const updateClientUser = useCallback(
    async (userId: string, role: Role, status: AccountStatus, displayName = ""): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/admin/client-users/update", { userId, role, status, displayName });
        if (ok) pushToast("Organization user updated.", "success");
        return ok;
      }
      mutateLocal((db) => {
        const member = db.staff?.find((m) => m.id === userId);
        if (member) {
          member.role = role;
          member.status = status;
          if (displayName) member.displayName = displayName;
        }
        const orgUser = db.orgUsers?.find((u) => u.id === userId);
        if (orgUser) {
          orgUser.role = role;
          orgUser.status = status;
          if (displayName) orgUser.displayName = displayName;
        }
      });
      pushToast("Organization user updated.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<boolean> => {
      const target = email.trim().toLowerCase();
      if (!target) return false;
      if (!SERVER_MODE) {
        mutateLocal((db) => {
          db.emailMessages = db.emailMessages ?? [];
          db.emailMessages.unshift({
            id: `msg-${Date.now()}`,
            createdAt: new Date().toISOString(),
            purpose: "password_reset",
            recipient: target,
            subject: "Reset your NB Courier password",
            status: "skipped",
            channel: "email",
            error: "Demo mode — email delivery is simulated.",
            attempts: 1,
          });
        });
        pushToast("Password-reset link simulated in demo mode.", "info");
        return true;
      }
      try {
        const r = await fetch("/api/email/password-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: target }),
        });
        const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!r.ok || j.error) {
          const message = j.error || "Could not send the password-reset email.";
          pushToast(message, "error");
          return false;
        }
        pushToast("Password-reset link sent.", "success");
        await refresh();
        return true;
      } catch {
        pushToast("Network error sending the password-reset email.", "error");
        return false;
      }
    },
    [mutateLocal, pushToast, refresh]
  );

  const retryEmailMessage = useCallback(
    async (messageId: string): Promise<boolean> => {
      if (!SERVER_MODE) {
        mutateLocal((db) => {
          const message = (db.emailMessages ?? []).find((item) => item.id === messageId);
          if (!message) return;
          message.status = "success";
          message.attempts = (message.attempts ?? 0) + 1;
          message.sentAt = new Date().toISOString();
          message.lastAttemptAt = new Date().toISOString();
          message.error = undefined;
        });
        pushToast("Email retried (demo mode).", "success");
        return true;
      }
      setBusy((count) => count + 1);
      try {
        const res = await fetch("/api/admin/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: messageId }),
        });
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; skipped?: boolean };
        const ok = !!json.ok;
        pushToast(
          ok ? "Email resent." : json.skipped ? "Email sending isn't configured." : json.error || "Could not resend the email.",
          ok ? "success" : "error"
        );
        await refresh();
        return ok;
      } catch {
        pushToast("Network error resending the email.", "error");
        return false;
      } finally {
        setBusy((count) => Math.max(0, count - 1));
      }
    },
    [mutateLocal, pushToast, refresh]
  );

  const setFinancial = useCallback(
    async (v: boolean): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/admin/settings", { financial: v });
        if (ok) pushToast("Access policy updated.", "success");
        return ok;
      }
      mutateLocal((db) => {
        db.financial = v;
      });
      pushToast("Access policy updated.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const setReminderInterval = useCallback(
    async (v: number): Promise<boolean> => {
      if (SERVER_MODE) {
        const ok = await call("/api/admin/settings", { interval: v });
        if (ok) pushToast("Reminder interval updated.", "success");
        return ok;
      }
      mutateLocal((db) => {
        db.interval = v;
      });
      pushToast("Reminder interval updated.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const sendTeamMessage = useCallback(
    async (kind: string, target: string, body: string, freq: string): Promise<boolean> => {
      const text = body.trim();
      if (!text) return false;
      if (SERVER_MODE) return call("/api/team", { kind, target, message: text, freq });
      mutateLocal((db) => {
        const people: [string, string][] = [
          ...db.drivers.map((d, i) => ["d" + i, d.name] as [string, string]),
          ["dispatcher", "Taylor · Dispatcher"],
          ["manager", "Morgan · Manager"],
          ["admin", "Jamie · Admin"],
        ];
        const audience: [string, string][] = [
          ["all", "All staff"],
          ["drivers", "All drivers"],
          ["dispatchers", "All dispatchers"],
          ["managers", "All managers"],
          ...db.team.groups.map((g) => [g.id, g.name] as [string, string]),
          ...people,
        ];
        const recipients = (id: string): string[] => {
          if (id === "all") return people.map((p) => p[0]);
          if (id === "drivers") return db.drivers.map((_, i) => "d" + i);
          if (id === "dispatchers") return ["dispatcher"];
          if (id === "managers") return ["manager"];
          return db.team.groups.find((g) => g.id === id)?.members || [id];
        };
        const label = audience.find((a) => a[0] === target)?.[1] || target;
        const post = {
          key: Math.random().toString(36).slice(2),
          body: text,
          kind,
          group: label,
          sender: role,
          to: [...recipients(target)],
          read: [] as string[],
          day: new Date().toISOString().slice(0, 10),
        };
        if (freq === "Daily") {
          db.team.plans.push({ id: post.key, to: target, label, body: post.body, kind, sender: role });
          db.team.posts.unshift(post);
        } else {
          db.team.posts.unshift(post);
        }
      });
      return true;
    },
    [call, mutateLocal, role]
  );

  const markTeamRead = useCallback(
    async (key: string): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/team/read", { key });
      const me = role === "Driver" ? "d" + driverIdx : role.toLowerCase();
      mutateLocal((db) => {
        const post = db.team.posts.find((x) => x.key === key);
        if (post && !post.read.includes(me)) post.read.push(me);
      });
      return true;
    },
    [call, mutateLocal, role, driverIdx]
  );

  const applyPrefsToDb = useCallback(() => {
    const merged = overlayPrefs(clone(dbRef.current));
    dbRef.current = merged;
    setDb(merged);
  }, [overlayPrefs]);

  const setTeamFilter = useCallback(
    (f: string) => {
      prefsRef.current = { ...prefsRef.current, filter: f };
      savePrefs(prefsRef.current);
      if (SERVER_MODE) {
        applyPrefsToDb();
        return;
      }
      mutateLocal((db) => {
        db.team.filter = f;
      });
    },
    [applyPrefsToDb, mutateLocal]
  );

  const toggleSavedBenefit = useCallback(
    (id: string) => {
      const me = role === "Driver" ? "d" + driverIdx : role.toLowerCase();
      const cur = prefsRef.current.saved[me] || [];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      prefsRef.current = { ...prefsRef.current, saved: { ...prefsRef.current.saved, [me]: next } };
      savePrefs(prefsRef.current);
      if (SERVER_MODE) {
        applyPrefsToDb();
        return;
      }
      mutateLocal((db) => {
        const list = db.team.saved[me] || [];
        db.team.saved[me] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      });
    },
    [applyPrefsToDb, mutateLocal, role, driverIdx]
  );

  const saveReviewNote = useCallback(
    (i: number, status: string, text: string) => {
      const notes = { ...prefsRef.current.notes, [i]: [status, text] as [string, string] };
      prefsRef.current = { ...prefsRef.current, notes };
      savePrefs(prefsRef.current);
      if (SERVER_MODE) {
        applyPrefsToDb();
        return;
      }
      mutateLocal((db) => {
        (db.notes[i] ??= ["Unverified", ""])[0] = status;
        (db.notes[i] ??= ["Unverified", ""])[1] = text;
      });
    },
    [applyPrefsToDb, mutateLocal]
  );

  const resetDemo = useCallback(async () => {
    if (SERVER_MODE) {
      await call("/api/admin/reset", {});
      return;
    }
    applyLocal(seedDb());
  }, [applyLocal, call]);

  const value = useMemo<Store>(
    () => ({
      db,
      role,
      accountType,
      accountStatus,
      organizationId,
      driverIdx,
      clientIndex,
      userEmail,
      displayName,
      tab,
      setTab,
      filter,
      setFilter,
      activeOrder,
      setActiveOrder,
      ready,
      serverMode: SERVER_MODE,
      usingSupabase: isSupabaseConfigured,
      notice,
      dismissNotice,
      busy,
      toasts,
      pushToast,
      dismissToast,
      refresh,
      assignDriver,
      sendInstruction,
      ackInstruction,
      resolveCase,
      reviewProof,
      confirmPickup,
      captureProof,
      requestAssistance,
      deleteOrder,
      updateOrder,
      recordWaiting,
      generateInvoice,
      finalizeInvoice,
      adjustInvoice,
      submitOrder,
      sendPasswordReset,
      retryEmailMessage,
      submitRequest,
      quickOrder,
      setDriverOnline,
      saveReadiness,
      setClientActive,
      saveTerms,
      addClient,
      reviewOrganization,
      setClientStatus,
      updateClientDetails,
      saveClientLocation,
      saveClientDepartment,
      uploadContractDocument,
      contractDocumentUrl,
      setProfileStatus,
      addStaffMember,
      updateStaffMember,
      inviteClientUser,
      manageOrgUser,
      updateClientUser,
      setFinancial,
      setReminderInterval,
      sendTeamMessage,
      markTeamRead,
      setTeamFilter,
      toggleSavedBenefit,
      saveReviewNote,
      resetDemo,
    }),
    [
      db, role, accountType, accountStatus, organizationId, driverIdx, clientIndex, userEmail, displayName, tab, filter,
      activeOrder, ready, notice, dismissNotice, busy, toasts, pushToast, dismissToast, refresh, assignDriver, sendInstruction,
      ackInstruction, resolveCase, reviewProof, confirmPickup, captureProof,
      requestAssistance, deleteOrder, updateOrder, recordWaiting, generateInvoice, finalizeInvoice, adjustInvoice, submitOrder, sendPasswordReset, retryEmailMessage, submitRequest, quickOrder, setDriverOnline, saveReadiness,
      setClientActive, saveTerms, addClient, reviewOrganization, setClientStatus, updateClientDetails, saveClientLocation, saveClientDepartment, uploadContractDocument, contractDocumentUrl, setProfileStatus, addStaffMember, updateStaffMember, inviteClientUser, manageOrgUser, updateClientUser, setFinancial, setReminderInterval,
      sendTeamMessage, markTeamRead, setTeamFilter, toggleSavedBenefit,
      saveReviewNote, resetDemo,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}
