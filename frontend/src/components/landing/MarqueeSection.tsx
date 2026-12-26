interface MarqueeItem {
  label: string;
  icon: React.ReactNode;
}

const iconProps = {
  className: 'h-4 w-4 shrink-0 text-yellow-400',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

const items: MarqueeItem[] = [
  {
    label: 'Retail POS & Receipts',
    icon: (
      <svg {...iconProps}>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.7 13.4a2 2 0 002 1.6h9.7a2 2 0 002-1.6L23 6H6" />
      </svg>
    ),
  },
  {
    label: 'Wholesale Quotations & Orders',
    icon: (
      <svg {...iconProps}>
        <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
        <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
      </svg>
    ),
  },
  {
    label: 'Repair Job Cards & Diagnostics',
    icon: (
      <svg {...iconProps}>
        <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
      </svg>
    ),
  },
  {
    label: 'Single Shared Inventory Ledger',
    icon: (
      <svg {...iconProps}>
        <path d="M12 2L2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5M2 12l10 5 10-5" />
      </svg>
    ),
  },
  {
    label: 'Barcode & Variant Catalog',
    icon: (
      <svg {...iconProps}>
        <path d="M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14" />
      </svg>
    ),
  },
  {
    label: 'Spare-Parts Reservations',
    icon: (
      <svg {...iconProps}>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <rect x="9" y="9" width="6" height="6" />
        <path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3" />
      </svg>
    ),
  },
  {
    label: 'Role-Based Access Control',
    icon: (
      <svg {...iconProps}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    label: 'Append-Only Audit Trail',
    icon: (
      <svg {...iconProps}>
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <path d="M14 2v6h6M8 13h8M8 17h5" />
      </svg>
    ),
  },
  {
    label: 'Multi-Branch & Warehouse Support',
    icon: (
      <svg {...iconProps}>
        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 21v-4h6v4" />
      </svg>
    ),
  },
  {
    label: 'Live Database Reporting',
    icon: (
      <svg {...iconProps}>
        <path d="M18 20V10M12 20V4M6 20v-6" />
      </svg>
    ),
  },
];

function TrackGroup({ prefix }: { prefix: string }) {
  return (
    <div className="flex shrink-0 items-center">
      {items.map((item) => (
        <div
          key={`${prefix}-${item.label}`}
          className="flex items-center gap-3 px-6 sm:px-8"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-600/15">
            {item.icon}
          </span>
          <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.14em] text-slate-100 sm:text-sm">
            {item.label}
          </span>
          <span
            className="ml-3 h-1.5 w-1.5 rotate-45 rounded-[1px] bg-yellow-400/80"
            aria-hidden="true"
          />
        </div>
      ))}
    </div>
  );
}

export function MarqueeSection() {
  return (
    <section
      aria-label="EIMS platform highlights"
      className="eims-marquee-wrap relative overflow-hidden border-y border-blue-500/30 bg-gradient-to-r from-[#07101f] via-[#0e2040] to-[#07101f] py-4 sm:py-5"
    >
      {/* Edge fade masks */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[#07101f] to-transparent sm:w-28"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#07101f] to-transparent sm:w-28"
        aria-hidden="true"
      />

      <div className="eims-marquee-track">
        <TrackGroup prefix="a" />
        <div aria-hidden="true" className="flex shrink-0 items-center">
          <TrackGroup prefix="b" />
        </div>
      </div>
    </section>
  );
}
