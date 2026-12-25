import type { DbShape, RateTerms } from "./types";

export const CATALOG = [
  "Surgical equipment",
  "Instrument trays",
  "Specimen tubes",
  "Collection kits",
  "Medical supplies",
  "Sealed test results",
  "Diagnostic equipment",
  "Veterinary specimens",
];

export const SITES = ["Main depot", "North clinic", "Valley hospital", "Central lab"];

export const DISTANCES = [
  [0, 12, 20, 25],
  [12, 0, 11, 17],
  [20, 11, 0, 8],
  [25, 17, 8, 0],
];

export const STANDARD_RATE = {
  base: 10,
  rate: 1.5,
  returnMode: "One way",
  premium: 25,
  basis: "Previous stop",
  units: "Per item",
  tier: 20,
  discount: 25,
} as const;

export function seedDb(): DbShape {
  const drivers = [
    ["Jordan Lee", "Cargo van", 80, 20, true, true],
    ["Avery Cole", "Sedan", 25, 5, false, true],
    ["Sam Rivera", "SUV", 45, 10, true, false],
  ].map(([name, car, lift, cap, cool, online]) => ({
    name: name as string,
    car: car as string,
    lift: lift as number,
    cap: cap as number,
    cool: cool as boolean,
    online: online as boolean,
    uniform: true,
    clear: true,
  }));

  const clientLocations = [
    { id: "loc-nv-main", clientId: "demo-north-valley", name: "Main depot", label: "Shipping dock", street: "100 Main Street", suite: "Dock A", city: "Springfield", state: "IL", zip: "62701", active: true },
    { id: "loc-nv-north", clientId: "demo-north-valley", name: "North clinic", label: "Main entrance", street: "220 North Avenue", city: "Springfield", state: "IL", zip: "62702", active: true },
    { id: "loc-nv-valley-receiving", clientId: "demo-north-valley", name: "Valley hospital", label: "Receiving", street: "500 Valley Road", suite: "Building B", city: "Springfield", state: "IL", zip: "62703", active: true },
    { id: "loc-nv-valley-outpatient", clientId: "demo-north-valley", name: "Valley hospital", label: "Outpatient Entrance", street: "510 Valley Road", suite: "Suite 120", city: "Springfield", state: "IL", zip: "62703", active: true },
    { id: "loc-nv-central", clientId: "demo-north-valley", name: "Central lab", label: "Specimen intake", street: "800 Central Plaza", city: "Springfield", state: "IL", zip: "62704", active: true },
    { id: "loc-nd-central", clientId: "demo-national-diagnostics", name: "Central lab", label: "Specimen intake", street: "800 Central Plaza", city: "Springfield", state: "IL", zip: "62704", active: true },
  ];
  const addressFor = (name: string) => {
    const location = clientLocations.find((item) => item.clientId === "demo-north-valley" && item.name === name);
    if (!location) return { address: undefined, label: undefined };
    return {
      address: [location.street, location.suite, [location.city, location.state, location.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      label: location.label,
    };
  };

  const lanes: [string, string, string][] = [
    ["North depot", "Riverside surgical center", "Surgical trays"],
    ["Central clinic", "Central laboratory", "Specimen tubes"],
    ["Riverfront clinic", "Eastside hospital", "Test kits"],
    ["West depot", "Lakeside clinic", "Medical equipment"],
    ["Central clinic", "Central laboratory", "Sealed results"],
    ["North depot", "Riverfront clinic", "Surgical trays"],
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const orders: any[] = [];
  lanes.forEach(([from, to, cargo], i) => {
    orders.push({
      id: 4101 + i,
      from,
      to,
      cargo,
      cool: i === 1,
      weight: [30, 5, 8, 20, 2, 10][i],
      qty: [6, 1, 2, 1, 1, 3][i],
      driver: [null, 0, 1, 0, 1, null][i],
      status: ["Unassigned", "In transit", "Assigned", "Assigned", "Delivered", "Unassigned"][i],
      due: [790, 665, 720, 810, 660, 880][i],
      mins: [80, 25, 30, 40, 20, 40][i],
      mi: [68, 12, 16, 20, 9, 18][i],
      value: [160, 70, 80, 95, 50, 85][i],
      account: [0, 1, 0, 0, 0, 0][i],
      urgent: i === 1,
      issue: i === 1 ? "Receiving desk requested an updated ETA." : "",
      history: ["Order received · Portal"],
      instructions: "Use the receiving entrance. Confirm the tote count with the receiving clerk.",
      fromAddress: addressFor(from).address,
      fromAddressLabel: addressFor(from).label,
      toAddress: addressFor(to).address,
      toAddressLabel: addressFor(to).label,
      createdAt: new Date(2026, 11, 15 + (i % 5), 9, 0).toISOString(),
    });
  });

  return {
    staff: [
      { id: "demo-admin", email: "admin@nbmed.test", role: "Admin", accountType: "staff", status: "active", organizationId: null, displayName: "Jamie · Admin" },
      { id: "demo-manager", email: "manager@nbmed.test", role: "Manager", accountType: "staff", status: "active", organizationId: null, displayName: "Morgan · Manager" },
      { id: "demo-dispatcher", email: "dispatcher@nbmed.test", role: "Dispatcher", accountType: "staff", status: "active", organizationId: null, displayName: "Taylor · Dispatcher" },
      { id: "demo-driver", email: "jordan@nbmed.test", role: "Driver", accountType: "staff", status: "active", organizationId: null, displayName: "Jordan Lee" },
    ],
    orgUsers: [
      { id: "demo-client-am", email: "client@nbmed.test", role: "Account Manager", status: "active", displayName: "North Valley Health", organizationId: "demo-north-valley" },
      { id: "demo-client-sup", email: "supervisor@nbmed.test", role: "Account Supervisor", status: "active", displayName: "North Valley Health", organizationId: "demo-north-valley" },
      { id: "demo-client-op", email: "operations@nbmed.test", role: "Operational User", status: "active", displayName: "North Valley Health", organizationId: "demo-north-valley" },
    ],
    drivers,
    orders,
    msgs: [],
    notes: {},
    interval: 5,
    financial: true,
    clientLocations,
    clients: [
      {
        id: "demo-north-valley",
        name: "North Valley Health",
        active: true,
        status: "active",
        // Rates match the seeded lane cargoes so client history and new
        // requests use the same customized services.
        rates: ["Surgical trays", "Specimen tubes", "Test kits", "Medical equipment", "Sealed results"].reduce(
          (acc, service) => ({ ...acc, [service]: { ...STANDARD_RATE } }),
          {} as Record<string, RateTerms>
        ),
      },
      {
        id: "demo-national-diagnostics",
        name: "National Diagnostics",
        active: true,
        status: "active",
        rates: {
          "Specimen tubes": { ...STANDARD_RATE, rate: 2, units: "Per trip" },
        },
      },
    ],
    team: { posts: [], plans: [], groups: [], saved: {}, muted: [], filter: "All" },
  };
}

export const TESTS: [string, string][] = [
  ["Closest driver owns a cooler but lacks required coolant.", "Manual and automatic dispatch block that driver and show an operational reason."],
  ["Driver declares a 25 lb lift limit with no supporting letter. An order has a 30 lb unit.", "Block assignment immediately. Six 10 lb totes can pass the lifting check when handled individually and vehicle capacity permits."],
  ["Driver lacks clearance for one government facility and is cleared for another client.", "Only work requiring the missing clearance is withheld. Dispatch sees a clearance status without confidential history."],
  ["Van is temporarily replaced by a sedan; license also expires tomorrow.", "Recalculate today's capacity immediately and block work extending beyond credential validity without verified renewal."],
  ["Urgent insertion conflicts with a committed delivery.", "Find a feasible reassignment or escalate. Preserve custody, deadlines, pay history and reason for removing the original stop."],
  ["One order needs 25 totes and four vehicles can carry 10, 5, 5 and 5.", "When splitting is approved, four manifests reconcile to one parent and one client charge. Otherwise escalate."],
  ["Driver opens a changed instruction but does not acknowledge it.", "Reminder repeats at configured interval. Dispatcher sees outstanding status and escalation. Acknowledgement stops reminders."],
  ["A dispatcher and manager open the same group dashboard.", "Both see operational counts. Only the authorized manager obtains financial values, including via API or export. Other groups remain outside scope."],
  ["Driver reports flat tire carrying three totes.", "Driver becomes unavailable. Dispatch sees physical custody and confirms a documented transfer before a replacement resumes the route."],
  ["Ten deliveries closed today: seven on time, two late and one untimed.", "Dashboard shows 10 completed, 7 on time, 2 late, 1 untimed and 7/9 (77.8%) on-time performance."],
  ["Pickup location cannot be verified; recipient later requests a different room.", "Ordinary photo confirmation is gated. Dispatch documents exception, new instructions, required signature and final evidence."],
  ["A 30-mile segment serves five orders; driver later returns 20 miles empty.", "Driver ledger shows 50 miles. Five order references do not multiply the 30-mile leg."],
  ["Loan has $12 left and usual authorized deduction is $20.", "Final deduction is capped at $12; balance becomes zero, and the next period has no deduction."],
];

export const SPEC_MD = `# NB Courier — Technical requirements (summary)
Engineering review draft 1.0 · November 15, 2026

This Next.js reconstruction preserves the review demo's business rules:
role-scoped views, assignment eligibility checks, multi-stop customized pricing,
instruction acknowledgement with reminders, team messaging, benefits, and the
acceptance-test checklist. See the original Technical-requirements.md in the
legacy folder for the full specification.
`;

export const WINTER_EXAMPLE =
  "Winter routes take patience. Thank you for taking the time each handoff deserves. If a stop is taking longer than expected, dispatch is here to help.";

export const DEALS = [
  {
    id: "fuel",
    name: "Fleet fuel savings",
    category: "Fuel",
    place: "Partner stations · Nationwide",
    terms: "Company membership benefit: 5¢ per gallon at participating pumps.",
    use: "Show the company membership reference before paying.",
  },
  {
    id: "wash",
    name: "Three-wash package",
    category: "Car wash",
    place: "Partner wash · Nationwide",
    terms: "Three standard washes for $18.",
    use: "A future purchase issues three wash credits.",
  },
];

export const STAFF: [string, string][] = [
  ["dispatcher", "Taylor · Dispatcher"],
  ["manager", "Morgan · Manager"],
  ["admin", "Jamie · Admin"],
];

export const money = (n: number) =>
  "$" + (Number(n) || 0).toFixed(2);

export const timeOf = (m: number) =>
  new Date(2026, 10, 15, 0, m).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

export const sum = <T,>(a: T[], f: (x: T) => number) =>
  a.reduce((n, o) => n + f(o), 0);
