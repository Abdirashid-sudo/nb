import React from "react";

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 text-ink"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

const FEATURES: { title: string; description: string; icon: React.ReactNode }[] = [
  {
    title: "Flexible Scheduling",
    description: "Recurring routes, scheduled pickups and on-demand transportation arrangements.",
    icon: (
      <Icon>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M3 9h18M8 2v4M16 2v4" />
        <circle cx="16" cy="16" r="3" />
        <path d="M16 14.5V16l1 1" />
      </Icon>
    ),
  },
  {
    title: "Shipment Accountability",
    description: "Order status updates, designated contacts and delivery confirmation.",
    icon: (
      <Icon>
        <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
        <path d="m3 8 9 5 9-5M12 13v8M12 3v5" />
      </Icon>
    ),
  },
  {
    title: "Dedicated Client Coordination",
    description: "Service arrangements aligned with your organization and its operational teams.",
    icon: (
      <Icon>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </Icon>
    ),
  },
  {
    title: "Intelligent Dispatch",
    description: "Coordinated routes that consider delivery priorities, destinations and operational efficiency.",
    icon: (
      <Icon>
        <circle cx="6" cy="19" r="2" />
        <circle cx="18" cy="5" r="2" />
        <circle cx="18" cy="19" r="2" />
        <path d="M8 19h8M6 17V9a4 4 0 0 1 4-4h6" />
      </Icon>
    ),
  },
];

export function WhyWorkWith() {
  return (
    <section
      id="why"
      aria-labelledby="why-heading"
      className="mx-auto max-w-[1280px] scroll-mt-20 px-4 py-12 sm:px-6"
    >
      <h2 id="why-heading" className="text-[16px] font-medium tracking-tight text-ink">
        Why work with NB Courier?
      </h2>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <li
            key={feature.title}
            className="rounded-xl border border-[#E2E2E2] bg-white p-3"
          >
            <span className="block" aria-hidden>{feature.icon}</span>
            <h3 className="mt-2.5 text-[15px] font-semibold text-ink">{feature.title}</h3>
            <p className="mt-1 text-[14px] leading-snug text-muted">{feature.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
