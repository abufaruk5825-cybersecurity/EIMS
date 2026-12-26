interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => React.ReactNode;
  className?: string;
}
interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyFn: (row: T) => string;
  loading?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
  emptyIcon?: string;
  onRowClick?: (row: T) => void;
}
export function DataTable<T>({
  columns,
  data,
  keyFn,
  loading,
  emptyTitle,
  emptyMessage = 'No records found.',
  emptyAction,
  emptyIcon = '📭',
  onRowClick,
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white">
        <div className="animate-pulse space-y-3 p-6">
          <div className="h-4 w-1/3 rounded bg-gray-100" />
          <div className="h-9 rounded bg-gray-50" />
          <div className="h-9 rounded bg-gray-50" />
          <div className="h-9 rounded bg-gray-50" />
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 ${c.className ?? ''}`}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <div className="mx-auto flex max-w-md flex-col items-center">
                    <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-lg">
                      {emptyIcon}
                    </div>
                    {emptyTitle && (
                      <div className="text-sm font-semibold text-gray-800">{emptyTitle}</div>
                    )}
                    <p className="mt-1 text-sm text-gray-500">{emptyMessage}</p>
                    {emptyAction && <div className="mt-4">{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              data.map((row) => (
                <tr
                  key={keyFn(row)}
                  onClick={() => onRowClick?.(row)}
                  className={`border-b border-gray-50 transition-colors last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-blue-50' : 'hover:bg-gray-50'}`}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={`px-4 py-3 text-gray-700 ${c.className ?? ''}`}>
                      {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
