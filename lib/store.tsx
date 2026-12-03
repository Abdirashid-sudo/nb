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
import type { AccountStatus, AccountType, DbShape, RateTerms, Role } from "./types";
import { isClientRole } from "./types";
import { seedDb } from "./seed";
import { supabaseBrowser, isSupabaseConfigured } from "./supabase";
import { isDemoMode } from "./supabase-config";
import { reason } from "./dispatch";
import { calculate } from "./pricing";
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

export interface NewRequestInput {
  accountIdx: number;
  service: string;
  origin: string;
  stops: { dest: string; qty: number }[];
  contents: string;
  contact: string;
  phone: string;
  instructions: string;
  weight: number;
  due: number;
  cool: boolean;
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
  reviewOrganization: (index: number, approve: boolean) => Promise<boolean>;
  setProfileStatus: (userId: string, status: AccountStatus) => Promise<boolean>;
  addStaffMember: (input: AddStaffInput) => Promise<InviteResult>;
  updateStaffMember: (input: UpdateStaffInput) => Promise<boolean>;
  inviteClientUser: (input: { email: string; organizationId: string; role: Role; displayName?: string }) => Promise<InviteResult>;
  manageOrgUser: (userId: string, role: Role, status: AccountStatus) => Promise<boolean>;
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
  const [clientIndex] = useState(initialClientIdx);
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
      dbRef.current = merged;
      setDb(merged);
    },
    [overlayPrefs]
  );

  const refresh = useCallback(async (): Promise<boolean> => {
    if (!SERVER_MODE) return true;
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

      const sb = supabaseBrowser();
      if (!sb || !isSupabaseConfigured) return;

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
          case "approve":
            o.status = "Delivered";
            o.failed = false;
            o.history.push(`Evidence approved · ${stamp}`);
            break;
          case "reject":
            o.status = "In transit";
            o.failed = false;
            o.history.push(`Evidence rejected · ${stamp}`);
            break;
          case "pickup":
            o.status = "In transit";
            o.history.push(`Pickup confirmed · ${note} · ${stamp}`);
            break;
          case "deliver":
            o.status = "Delivered";
            o.failed = false;
            o.history.push(`Simulated at-stop confirmation captured and verified · ${stamp}`);
            break;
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
      mutateLocal((db) => {
        const order = db.orders.find((item) => item.id === input.id);
        if (!order) return;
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
        order.history = [...order.history, "Order details updated"];
      });
      pushToast(`Order NB-${input.id} updated.`, "success");
      return true;
    },
    [call, mutateLocal, pushToast]
  );

  const submitRequest = useCallback(
    async (input: NewRequestInput): Promise<boolean> => {
      if (SERVER_MODE) {
        return call("/api/requests", { ...input, stops: input.stops });
      }
      const db = dbRef.current;
      const c = db.clients[input.accountIdx];
      const terms = c?.rates[input.service];
      if (!c || !terms) {
        setNotice("Choose a customized service to price this request.");
        return false;
      }
      const rows = calculate(input.origin, input.stops, terms);
      if (!rows.length || rows.some((x) => x.leg === 0)) {
        setNotice("Consecutive stops must be different facilities.");
        return false;
      }
      mutateLocal((db) => {
        const id = Math.max(...db.orders.map((o) => o.id)) + 1;
        rows.forEach((x, i) => {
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
            mins: Math.max(5, x.leg * 2),
            mi: x.leg,
            value: x.value,
            breakdown: x.breakdown,
            driver: null,
            status: "Unassigned",
            urgent: false,
            issue: "",
            history: [`Request ${id} · Stop ${i + 1} of ${rows.length} · Customized price recorded`],
          });
        });
      });
      return true;
    },
    [call, mutateLocal]
  );

  const quickOrder = useCallback(
    async (input: QuickOrderInput): Promise<boolean> => {
      if (SERVER_MODE) return call("/api/quick-orders", input);
      mutateLocal((db) => {
        db.orders.push({
          id: Math.max(...db.orders.map((o) => o.id)) + 1,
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
        });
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
          terms: {
            base: terms.base, rate: terms.rate,
            returnMode: terms.returnMode, premium: terms.premium,
            basis: terms.basis, units: terms.units,
            tier: terms.tier, discount: terms.discount,
          },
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
      mutateLocal((db) => {
        if (db.clients[clientIdx]) db.clients[clientIdx].rates[name] = { ...terms };
      });
      pushToast("Customized service terms saved.", "success");
      return true;
    },
    [call, mutateLocal, pushToast]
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
        db.clients.push({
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

  const reviewOrganization = useCallback(
    async (i: number, approve: boolean): Promise<boolean> => {
      const slot = dbRef.current.clients[i]?.slot ?? i;
      const ok = SERVER_MODE
        ? await call("/api/admin/organizations", { slot, approve })
        : (mutateLocal((db) => {
            if (!db.clients[i]) return;
            db.clients[i].status = approve ? "active" : "deactivated";
            db.clients[i].active = approve;
          }), true);
      if (ok) pushToast(approve ? "Organization approved." : "Organization rejected.", "success");
      return ok;
    },
    [call, mutateLocal, pushToast]
  );

  const setProfileStatus = useCallback(
    async (userId: string, status: AccountStatus): Promise<boolean> => {
      const ok = SERVER_MODE
        ? await call("/api/admin/profiles/status", { userId, status })
        : (mutateLocal((db) => {
            const member = db.staff?.find((m) => m.id === userId);
            if (member) member.status = status;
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
        const j = (await r.json().catch(() => ({}))) as { error?: string; emailSent?: boolean };
        if (!r.ok || j.error) {
          const message = typeof j.error === "string" ? j.error : "Could not add staff member.";
          setNotice(message);
          pushToast(message, "error");
          return { ok: false, emailSent: false };
        }
        const emailSent = j.emailSent !== false;
        if (!emailSent) {
          setNotice("Staff account created, but the invitation email could not be sent.");
          pushToast("Staff account created, but the invitation email could not be sent.", "info");
        } else {
          pushToast("Staff invitation sent.", "success");
        }
        await refresh();
        return { ok: true, emailSent };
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
        const message = "Organization invitations aren't available yet. Ask your administrator to finish workspace setup.";
        setNotice(message);
        pushToast(message, "error");
        return { ok: false, emailSent: false };
      }
      setBusy((count) => count + 1);
      try {
        const r = await fetch("/api/admin/client-users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const j = (await r.json().catch(() => ({}))) as { error?: string; emailSent?: boolean };
        if (!r.ok || j.error) {
          const message = typeof j.error === "string" ? j.error : "Could not invite organization user.";
          setNotice(message);
          pushToast(message, "error");
          return { ok: false, emailSent: false };
        }
        const emailSent = j.emailSent !== false;
        if (!emailSent) {
          setNotice("Organization user created, but the invitation email could not be sent.");
          pushToast("Organization user created, but the invitation email could not be sent.", "info");
        } else {
          pushToast("Organization user invitation sent.", "success");
        }
        await refresh();
        return { ok: true, emailSent };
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
          }), true);
      if (ok) pushToast("Organization access updated.", "success");
      return ok;
    },
    [call, mutateLocal, pushToast]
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
      submitRequest,
      quickOrder,
      setDriverOnline,
      saveReadiness,
      setClientActive,
      saveTerms,
      addClient,
      reviewOrganization,
      setProfileStatus,
      addStaffMember,
      updateStaffMember,
      inviteClientUser,
      manageOrgUser,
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
      requestAssistance, deleteOrder, updateOrder, submitRequest, quickOrder, setDriverOnline, saveReadiness,
      setClientActive, saveTerms, addClient, reviewOrganization, setProfileStatus, addStaffMember, updateStaffMember, inviteClientUser, manageOrgUser, setFinancial, setReminderInterval,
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
