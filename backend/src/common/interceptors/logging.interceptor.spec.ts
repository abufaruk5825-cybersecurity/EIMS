import {
  ExecutionContext,
  CallHandler,
  UnauthorizedException,
} from '@nestjs/common';
import { of, throwError, lastValueFrom } from 'rxjs';
import { LoggingInterceptor, sanitizeLogUrl } from './logging.interceptor';

function createMockContext(method: string, url: string, statusCode = 200, headers: Record<string, string> = {}) {
  const setHeader = jest.fn();
  const ctx = {
    switchToHttp: () => ({
      getRequest: () => ({ method, url, headers }),
      getResponse: () => ({ statusCode, setHeader }),
    }),
  } as unknown as ExecutionContext;
  return { ctx, setHeader };
}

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
      const { ctx, setHeader } = createMockContext('GET', '/api/v1/health?token=abc', 200);
      const interceptor = new LoggingInterceptor();
      const logger = (interceptor as unknown as {
        logger: { log: (m: string) => void; warn: (m: string) => void; error: (m: string) => void };
      }).logger;
      const logSpy = jest.spyOn(logger, 'log').mockImplementation();
      const warnSpy = jest.spyOn(logger, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation();
      const next: CallHandler = { handle: () => of({ status: 'ok' }) };

      await lastValueFrom(interceptor.intercept(ctx, next));

      expect(setHeader).toHaveBeenCalledWith('X-Request-Id', expect.any(String));
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
      const parsed = JSON.parse(logSpy.mock.calls[0][0]);
      expect(parsed.level).toBe('info');
      expect(parsed.event).toBe('http_request');
      expect(parsed.url).toBe('/api/v1/health?token=[REDACTED]');
      expect(parsed.statusCode).toBe(200);
      expect(typeof parsed.durationMs).toBe('number');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('logs 4xx HttpException as JSON warn without swallowing error or duplicating entries', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const { ctx, setHeader } = createMockContext(
        'POST',
        '/api/v1/auth/login?password=supersecret',
        200,
        { 'x-request-id': 'req-401-test', authorization: 'Bearer secret-jwt', cookie: 'eims_refresh=secret' },
      );
      const interceptor = new LoggingInterceptor();
      const logger = (interceptor as unknown as {
        logger: { log: (m: string) => void; warn: (m: string) => void; error: (m: string) => void };
      }).logger;
      const logSpy = jest.spyOn(logger, 'log').mockImplementation();
      const warnSpy = jest.spyOn(logger, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation();
      const originalError = new UnauthorizedException('Invalid credentials');
      const next: CallHandler = { handle: () => throwError(() => originalError) };

      await expect(lastValueFrom(interceptor.intercept(ctx, next))).rejects.toBe(originalError);

      expect(setHeader).toHaveBeenCalledWith('X-Request-Id', 'req-401-test');
      expect(logSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const raw = warnSpy.mock.calls[0][0];
      expect(raw).not.toContain('supersecret');
      expect(raw).not.toContain('secret-jwt');
      expect(raw).not.toContain('eims_refresh');
      const parsed = JSON.parse(raw);
      expect(parsed.level).toBe('warn');
      expect(parsed.event).toBe('http_request');
      expect(parsed.requestId).toBe('req-401-test');
      expect(parsed.statusCode).toBe(401);
      expect(parsed.url).toBe('/api/v1/auth/login?password=[REDACTED]');
      expect(parsed.errorName).toBe('UnauthorizedException');
      expect(typeof parsed.durationMs).toBe('number');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('logs unexpected 500 errors once without leaking secret message details', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const { ctx } = createMockContext('GET', '/api/v1/sales?api_key=leak-me', 200);
      const interceptor = new LoggingInterceptor();
      const logger = (interceptor as unknown as {
        logger: { log: (m: string) => void; warn: (m: string) => void; error: (m: string) => void };
      }).logger;
      const logSpy = jest.spyOn(logger, 'log').mockImplementation();
      const warnSpy = jest.spyOn(logger, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation();
      const originalError = new Error('DATABASE_URL=postgresql://user:superpw@host/db');
      const next: CallHandler = { handle: () => throwError(() => originalError) };

      await expect(lastValueFrom(interceptor.intercept(ctx, next))).rejects.toBe(originalError);

      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const raw = errorSpy.mock.calls[0][0];
      expect(raw).not.toContain('superpw');
      expect(raw).not.toContain('postgresql://');
      expect(raw).not.toContain('leak-me');
      const parsed = JSON.parse(raw);
      expect(parsed.level).toBe('error');
      expect(parsed.event).toBe('http_request');
      expect(parsed.statusCode).toBe(500);
      expect(parsed.errorName).toBe('Error');
      expect(parsed.url).toBe('/api/v1/sales?api_key=[REDACTED]');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('logs error path cleanly in development mode without leaking sensitive query values', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const { ctx } = createMockContext('DELETE', '/api/v1/users/1?secret=topsecret', 200, {
        'x-request-id': 'x'.repeat(100),
      });
      const interceptor = new LoggingInterceptor();
      const logger = (interceptor as unknown as {
        logger: { log: (m: string) => void; warn: (m: string) => void; error: (m: string) => void };
      }).logger;
      const logSpy = jest.spyOn(logger, 'log').mockImplementation();
      const errorSpy = jest.spyOn(logger, 'error').mockImplementation();
      const err = new Error('boom');
      const next: CallHandler = { handle: () => throwError(() => err) };

      await expect(lastValueFrom(interceptor.intercept(ctx, next))).rejects.toBe(err);

      expect(logSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const msg = errorSpy.mock.calls[0][0];
      expect(msg).not.toContain('topsecret');
      expect(msg).toContain('/api/v1/users/1?secret=[REDACTED]');
      expect(msg).toContain('-> 500');
      expect(msg).toContain(`[${'x'.repeat(64)}]`);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
