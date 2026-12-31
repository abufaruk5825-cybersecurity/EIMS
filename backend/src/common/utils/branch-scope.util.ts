import { ForbiddenException } from '@nestjs/common';
import { UserPayload } from '../types/user-payload.type';

/**
 * Shared, fail-closed branch-level authorization helpers.
 *
 * Rules:
 * - Global-scope roles (`actor.isGlobalScope === true`) may access all branches.
 * - Non-global users may ONLY access branches present in `actor.assignedBranchIds`.
 * - A non-global user with missing or empty `assignedBranchIds` is denied access.
 * - Callers MUST check actual database record ownership (e.g. `sale.branchId`,
 *   `warehouse.branchId`), never just a client-supplied filter parameter.
 */

export function hasGlobalBranchScope(actor?: UserPayload): boolean {
  return Boolean(actor?.isGlobalScope);
}

export function getAuthorizedBranchIds(actor: UserPayload): string[] {
  if (actor.isGlobalScope) {
    return [];
  }
  const ids = Array.isArray(actor.assignedBranchIds)
    ? actor.assignedBranchIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  if (ids.length === 0) {
    throw new ForbiddenException(
      'No branch is assigned to your account. Contact an administrator.',
    );
  }
  return ids;
}

/**
 * Asserts that `actor` may access a specific branch ID (from a DB record or write payload).
 * Fails closed if a non-global user has no assigned branches or if `branchId` is missing.
 */
export function assertBranchAccess(
  actor: UserPayload | undefined,
  branchId: string | null | undefined,
  resourceLabel = 'record',
): void {
  if (!actor || actor.isGlobalScope) return;
  const allowed = getAuthorizedBranchIds(actor);
  if (!branchId || !allowed.includes(branchId)) {
    throw new ForbiddenException(
      `You do not have access to this ${resourceLabel} outside your assigned branch.`,
    );
  }
}

/**
 * Returns a branch-ID scope for list/query endpoints:
 * - `undefined` means unrestricted (global-scope actor with no requested filter).
 * - `[requestedBranchId]` when a specific allowed branch is requested.
 * - `actor.assignedBranchIds` when a non-global actor omits `requestedBranchId`.
 */
export function resolveScopedBranchIds(
  actor: UserPayload | undefined,
  requestedBranchId?: string,
): string[] | undefined {
  if (!actor || actor.isGlobalScope) {
    return requestedBranchId ? [requestedBranchId] : undefined;
  }
  const allowed = getAuthorizedBranchIds(actor);
  if (requestedBranchId) {
    if (!allowed.includes(requestedBranchId)) {
      throw new ForbiddenException(
        'You do not have access to records outside your assigned branch.',
      );
    }
    return [requestedBranchId];
  }
  return allowed;
}

/**
 * Prisma `where` fragment for models with a direct `branchId` column.
 */
export function branchIdWhere(
  actor: UserPayload | undefined,
  requestedBranchId?: string,
): { branchId?: string | { in: string[] } } {
  const scoped = resolveScopedBranchIds(actor, requestedBranchId);
  if (!scoped) return {};
  return scoped.length === 1 ? { branchId: scoped[0] } : { branchId: { in: scoped } };
}
