import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';

export function POSPage() {
  return (
    <div>
      <PageHeader title="Retail POS" subtitle="Point of Sale — process retail sales at the counter" />
      <div className="rounded-xl border border-gray-200 bg-white p-6">
        <div className="mb-4 rounded-lg bg-blue-50 p-4 text-sm text-blue-800">
          <strong>Backend API is ready.</strong> The retail POS full two-panel interface (product search + cart + payment) is built as a Phase 3 UI mockup and requires frontend wiring to the <code>/api/v1/sales</code> endpoint.
        </div>
        <p className="mb-4 text-sm text-gray-600">The POS workflow is:</p>
        <ol className="mb-5 list-decimal pl-5 text-sm text-gray-700 space-y-1">
          <li>Search product by name, SKU, or barcode scan</li>
          <li>Add items to cart with quantity and optional discount</li>
          <li>Select customer (or proceed as walk-in)</li>
          <li>Record payment method and amount</li>
          <li>System validates stock, commits sale atomically, prints receipt</li>
        </ol>
        <p className="mb-4 text-sm text-gray-600">You can test the POS API directly:</p>
        <a href="http://localhost:3000/api/docs#/sales/SalesController_create" target="_blank" rel="noopener noreferrer">
          <Button>Open POS API in Swagger →</Button>
        </a>
      </div>
    </div>
  );
}
