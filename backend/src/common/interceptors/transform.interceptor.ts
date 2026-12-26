import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: Record<string, unknown>;
}

@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponse<T>> {
    return next.handle().pipe(
      map((data) => {
        // If the handler already returned the envelope format, pass through
        if (
          data !== null &&
          typeof data === 'object' &&
          'success' in (data as object)
        ) {
          return data as unknown as ApiResponse<T>;
        }

        // Lift paginated { data, meta } payloads so they are not double-wrapped
        if (
          data !== null &&
          typeof data === 'object' &&
          !Array.isArray(data) &&
          'data' in (data as object) &&
          'meta' in (data as object) &&
          Object.keys(data as object).length === 2
        ) {
          const paged = data as unknown as {
            data: T;
            meta: Record<string, unknown>;
          };
          return {
            success: true,
            message: 'Request completed successfully',
            data: paged.data,
            meta: paged.meta,
          };
        }

        return {
          success: true,
          message: 'Request completed successfully',
          data,
        };
      }),
    );
  }
}
