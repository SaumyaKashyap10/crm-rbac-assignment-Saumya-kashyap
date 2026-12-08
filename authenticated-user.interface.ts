import { LeadVisibility } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  phone: string | null;
  isActive: boolean;
  isOwner: boolean;
  organisationId: string;
  organisationName: string;
  roleId: string | null;
  roleName: string | null;
  leadVisibility: LeadVisibility;
  permissions: string[];
}
