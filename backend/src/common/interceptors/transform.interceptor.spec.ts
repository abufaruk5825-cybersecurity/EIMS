/**
 * Phase 8 — Area 1: Transform interceptor tests.
 * Verifies the {success, message, data, meta} envelope contract.
 */
import { TransformInterceptor } from './transform.interceptor';
import { of } from 'rxjs';

const mockCtx = {
  switchToHttp: () => ({ getResponse: () => ({ statusCode: 200 }) }),
  getHandler: () => undefined,
  getClass: () => undefined,
} as never;

describe('TransformInterceptor', () => {
  const interceptor = new TransformInterceptor();

  it('wraps a plain data result in the success envelope', (done) => {
    const handler = { handle: () => of({ id: '1', name: 'Test' }) };
    interceptor.intercept(mockCtx, handler).subscribe((result) => {
      expect(result.success).toBe(true);
      expect((result.data as Record<string, string>).id).toBe('1');
      done();
    });
  });

  it('passes through a response that already has the success key', (done) => {
    const preformed = { success: true, message: 'Already wrapped', data: [] };
    const handler = { handle: () => of(preformed) };
    interceptor.intercept(mockCtx, handler).subscribe((result) => {
      // Should not double-wrap
      expect(result.success).toBe(true);
      expect((result as unknown as typeof preformed).message).toBe('Already wrapped');
      done();
    });
  });

  it('wraps null data without throwing', (done) => {
    const handler = { handle: () => of(null) };
    interceptor.intercept(mockCtx, handler).subscribe((result) => {
      expect(result.success).toBe(true);
      done();
    });
  });
});
