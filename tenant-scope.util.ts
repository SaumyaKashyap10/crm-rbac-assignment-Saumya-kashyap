import { LeadVisibility, Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../types/authenticated-user.interface';

/**
 * Builds a Prisma `where` clause for leads enforcing both:
 * 1) Multi-tenant organisation isolation (derived strictly from server-side identity)
 * 2) Record-level visibility (ASSIGNED_ONLY vs ALL_ORG)
 */
export function buildLeadScopeWhere(
  user: AuthenticatedUser,
  extraWhere?: Prisma.LeadWhereInput,
): Prisma.LeadWhereInput {
  const scope: Prisma.LeadWhereInput = {
    organisationId: user.organisationId,
  };

  if (!user.isOwner && user.leadVisibility === LeadVisibility.ASSIGNED_ONLY) {
    scope.assignedToId = user.id;
  }

  if (!extraWhere) {
    return scope;
  }

  return {
    AND: [scope, extraWhere],
  };
}
