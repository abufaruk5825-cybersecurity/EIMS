import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { LoggingInterceptor, sanitizeLogUrl } from './logging.interceptor';

describe('LoggingInterceptor & sanitizeLogUrl (M10)', () => {
  it('redacts sensitive query parameters while preserving non-sensitive params', () => {
    expect(sanitizeLogUrl('/api/v1/store/orders/track?code=TRK-123&page=2')).toBe(
      '/api/v1/store/orders/track?code=[REDACTED]&page=2',
    );
    expect(sanitizeLogUrl('/api/v1/auth/reset?token=secret&password=pw')).toBe(
      '/api/v1/auth/reset?token=[REDACTED]&password=[REDACTED]',
    );
    expect(sanitizeLogUrl('/api/v1/products')).toBe('/api/v1/products');
  });

  it('sets X-Request-Id header and emits structured JSON log in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const setHeader = jest.fn();
      const interceptor = new LoggingInterceptor();
      const logSpy = jest.spyOn((interceptor as unknown as { logger: { log: (m: string) => void } }).logger, 'log').mockImplementation();
      const ctx = {
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', url: '/api/v1/health?token=abc', headers: {} }),
          getResponse: () => ({ statusCode: 200, setHeader }),
        }),
      } as unknown as ExecutionContext;
      const next: CallHandler = { handle: () => of({ status: 'ok' }) };

      await lastValueFrom(interceptor.intercept(ctx, next));

      expect(setHeader).toHaveBeenCalledWith('X-Request-Id', expect.any(String));
      expect(logSpy).toHaveBeenCalledTimes(1);
      const parsed = JSON.parse(logSpy.mock.calls[0][0]);
      expect(parsed.event).toBe('http_request');
      expect(parsed.url).toBe('/api/v1/health?token=[REDACTED]');
      expect(parsed.statusCode).toBe(200);
      expect(typeof parsed.durationMs).toBe('number');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
