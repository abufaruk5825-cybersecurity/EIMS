import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';

const SENSITIVE_QUERY_KEYS = /^(token|access_token|refresh_token|password|secret|api_key|apikey|key|code|tx_ref)$/i;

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

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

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

    return next.handle().pipe(
      tap(() => {
        const ms = Date.now() - start;
        const statusCode = res?.statusCode ?? 200;
        if (process.env.NODE_ENV === 'production') {
          this.logger.log(
            JSON.stringify({
              level: 'info',
              event: 'http_request',
              requestId,
              method,
              url: safeUrl,
              statusCode,
              durationMs: ms,
            }),
          );
        } else {
          this.logger.log(`${method} ${safeUrl} -> ${statusCode} (${ms}ms) [${requestId}]`);
        }
      }),
    );
  }
}
