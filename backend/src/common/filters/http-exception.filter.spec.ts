/**
 * Phase 8 — Area 1: Integration-level tests for the global exception filter.
 * Verifies correct HTTP status codes, structured error envelopes, Prisma
 * error mapping (P2002 → 409 DUPLICATE_VALUE, P2025 → 404 NOT_FOUND),
 * and that stack traces are never leaked in the response body.
 */
import { HttpExceptionFilter } from './http-exception.filter';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ArgumentsHost } from '@nestjs/common';

const makeHost = (statusSpy: jest.Mock, jsonSpy: jest.Mock): ArgumentsHost =>
  ({
    switchToHttp: () => ({
      getResponse: () => ({
        status: statusSpy,
        json: jsonSpy,
      }),
      getRequest: () => ({
        method: 'POST',
        url: '/api/v1/test',
        headers: {},
        ip: '127.0.0.1',
      }),
    }),
  }) as unknown as ArgumentsHost;

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let statusMock: jest.Mock;
  let jsonMock: jest.Mock;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    jsonMock = jest.fn();
    statusMock = jest.fn().mockReturnValue({ json: jsonMock });
  });

  it('maps a plain HttpException to the correct status', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch(new HttpException('Not found', HttpStatus.NOT_FOUND), host);
    expect(statusMock).toHaveBeenCalledWith(404);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect(body.success).toBe(false);
    expect(body.error).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('maps a 422 validation HttpException to structured details', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch(
      new HttpException({ message: ['sku is required', 'name is required'], error: 'Validation failed' }, 422),
      host,
    );
    expect(statusMock).toHaveBeenCalledWith(422);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect(body.message).toBe('Validation failed');
    expect((body.error as Record<string, unknown[]>).details).toHaveLength(2);
  });

  it('maps Prisma P2002 unique violation to 409 DUPLICATE_VALUE', () => {
    const host = makeHost(statusMock, jsonMock);
    const prismaErr = { code: 'P2002', meta: { target: ['email'] } };
    filter.catch(prismaErr, host);
    expect(statusMock).toHaveBeenCalledWith(409);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect((body.error as Record<string, string>).code).toBe('DUPLICATE_VALUE');
    expect((body.message as string).toLowerCase()).toContain('email');
  });

  it('maps Prisma P2025 record-not-found to 404', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch({ code: 'P2025' }, host);
    expect(statusMock).toHaveBeenCalledWith(404);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect((body.error as Record<string, string>).code).toBe('NOT_FOUND');
  });

  it('maps Prisma P2003 foreign-key violation to 400 with a clear message', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch({ code: 'P2003' }, host);
    expect(statusMock).toHaveBeenCalledWith(400);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect((body.error as Record<string, string>).code).toBe('FOREIGN_KEY_VIOLATION');
    expect(body.message).not.toBe('An unexpected error occurred');
  });

  it('handles P2002 when meta.target is a string instead of an array', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch({ code: 'P2002', meta: { target: 'users_email_key' } }, host);
    expect(statusMock).toHaveBeenCalledWith(409);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect(body.message).toContain('users_email_key');
  });

  it('maps PrismaClientValidationError to 400', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch({ name: 'PrismaClientValidationError' }, host);
    expect(statusMock).toHaveBeenCalledWith(400);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect((body.error as Record<string, string>).code).toBe('VALIDATION_ERROR');
  });

  it('never exposes stack traces in the response body for 500 errors', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch(new Error('Internal crash'), host);
    expect(statusMock).toHaveBeenCalledWith(500);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    const bodyStr = JSON.stringify(body);
    expect(bodyStr).not.toContain('at Object');
    expect(bodyStr).not.toContain('.ts:');
  });

  it('always includes requestId and timestamp in every error response', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch(new HttpException('Bad', 400), host);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect(typeof body.requestId).toBe('string');
    expect((body.requestId as string).length).toBeGreaterThan(10);
    expect(typeof body.timestamp).toBe('string');
  });

  it('maps 401 to UNAUTHORIZED code', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch(new HttpException('Unauthorized', 401), host);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect((body.error as Record<string, string>).code).toBe('UNAUTHORIZED');
  });

  it('maps 403 to FORBIDDEN code', () => {
    const host = makeHost(statusMock, jsonMock);
    filter.catch(new HttpException('Forbidden', 403), host);
    const body = jsonMock.mock.calls[0][0] as Record<string, unknown>;
    expect((body.error as Record<string, string>).code).toBe('FORBIDDEN');
  });
});
