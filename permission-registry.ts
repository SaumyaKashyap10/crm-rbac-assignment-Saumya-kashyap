import { PermissionGroup } from '@prisma/client';

export interface PermissionDefinition {
  key: PermissionKey;
  group: PermissionGroup;
  label: string;
  description: string;
  ownerOnly: boolean;
}

export const PERMISSION_KEYS = {
  LEADS_VIEW: 'leads.view',
  LEADS_CREATE: 'leads.create',
  LEADS_EDIT: 'leads.edit',
  LEADS_DELETE: 'leads.delete',
  LEADS_ASSIGN: 'leads.assign',
  LEADS_EXPORT: 'leads.export',

  TEAM_VIEW: 'team.view',
  TEAM_CREATE: 'team.create',
  TEAM_EDIT: 'team.edit',
  TEAM_DELETE: 'team.delete',
  TEAM_ASSIGN_ROLES: 'team.assign_roles',

  ROLES_VIEW: 'roles.view',
  ROLES_CREATE: 'roles.create',
  ROLES_EDIT: 'roles.edit',
  ROLES_DELETE: 'roles.delete',
  ROLES_ASSIGN: 'roles.assign',

  ORGANISATION_VIEW: 'organisation.view',
  ORGANISATION_UPDATE: 'organisation.update',
} as const;

export type PermissionKey =
  (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

export const PERMISSION_REGISTRY: readonly PermissionDefinition[] = [
  // Group A: Lead Permissions
  {
    key: PERMISSION_KEYS.LEADS_VIEW,
    group: PermissionGroup.LEADS,
    label: 'View Leads',
    description: 'View leads according to the role lead visibility scope.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.LEADS_CREATE,
    group: PermissionGroup.LEADS,
    label: 'Create Leads',
    description: 'Add new leads to the organisation.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.LEADS_EDIT,
    group: PermissionGroup.LEADS,
    label: 'Edit Leads',
    description: 'Update accessible lead details, status, and priority.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.LEADS_DELETE,
    group: PermissionGroup.LEADS,
    label: 'Delete Leads',
    description: 'Permanently delete accessible leads.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.LEADS_ASSIGN,
    group: PermissionGroup.LEADS,
    label: 'Assign Leads',
    description: 'Assign or reassign accessible leads to team members.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.LEADS_EXPORT,
    group: PermissionGroup.LEADS,
    label: 'Export Leads (CSV)',
    description: 'Download accessible leads as a CSV file.',
    ownerOnly: false,
  },

  // Group B: Team Permissions
  {
    key: PERMISSION_KEYS.TEAM_VIEW,
    group: PermissionGroup.TEAM,
    label: 'View Team Members',
    description: 'View employees and their basic profile details.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.TEAM_CREATE,
    group: PermissionGroup.TEAM,
    label: 'Create Team Members',
    description: 'Add new employee accounts to the organisation.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.TEAM_EDIT,
    group: PermissionGroup.TEAM,
    label: 'Edit Team Members',
    description: 'Edit team member profile details and active status.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.TEAM_DELETE,
    group: PermissionGroup.TEAM,
    label: 'Delete Team Members',
    description: 'Remove non-owner team members from the organisation.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.TEAM_ASSIGN_ROLES,
    group: PermissionGroup.TEAM,
    label: 'Assign Team Roles',
    description:
      'Assign or update role templates for employees (owner-protected).',
    ownerOnly: true,
  },

  // Group C: Role Management
  {
    key: PERMISSION_KEYS.ROLES_VIEW,
    group: PermissionGroup.ROLES,
    label: 'View Roles',
    description: 'View organisation role templates and their permissions.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.ROLES_CREATE,
    group: PermissionGroup.ROLES,
    label: 'Create Roles',
    description: 'Create new custom permission templates (owner-protected).',
    ownerOnly: true,
  },
  {
    key: PERMISSION_KEYS.ROLES_EDIT,
    group: PermissionGroup.ROLES,
    label: 'Edit Roles',
    description:
      'Modify custom role templates and permissions (owner-protected).',
    ownerOnly: true,
  },
  {
    key: PERMISSION_KEYS.ROLES_DELETE,
    group: PermissionGroup.ROLES,
    label: 'Delete Roles',
    description: 'Delete unassigned custom role templates (owner-protected).',
    ownerOnly: true,
  },
  {
    key: PERMISSION_KEYS.ROLES_ASSIGN,
    group: PermissionGroup.ROLES,
    label: 'Assign Roles',
    description: 'Attach role templates to team members (owner-protected).',
    ownerOnly: true,
  },

  // Group D: Organisation Settings
  {
    key: PERMISSION_KEYS.ORGANISATION_VIEW,
    group: PermissionGroup.ORGANISATION,
    label: 'View Organisation Settings',
    description: 'View organisation profile and metadata.',
    ownerOnly: false,
  },
  {
    key: PERMISSION_KEYS.ORGANISATION_UPDATE,
    group: PermissionGroup.ORGANISATION,
    label: 'Update Organisation Settings',
    description: 'Modify organisation name and settings (owner-protected).',
    ownerOnly: true,
  },
] as const;

export const VALID_PERMISSION_KEYS = new Set<string>(
  PERMISSION_REGISTRY.map((p) => p.key),
);

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_REGISTRY.map(
  (p) => p.key,
);

export function isValidPermissionKey(key: string): key is PermissionKey {
  return VALID_PERMISSION_KEYS.has(key);
}
