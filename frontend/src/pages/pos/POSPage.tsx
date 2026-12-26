import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsService, CatalogVariant } from '../../services/products.service';
import { branchesService } from '../../services/branches.service';
import { customersService } from '../../services/customers.service';
import { salesService, Sale } from '../../services/sales.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { ProductImage } from '../../components/ui/ProductImage';
import { printSaleReceipt } from '../../utils/receiptPrint';
import { SupportedCurrency, formatCurrency } from '../../utils/currency';

interface CartLine {
  variant: CatalogVariant;
  quantity: number;
  discountPct: number;
}

interface PaymentLine {
  id: number;
  method: string;
  amount: string;
  reference: string;
}

const PAYMENT_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'];
const STANDARD_DISCOUNT_CAP = 10;

function formatAttributes(attrs?: Record<string, unknown>): string {
  if (!attrs || typeof attrs !== 'object') return '';
  return Object.entries(attrs)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}

function VariantThumb({ variant }: { variant: CatalogVariant }) {
  return (
    <ProductImage
      src={variant.imageUrl || variant.product.imageUrl}
      alt={`${variant.product.name} ${variant.sku}`}
      size="md"
    />
  );
}

export function POSPage() {
  const qc = useQueryClient();
  const canProducts = useAuthStore((s) => s.hasPermission('products:read'));
  const canWholesale = useAuthStore((s) => s.hasPermission('wholesale:read'));
  const canDiscountOverride = useAuthStore((s) =>
    s.hasPermission('sales:discount-override') || s.hasPermission('*'),
  );
  const maxDiscountPct = canDiscountOverride ? 100 : STANDARD_DISCOUNT_CAP;

  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [currency, setCurrency] = useState<SupportedCurrency>('ETB');
  const [customerId, setCustomerId] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payments, setPayments] = useState<PaymentLine[]>([
    { id: 1, method: 'CASH', amount: '', reference: '' },
  ]);
  const [nextPayId, setNextPayId] = useState(2);
  const [showConfirm, setShowConfirm] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: branchesData } = useQuery({
    queryKey: ['branches'],
    queryFn: branchesService.getBranches,
  });
  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
  });
  const { data: customersData } = useQuery({
    queryKey: ['customers-pos'],
    queryFn: () => customersService.getAll({ limit: 100 }),
  });

  const branches = branchesData?.data ?? [];
  const warehouses = warehousesData?.data ?? [];
  const customers = customersData?.data ?? [];

  const activeBranchId = branchId || branches[0]?.id || '';
  const activeWarehouseId =
    warehouseId ||
    warehouses.find((w) => w.branch.id === activeBranchId)?.id ||
    warehouses[0]?.id ||
    '';

  const { data: variantsData, isLoading, error: catalogError } = useQuery({
    queryKey: ['pos-variants', search, activeWarehouseId],
    queryFn: () =>
      productsService.getVariants({
        search: search || undefined,
        warehouseId: activeWarehouseId || undefined,
        limit: 60,
      }),
  });

  const variants = variantsData?.data ?? [];

  const availableOf = (v: CatalogVariant): number | null => {
    if (v.availableStock === undefined) return null;
    const n = parseFloat(v.availableStock);
    return Number.isFinite(n) ? n : null;
  };

  const addToCart = (variant: CatalogVariant) => {
    const avail = availableOf(variant);
    if (avail !== null && avail <= 0) {
      setErrorMsg(`${variant.product.name} (${variant.sku}) is out of stock in the selected warehouse.`);
      return;
    }
    if (variant.priceCurrency && variant.priceCurrency !== currency) {
      setErrorMsg(
        `${variant.sku} is priced in ${variant.priceCurrency}, while the current sale currency is ${currency}. Switch the sale currency to ${variant.priceCurrency} before adding.`,
      );
      return;
    }

    setCompletedSale(null);
    setErrorMsg(null);
    setCart((prev) => {
      const existing = prev.find((l) => l.variant.id === variant.id);
      if (existing) {
        if (avail !== null && existing.quantity + 1 > avail) {
          setErrorMsg(`Only ${avail} unit(s) available for ${variant.sku}.`);
          return prev;
        }
        return prev.map((l) =>
          l.variant.id === variant.id ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [...prev, { variant, quantity: 1, discountPct: 0 }];
    });
  };

  const updateQty = (variantId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((l) => l.variant.id !== variantId));
      return;
    }
    const line = cart.find((l) => l.variant.id === variantId);
    const avail = line ? availableOf(line.variant) : null;
    if (avail !== null && qty > avail) {
      setErrorMsg(`Requested quantity (${qty}) exceeds available stock (${avail}) for ${line?.variant.sku}.`);
    } else {
      setErrorMsg(null);
    }
    setCart((prev) =>
      prev.map((l) => (l.variant.id === variantId ? { ...l, quantity: qty } : l)),
    );
  };

  const updateDiscount = (variantId: string, disc: number) => {
    const safe = Math.min(maxDiscountPct, Math.max(0, Number.isFinite(disc) ? disc : 0));
    setCart((prev) =>
      prev.map((l) => (l.variant.id === variantId ? { ...l, discountPct: safe } : l)),
    );
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let discount = 0;
    for (const l of cart) {
      const lineSub = l.quantity * parseFloat(String(l.variant.retailPrice));
      const lineDisc = lineSub * (l.discountPct / 100);
      subtotal += lineSub;
      discount += lineDisc;
    }
    const total = Math.max(0, subtotal - discount);
    return { subtotal, discount, total };
  }, [cart]);

  // Keep payment math live; blank single payment defaults to exact total for fast checkout
  const effectivePayments = useMemo(() => {
    if (payments.length === 1 && payments[0].amount.trim() === '') {
      return [{ ...payments[0], numericAmount: totals.total }];
    }
    return payments.map((p) => {
      const n = parseFloat(p.amount);
      return { ...p, numericAmount: Number.isFinite(n) && n >= 0 ? n : 0 };
    });
  }, [payments, totals.total]);

  const paidTotal = effectivePayments.reduce((s, p) => s + p.numericAmount, 0);
  const balanceDue = Math.max(0, totals.total - paidTotal);
  const changeDue = Math.max(0, paidTotal - totals.total);

  const stockIssues = useMemo(() => {
    const issues: string[] = [];
    for (const line of cart) {
      const avail = availableOf(line.variant);
      if (avail !== null && line.quantity > avail) {
        issues.push(`${line.variant.sku}: need ${line.quantity}, available ${avail}`);
      }
    }
    return issues;
  }, [cart]);

  const checkoutMutation = useMutation({
    mutationFn: () =>
      salesService.createSale({
        branchId: activeBranchId,
        warehouseId: activeWarehouseId,
        currency,
        customerId: customerId || undefined,
        items: cart.map((l) => ({
          variantId: l.variant.id,
          quantity: l.quantity.toFixed(4),
          discountPct: l.discountPct > 0 ? l.discountPct.toFixed(2) : undefined,
        })),
        payments: effectivePayments.map((p) => ({
          method: p.method,
          amount: p.numericAmount.toFixed(4),
          currency,
          reference: p.reference.trim() || undefined,
        })),
      }),
    onSuccess: (res) => {
      setShowConfirm(false);
      setCompletedSale(res.data);
      setCart([]);
      setPayments([{ id: 1, method: 'CASH', amount: '', reference: '' }]);
      setNextPayId(2);
      setErrorMsg(null);
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['inventory-movements'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => {
      setShowConfirm(false);
      setErrorMsg(err.message);
    },
  });

  const handleOpenConfirm = () => {
    if (cart.length === 0) {
      setErrorMsg('Add at least one product to the cart before checking out.');
      return;
    }
    if (!activeBranchId || !activeWarehouseId) {
      setErrorMsg('Select both a branch and a warehouse.');
      return;
    }
    if (stockIssues.length > 0) {
      setErrorMsg(`Insufficient stock: ${stockIssues.join('; ')}`);
      return;
    }
    for (const line of cart) {
      if (!Number.isInteger(line.quantity) || line.quantity < 1) {
        setErrorMsg(`Quantity for ${line.variant.sku} must be a whole number of at least 1.`);
        return;
      }
      if (line.discountPct < 0 || line.discountPct > maxDiscountPct) {
        setErrorMsg(
          `Discount for ${line.variant.sku} cannot exceed ${maxDiscountPct}% for your role.`,
        );
        return;
      }
    }
    for (const p of effectivePayments) {
      if (p.numericAmount <= 0) {
        setErrorMsg('Each payment line must have an amount greater than 0.');
        return;
      }
      if (p.method !== 'CASH' && !p.reference.trim()) {
        setErrorMsg(`Enter a payment reference for ${p.method.replace(/_/g, ' ')}.`);
        return;
      }
    }
    if (paidTotal + 0.0001 < totals.total) {
      setErrorMsg(
        `Payment total (${formatCurrency(paidTotal, currency)}) is less than sale total (${formatCurrency(totals.total, currency)}).`,
      );
      return;
    }
    setErrorMsg(null);
    setShowConfirm(true);
  };

  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const activeWarehouse = warehouses.find((w) => w.id === activeWarehouseId);
  const activeCustomer = customers.find((c) => c.id === customerId);

  const canReviewSale =
    cart.length > 0 &&
    stockIssues.length === 0 &&
    !!activeBranchId &&
    !!activeWarehouseId &&
    !checkoutMutation.isPending;

  return (
    <div>
      <PageHeader
        title="Retail POS"
        subtitle="Direct retail sales — live stock checks, split payments, and instant printable receipts"
        action={
          canWholesale ? (
            <Link
              to="/app/wholesale"
              className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              Bulk / Wholesale Orders →
            </Link>
          ) : undefined
        }
      />

      {completedSale && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <div>
            Sale finalized — Receipt{' '}
            <strong className="font-mono">{completedSale.receiptNumber}</strong> for{' '}
            <strong>{formatCurrency(completedSale.total, completedSale.currency)}</strong>. Stock deducted automatically.
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!printSaleReceipt(completedSale)) {
                  setErrorMsg('Allow pop-ups in your browser to print or save the PDF receipt.');
                }
              }}
            >
              Print / PDF Receipt
            </Button>
            <button
              onClick={() => setCompletedSale(null)}
              className="text-xs font-semibold text-green-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {(errorMsg || catalogError) && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMsg || `Failed to load catalog: ${catalogError?.message}`}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Product picker */}
        <div className="lg:col-span-7">
          <div className="mb-3 flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, SKU, or scan barcode…"
              className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            {isLoading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-gray-100" />
                ))}
              </div>
            ) : variants.length === 0 ? (
              <div className="flex flex-col items-center py-10 text-center">
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-lg">
                  📦
                </div>
                <div className="text-sm font-semibold text-gray-800">No active product variants</div>
                <p className="mt-1 max-w-sm text-sm text-gray-500">
                  {search
                    ? 'No variants match your search term. Clear the search or add a new variant.'
                    : 'Add products and variants in the Catalog before processing retail sales.'}
                </p>
                {canProducts && (
                  <Link
                    to="/app/products"
                    className="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    + Add Product
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {variants.map((v) => {
                  const avail = availableOf(v);
                  const outOfStock = avail !== null && avail <= 0;
                  const lowStock = avail !== null && avail > 0 && avail <= v.reorderPoint;
                  const attrsText = formatAttributes(v.attributes);
                  const primaryBarcode =
                    v.barcodes?.find((b) => b.isPrimary)?.barcode ?? v.barcodes?.[0]?.barcode;

                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(v)}
                      className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                        outOfStock
                          ? 'cursor-not-allowed border-gray-200 bg-gray-50 opacity-65'
                          : 'border-gray-200 hover:border-blue-400 hover:bg-blue-50/40'
                      }`}
                    >
                      <VariantThumb variant={v} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-gray-900">
                              {v.product.name}
                            </div>
                            <div className="font-mono text-[11px] text-gray-500">
                              {v.sku}
                              {v.unitOfMeasure ? ` · ${v.unitOfMeasure}` : ''}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-sm font-bold text-blue-700">
                              {formatCurrency(v.retailPrice, v.priceCurrency)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-1 truncate text-[11px] text-gray-500">
                          {v.product.brand.name}
                          {attrsText ? ` · ${attrsText}` : ''}
                        </div>
                        {primaryBarcode && (
                          <div className="truncate font-mono text-[10px] text-gray-400">
                            Barcode: {primaryBarcode}
                          </div>
                        )}
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          {avail === null ? (
                            <Badge label="Select warehouse" color="gray" />
                          ) : outOfStock ? (
                            <Badge label="Out of stock" color="red" />
                          ) : lowStock ? (
                            <Badge label={`Low stock: ${avail}`} color="amber" />
                          ) : (
                            <Badge label={`In stock: ${avail}`} color="green" />
                          )}
                          {!outOfStock && (
                            <span className="text-[11px] font-semibold text-blue-600">+ Add</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Cart & Checkout */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900">Current Sale</h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-medium text-red-500 hover:underline"
                >
                  Clear cart
                </button>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <select
                value={currency}
                onChange={(e) => {
                  const next = e.target.value as SupportedCurrency;
                  if (cart.length > 0 && next !== currency) {
                    setErrorMsg('Clear the cart before changing the sale currency so USD and ETB items are never mixed.');
                    return;
                  }
                  setErrorMsg(null);
                  setCurrency(next);
                }}
                aria-label="Sale currency"
                className="col-span-2 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-900 outline-none focus:border-blue-500"
              >
                <option value="ETB">Sale Currency: ETB (Ethiopian Birr)</option>
                <option value="USD">Sale Currency: USD (US Dollar)</option>
              </select>
              <select
                value={activeBranchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setWarehouseId('');
                }}
                className="rounded-lg border border-gray-300 px-2.5 py-2 text-xs outline-none focus:border-blue-500"
              >
                <option value="">Branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={activeWarehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="rounded-lg border border-gray-300 px-2.5 py-2 text-xs outline-none focus:border-blue-500"
              >
                <option value="">Warehouse</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-2">
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-2.5 py-2 text-xs outline-none focus:border-blue-500"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Cart items */}
            <div className="mt-4 max-h-64 divide-y divide-gray-100 overflow-y-auto border-y border-gray-100">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400">
                  Select products on the left to add them to the cart.
                </div>
              ) : (
                cart.map((line) => {
                  const unit = parseFloat(String(line.variant.retailPrice));
                  const lineSub = line.quantity * unit;
                  const lineDisc = lineSub * (line.discountPct / 100);
                  const lineTotal = lineSub - lineDisc;
                  const avail = availableOf(line.variant);
                  const overStock = avail !== null && line.quantity > avail;

                  return (
                    <div
                      key={line.variant.id}
                      className={`py-2.5 text-xs ${overStock ? 'rounded bg-red-50/60 px-2' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-gray-900">
                            {line.variant.product.name}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            ${unit.toFixed(2)} · {line.variant.sku}
                            {avail !== null ? ` · Avail: ${avail}` : ''}
                          </div>
                          {overStock && (
                            <div className="mt-0.5 text-[11px] font-semibold text-red-600">
                              Insufficient stock (max {avail})
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => updateQty(line.variant.id, 0)}
                          className="text-red-400 hover:text-red-600"
                          aria-label="Remove item"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQty(line.variant.id, line.quantity - 1)}
                            className="h-6 w-6 rounded border border-gray-300 bg-gray-50 font-bold text-gray-700 hover:bg-gray-100"
                            aria-label="Decrease quantity"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={line.quantity}
                            onChange={(e) =>
                              updateQty(line.variant.id, parseInt(e.target.value, 10) || 0)
                            }
                            className="w-12 rounded border border-gray-300 px-1 py-0.5 text-center outline-none focus:border-blue-500"
                            title="Quantity"
                          />
                          <button
                            type="button"
                            onClick={() => updateQty(line.variant.id, line.quantity + 1)}
                            className="h-6 w-6 rounded border border-gray-300 bg-gray-50 font-bold text-gray-700 hover:bg-gray-100"
                            aria-label="Increase quantity"
                          >
                            +
                          </button>
                        </div>

                        <label className="flex items-center gap-1 text-[11px] text-gray-500">
                          <span>Disc%</span>
                          <input
                            type="number"
                            min="0"
                            max={maxDiscountPct}
                            step="1"
                            value={line.discountPct}
                            onChange={(e) =>
                              updateDiscount(line.variant.id, parseFloat(e.target.value))
                            }
                            className="w-12 rounded border border-gray-300 px-1 py-0.5 text-center outline-none focus:border-blue-500"
                            title={`Max ${maxDiscountPct}% discount for your role`}
                          />
                        </label>

                        <div className="w-24 text-right font-semibold text-gray-900">
                          {formatCurrency(lineTotal, currency)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {!canDiscountOverride && cart.length > 0 && (
              <p className="mt-2 text-[11px] text-gray-400">
                Discounts above {STANDARD_DISCOUNT_CAP}% require the{' '}
                <span className="font-mono">sales:discount-override</span> permission.
              </p>
            )}

            {/* Totals */}
            <div className="mt-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-gray-500">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-gray-500">
                <span>Discount</span>
                <span>−{formatCurrency(totals.discount, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-gray-100 pt-2 text-base font-bold text-gray-900">
                <span>Total</span>
                <span className="text-blue-700">{formatCurrency(totals.total, currency)}</span>
              </div>
            </div>

            {/* Multiple / Split Payments */}
            <div className="mt-4 space-y-2 border-t border-gray-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-700">Payments</span>
                <button
                  type="button"
                  onClick={() => {
                    const remaining = balanceDue > 0 ? balanceDue.toFixed(2) : '';
                    setPayments((prev) => [
                      ...prev.map((p, idx) =>
                        idx === 0 && prev.length === 1 && p.amount.trim() === ''
                          ? { ...p, amount: totals.total.toFixed(2) }
                          : p,
                      ),
                      { id: nextPayId, method: 'CARD', amount: remaining, reference: '' },
                    ]);
                    setNextPayId((n) => n + 1);
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  + Split payment
                </button>
              </div>

              {payments.map((p, idx) => (
                <div key={p.id} className="space-y-1.5 rounded-lg border border-gray-200 bg-gray-50/50 p-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={p.method}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((x) => (x.id === p.id ? { ...x, method: e.target.value } : x)),
                        )
                      }
                      className="flex-1 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-blue-500"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={p.amount}
                      placeholder={payments.length === 1 ? totals.total.toFixed(2) : '0.00'}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((x) => (x.id === p.id ? { ...x, amount: e.target.value } : x)),
                        )
                      }
                      className="w-24 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-right text-xs outline-none focus:border-blue-500"
                    />
                    {payments.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPayments((prev) => prev.filter((x) => x.id !== p.id))
                        }
                        aria-label={`Remove payment ${idx + 1}`}
                        className="text-xs text-red-500 hover:text-red-700"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <input
                    value={p.reference}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, reference: e.target.value } : x)),
                      )
                    }
                    placeholder={
                      p.method === 'CASH'
                        ? 'Reference (optional)'
                        : `${p.method.replace(/_/g, ' ')} reference *`
                    }
                    className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-blue-500"
                  />
                </div>
              ))}

              {cart.length > 0 && (
                <div className="flex justify-between px-1 text-xs">
                  <span className="text-gray-500">
                    Paid: <strong className="text-gray-800">{formatCurrency(paidTotal, currency)}</strong>
                  </span>
                  {balanceDue > 0 ? (
                    <span className="font-semibold text-red-600">
                      Balance due: {formatCurrency(balanceDue, currency)}
                    </span>
                  ) : (
                    <span className="font-semibold text-green-700">
                      Change: {formatCurrency(changeDue, currency)}
                    </span>
                  )}
                </div>
              )}

              {(!activeBranchId || !activeWarehouseId) && (
                <p className="text-[11px] text-amber-600">
                  Create a branch and warehouse first to complete sales.
                </p>
              )}

              <Button
                className="w-full justify-center py-2.5"
                disabled={!canReviewSale}
                loading={checkoutMutation.isPending}
                onClick={handleOpenConfirm}
              >
                Review &amp; Finalize Sale · ${totals.total.toFixed(2)}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal before finalizing sale */}
      <Modal
        open={showConfirm}
        title="Confirm Retail Sale"
        onClose={() => setShowConfirm(false)}
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
            <div>Branch: <strong className="text-gray-900">{activeBranch?.name ?? '—'}</strong></div>
            <div>Warehouse: <strong className="text-gray-900">{activeWarehouse?.name ?? '—'}</strong></div>
            <div>Customer: <strong className="text-gray-900">{activeCustomer?.name ?? 'Walk-in Customer'}</strong></div>
          </div>

          <div className="max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
            {cart.map((l) => {
              const lineTotal =
                l.quantity * parseFloat(String(l.variant.retailPrice)) * (1 - l.discountPct / 100);
              return (
                <div key={l.variant.id} className="flex justify-between px-3 py-2 text-xs">
                  <span>
                    <strong>{l.quantity}×</strong> {l.variant.product.name} ({l.variant.sku})
                    {l.discountPct > 0 ? ` · −${l.discountPct}%` : ''}
                  </span>
                  <span className="font-semibold">{formatCurrency(lineTotal, currency)}</span>
                </div>
              );
            })}
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-gray-500">
              <span>Subtotal</span><span>{formatCurrency(totals.subtotal, currency)}</span>
            </div>
            <div className="flex justify-between text-gray-500">
              <span>Discount</span><span>−{formatCurrency(totals.discount, currency)}</span>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-1.5 text-sm font-bold text-blue-700">
              <span>Total</span><span>{formatCurrency(totals.total, currency)}</span>
            </div>
            <div className="pt-1 text-gray-500">
              Payments:{' '}
              {effectivePayments
                .map(
                  (p) =>
                    `${p.method.replace(/_/g, ' ')} ${formatCurrency(p.numericAmount, currency)}${p.reference ? ` (${p.reference})` : ''}`,
                )
                .join(' + ')}
            </div>
            {changeDue > 0 && (
              <div className="font-semibold text-green-700">
                Change due: {formatCurrency(changeDue, currency)}
              </div>
            )}
          </div>

          <p className="text-[11px] text-gray-500">
            Finalizing will atomically commit payment, generate a receipt, and deduct stock from{' '}
            <strong>{activeWarehouse?.name}</strong>.
          </p>

          <div className="flex justify-end gap-3 pt-1">
            <Button variant="secondary" onClick={() => setShowConfirm(false)}>
              Back
            </Button>
            <Button
              loading={checkoutMutation.isPending}
              onClick={() => checkoutMutation.mutate()}
            >
              Confirm &amp; Complete Sale
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
