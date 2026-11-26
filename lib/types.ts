export type Role = "Dispatcher" | "Manager" | "Admin" | "Driver" | "Client";

export type OrderStatus =
  | "Unassigned"
  | "Assigned"
  | "In transit"
  | "Delivered"
  | "Pending review";

export interface Driver {
  id?: string;
  name: string;
  car: string;
  lift: number;
  cap: number;
  cool: boolean;
  online: boolean;
  uniform: boolean;
  clear: boolean;
}

export interface Order {
  id: number;
  from: string;
  to: string;
  cargo: string;
  cool: boolean;
  weight: number;
  qty: number;
  driver: number | null;
  status: OrderStatus;
  due: number; // minutes since midnight
  mins: number;
  mi: number;
  value: number;
  urgent: boolean;
  issue: string;
  history: string[];
  instructions: string;
  contact?: string;
  phone?: string;
  description?: string;
  photo?: string;
  breakdown?: string;
  account?: number;
  request?: number;
  failed?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  terms?: any;
}

export interface InstructionMsg {
  key: number;
  driver: number | null;
  id: number;
  text: string;
  ack: boolean;
  last: number;
}

export interface RateTerms {
  base: number;
  rate: number;
  returnMode: "One way" | "Mileage premium" | "Round trip";
  premium: number;
  basis: "Previous stop" | "Original pickup";
  units: "Per item" | "Per trip";
  tier: number;
  discount: number;
}

export interface Client {
  id?: string;
  name: string;
  contact?: string;
  active: boolean;
  rates: Record<string, RateTerms>;
}

export interface TeamPost {
  key: string;
  body: string;
  kind: string;
  group: string;
  sender: string;
  to: string[];
  read: string[];
  day: string;
}

export interface TeamPlan {
  id: string;
  to: string;
  label: string;
  body: string;
  kind: string;
  sender: string;
}

export interface TeamGroup {
  id: string;
  name: string;
  members: string[];
}

export interface TeamState {
  posts: TeamPost[];
  plans: TeamPlan[];
  groups: TeamGroup[];
  saved: Record<string, string[]>;
  muted: string[];
  filter: string;
}

export interface DbShape {
  drivers: Driver[];
  orders: Order[];
  msgs: InstructionMsg[];
  notes: Record<string, [string, string]>;
  interval: number;
  financial: boolean;
  clients: Client[];
  team: TeamState;
}
