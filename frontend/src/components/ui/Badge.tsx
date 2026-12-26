type BadgeColor = 'green' | 'blue' | 'amber' | 'red' | 'gray' | 'cyan';
const colorMap: Record<BadgeColor, string> = {
  green: 'bg-green-100 text-green-700',
  blue:  'bg-blue-100 text-blue-700',
  amber: 'bg-amber-100 text-amber-700',
  red:   'bg-red-100 text-red-700',
  gray:  'bg-gray-100 text-gray-600',
  cyan:  'bg-cyan-100 text-cyan-700',
};
export function Badge({ label, color = 'gray' }: { label: string; color?: BadgeColor }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${colorMap[color]}`}>
      {label}
    </span>
  );
}

export function statusBadge(status: string): React.ReactElement {
  const map: Record<string, { label: string; color: BadgeColor }> = {
    ACTIVE: { label: 'Active', color: 'green' },
    COMPLETED: { label: 'Completed', color: 'green' },
    PAID: { label: 'Paid', color: 'green' },
    ISSUED: { label: 'Issued', color: 'blue' },
    PARTIALLY_PAID: { label: 'Partial', color: 'amber' },
    OVERDUE: { label: 'Overdue', color: 'red' },
    VOIDED: { label: 'Voided', color: 'red' },
    CANCELLED: { label: 'Cancelled', color: 'red' },
    DRAFT: { label: 'Draft', color: 'gray' },
    SENT: { label: 'Sent', color: 'cyan' },
    CONFIRMED: { label: 'Confirmed', color: 'blue' },
    FULFILLED: { label: 'Fulfilled', color: 'green' },
    PARTIALLY_FULFILLED: { label: 'Partial', color: 'amber' },
    IN_REPAIR: { label: 'In Repair', color: 'cyan' },
    INTAKE_RECEIVED: { label: 'Intake', color: 'gray' },
    AWAITING_DIAGNOSIS: { label: 'Diagnosis', color: 'amber' },
    AWAITING_CUSTOMER_APPROVAL: { label: 'Awaiting Approval', color: 'amber' },
    CUSTOMER_APPROVED: { label: 'Approved', color: 'green' },
    CUSTOMER_DECLINED: { label: 'Declined', color: 'red' },
    PARTS_RESERVED: { label: 'Parts Reserved', color: 'cyan' },
    QUALITY_CHECK: { label: 'QC', color: 'cyan' },
    READY_FOR_COLLECTION: { label: 'Ready', color: 'green' },
    COLLECTED: { label: 'Collected', color: 'gray' },
    IN_PROGRESS: { label: 'In Progress', color: 'blue' },
    PENDING_APPROVAL: { label: 'Pending Approval', color: 'amber' },
    APPROVED: { label: 'Approved', color: 'green' },
    REJECTED: { label: 'Rejected', color: 'red' },
    SUBMITTED: { label: 'Submitted', color: 'cyan' },
    PARTIALLY_RECEIVED: { label: 'Partial Receipt', color: 'amber' },
    RECEIVED: { label: 'Received', color: 'green' },
    CLOSED: { label: 'Closed', color: 'gray' },
  };
  const cfg = map[status] ?? { label: status, color: 'gray' as BadgeColor };
  return <Badge label={cfg.label} color={cfg.color} />;
}
