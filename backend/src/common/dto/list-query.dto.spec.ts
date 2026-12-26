import { ValidationPipe } from '@nestjs/common';
import {
  CustomerListQueryDto,
  ProductListQueryDto,
  PurchaseOrderListQueryDto,
  ReceivablesListQueryDto,
  RepairListQueryDto,
  SalesListQueryDto,
  SearchListQueryDto,
  SupplierDocListQueryDto,
  VariantListQueryDto,
  WholesaleListQueryDto,
} from './list-query.dto';

describe('List query DTOs under strict forbidNonWhitelisted ValidationPipe', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  const validateQuery = (metatype: new () => object, value: Record<string, unknown>) =>
    pipe.transform(value, { type: 'query', metatype });

  it('accepts valid filter params across all 10 list-query DTOs', async () => {
    await expect(validateQuery(CustomerListQueryDto, { page: '1', limit: '50', search: 'Tech', type: 'BOTH' })).resolves.toMatchObject({ page: 1, limit: 50, search: 'Tech', type: 'BOTH' });
    await expect(validateQuery(CustomerListQueryDto, { limit: '50', search: '', type: '' })).resolves.toMatchObject({ limit: 50, search: undefined, type: undefined });
    await expect(validateQuery(VariantListQueryDto, { limit: '50', search: 'sku', categoryId: 'c1', warehouseId: 'w1' })).resolves.toMatchObject({ limit: 50, search: 'sku' });
    await expect(validateQuery(ProductListQueryDto, { limit: '20', search: 'phone', categoryId: 'c1', includeInactive: 'true' })).resolves.toMatchObject({ includeInactive: 'true' });
    await expect(validateQuery(PurchaseOrderListQueryDto, { limit: '50', supplierId: 's1', branchId: 'b1', status: 'DRAFT' })).resolves.toMatchObject({ status: 'DRAFT' });
    await expect(validateQuery(SupplierDocListQueryDto, { limit: '50', supplierId: 's1', status: 'OPEN' })).resolves.toMatchObject({ status: 'OPEN' });
    await expect(validateQuery(RepairListQueryDto, { limit: '50', branchId: 'b1', technicianId: 't1', status: 'IN_REPAIR', customerId: 'c1' })).resolves.toMatchObject({ status: 'IN_REPAIR' });
    await expect(validateQuery(SalesListQueryDto, { limit: '50', branchId: 'b1', customerId: 'c1', from: '2026-01-01', to: '2026-12-31' })).resolves.toMatchObject({ from: '2026-01-01' });
    await expect(validateQuery(SearchListQueryDto, { limit: '50', search: 'addis' })).resolves.toMatchObject({ search: 'addis' });
    await expect(validateQuery(WholesaleListQueryDto, { limit: '50', customerId: 'c1', status: 'SENT' })).resolves.toMatchObject({ status: 'SENT' });
    await expect(validateQuery(ReceivablesListQueryDto, { limit: '50', customerId: 'c1' })).resolves.toMatchObject({ customerId: 'c1' });
  });

  it('rejects unknown query params and invalid customer type', async () => {
    await expect(validateQuery(CustomerListQueryDto, { limit: '50', unexpectedParam: 'bad' })).rejects.toThrow();
    await expect(validateQuery(CustomerListQueryDto, { limit: '50', type: 'INVALID' })).rejects.toThrow();
  });
});
