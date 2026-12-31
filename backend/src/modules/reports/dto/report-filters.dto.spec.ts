import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  SalesReportFilterDto,
  InventoryReportFilterDto,
  AuditReportFilterDto,
  MAX_REPORT_PAGE_LIMIT,
} from './report-filters.dto';
import { StockMovementFilterDto } from '../../inventory/dto/inventory.dto';

describe('Pagination limit caps (AUD-11)', () => {
  it('accepts valid integer limits within MAX_REPORT_PAGE_LIMIT', async () => {
    const dto = plainToInstance(SalesReportFilterDto, { page: '1', limit: '50' });
    expect(await validate(dto)).toHaveLength(0);

    const maxDto = plainToInstance(InventoryReportFilterDto, {
      limit: String(MAX_REPORT_PAGE_LIMIT),
    });
    expect(await validate(maxDto)).toHaveLength(0);
  });

  it('rejects unbounded or oversized report limits', async () => {
    const huge = plainToInstance(SalesReportFilterDto, { limit: '1000000' });
    const hugeErrors = await validate(huge);
    expect(hugeErrors.some((e) => e.property === 'limit')).toBe(true);

    const overMax = plainToInstance(AuditReportFilterDto, {
      limit: String(MAX_REPORT_PAGE_LIMIT + 1),
    });
    const overErrors = await validate(overMax);
    expect(overErrors.some((e) => e.property === 'limit')).toBe(true);
  });

  it('rejects fractional limits and non-positive page numbers', async () => {
    const frac = plainToInstance(SalesReportFilterDto, { limit: '12.5' });
    expect((await validate(frac)).some((e) => e.property === 'limit')).toBe(true);

    const zeroPage = plainToInstance(AuditReportFilterDto, { page: '0' });
    expect((await validate(zeroPage)).some((e) => e.property === 'page')).toBe(true);
  });

  it('rejects unbounded StockMovementFilterDto limits', async () => {
    const dto = plainToInstance(StockMovementFilterDto, { limit: '10000' });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'limit')).toBe(true);
  });
});
