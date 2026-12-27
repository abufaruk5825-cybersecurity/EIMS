import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpException,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';

const SENSITIVE_QUERY_KEYS =
  /^(token|access_token|refresh_token|password|secret|api_key|apikey|key|code|tx_ref)$/i;

/**
 * Redacts potentially sensitive query parameters before writing request URLs to logs.
 */
export function sanitizeLogUrl(rawUrl: string): string {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return rawUrl;
  const path = rawUrl.slice(0, qIndex);
  const query = rawUrl.slice(qIndex + 1);
  const redacted = query
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq === -1) return pair;
      const k = pair.slice(0, eq);
      return SENSITIVE_QUERY_KEYS.test(k) ? `${k}=[REDACTED]` : pair;
    })
    .join('&');
  return redacted ? `${path}?${redacted}` : path;
}

function resolveErrorStatus(err: unknown): number {
  if (err instanceof HttpException) {
    return err.getStatus();
  }
  if (typeof err === 'object' && err !== null) {
    const rec = err as Record<string, unknown>;
    const candidate = rec['status'] ?? rec['statusCode'];
    if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) {
      return candidate;
    }
    if (rec['code'] === 'P2002') return 409;
    if (rec['code'] === 'P2003') return 400;
    if (rec['code'] === 'P2025') return 404;
    if (rec['name'] === 'PrismaClientValidationError') return 400;
  }
  return 500;
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  private writeLog(
    requestId: string,
    method: string,
    safeUrl: string,
    statusCode: number,
    durationMs: number,
    errorName?: string,
  ): void {
    const level: 'info' | 'warn' | 'error' =
      statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

    if (process.env.NODE_ENV === 'production') {
      const payload: Record<string, unknown> = {
        level,
        event: 'http_request',
        requestId,
        method,
        url: safeUrl,
        statusCode,
        durationMs,
      };
      if (errorName) {
        payload.errorName = errorName;
      }
      const line = JSON.stringify(payload);
      if (level === 'error') {
        this.logger.error(line);
      } else if (level === 'warn') {
        this.logger.warn(line);
      } else {
        this.logger.log(line);
      }
      return;
    }

    const suffix = errorName ? ` error=${errorName}` : '';
    const line = `${method} ${safeUrl} -> ${statusCode} (${durationMs}ms) [${requestId}]${suffix}`;
    if (level === 'error') {
      this.logger.error(line);
    } else if (level === 'warn') {
      this.logger.warn(line);
    } else {
      this.logger.log(line);
    }
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const { method, url } = req;
    const start = Date.now();

    const incomingId = req.headers?.['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim()
        ? incomingId.trim().slice(0, 64)
        : randomUUID();
    if (typeof res?.setHeader === 'function') {
      res.setHeader('X-Request-Id', requestId);
    }

    const safeUrl = sanitizeLogUrl(url);
    let logged = false;

    return next.handle().pipe(
      tap({
        next: () => {
          if (logged) return;
          logged = true;
          const ms = Date.now() - start;
          const statusCode = res?.statusCode ?? 200;
          this.writeLog(requestId, method, safeUrl, statusCode, ms);
        },
        error: (err: unknown) => {
          if (logged) return;
          logged = true;
          const ms = Date.now() - start;
          const statusCode = resolveErrorStatus(err);
          const errorName = err instanceof Error ? err.name : undefined;
          this.writeLog(requestId, method, safeUrl, statusCode, ms, errorName);
        },
      }),
    );
  }
}
