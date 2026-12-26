import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

interface PrismaKnownError {
  code: string;
  meta?: { target?: string[] };
}
interface PrismaValidationError {
  name: string;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = uuidv4();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred';
    let errorCode = 'INTERNAL_ERROR';
    let details: unknown[] = [];

    // ── NestJS HTTP exceptions ───────────────────────────────────────────
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse: unknown = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (isObject(exceptionResponse)) {
        const msg = exceptionResponse['message'];
        if (Array.isArray(msg)) {
          details = msg;
          message = 'Validation failed';
        } else if (typeof msg === 'string') {
          message = msg;
        }
      }
      errorCode = this.statusToCode(status);
    } else if (isObject(exception) && typeof exception['code'] === 'string') {
      // ── Prisma known request errors (P2002 unique violation, P2003 FK, P2025 not found) ──
      const maybeKnown = exception as unknown as PrismaKnownError;
      status = HttpStatus.CONFLICT;
      errorCode = 'DATABASE_CONFLICT';

      if (maybeKnown.code === 'P2002') {
        const rawTarget = maybeKnown.meta?.target;
        const target = Array.isArray(rawTarget)
          ? rawTarget.join(', ')
          : typeof rawTarget === 'string'
            ? rawTarget
            : '';
        message = `A record with this ${target || 'value'} already exists`;
        errorCode = 'DUPLICATE_VALUE';
      } else if (maybeKnown.code === 'P2003') {
        status = HttpStatus.BAD_REQUEST;
        message = 'Referenced record does not exist or is in use';
        errorCode = 'FOREIGN_KEY_VIOLATION';
      } else if (maybeKnown.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        message = 'Record not found';
        errorCode = 'NOT_FOUND';
      }
    }

    // ── Prisma validation errors ──────────────────────────────────────────
    if ((exception as unknown as PrismaValidationError)?.name === 'PrismaClientValidationError') {
      status = HttpStatus.BAD_REQUEST;
      message = 'Invalid data provided';
      errorCode = 'VALIDATION_ERROR';
    }

    // ── Log unexpected server errors ─────────────────────────────────────
    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} → ${status} [${requestId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      success: false,
      message,
      error: {
        code: errorCode,
        details,
      },
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId,
    });
  }

  private statusToCode(status: number): string {
    const map: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_ERROR',
    };
    return map[status] || 'HTTP_ERROR';
  }
}
