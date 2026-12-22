interface StatCardProps {
  label: string;
  value: string | number;
  sub?: string;
  color?: 'blue' | 'green' | 'amber' | 'red' | 'gray';
}
const colorMap: Record<string, string> = {
  blue: 'text-blue-600', green: 'text-green-600',
  amber: 'text-amber-600', red: 'text-red-600', gray: 'text-gray-700',
};
export function StatCard({ label, value, sub, color = 'blue' }: StatCardProps) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</div>
      <div className={`mt-2 text-2xl font-bold ${colorMap[color]}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-gray-400">{sub}</div>}
    </div>
  );
}
