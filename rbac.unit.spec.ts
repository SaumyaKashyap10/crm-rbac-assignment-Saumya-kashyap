import { LeadVisibility } from '@prisma/client';
import { AuthenticatedUser } from '../src/common/types/authenticated-user.interface';
import { sanitizeCsvCell } from '../src/common/utils/csv.util';
import { buildLeadScopeWhere } from '../src/common/utils/tenant-scope.util';
import { validateEnv } from '../src/config/env.validation';
import {
  ALL_PERMISSION_KEYS,
  isValidPermissionKey,
  PERMISSION_REGISTRY,
} from '../src/permissions/permission-registry';

describe('Permission Registry, Env Validation, CSV Security & Tenant Scope', () => {
  it('registers all 18 expected permission keys without duplicates', () => {
    expect(PERMISSION_REGISTRY).toHaveLength(18);
    expect(new Set(ALL_PERMISSION_KEYS).size).toBe(18);
    expect(isValidPermissionKey('leads.view')).toBe(true);
    expect(isValidPermissionKey('leads.export')).toBe(true);
    expect(isValidPermissionKey('team.assign_roles')).toBe(true);
    expect(isValidPermissionKey('roles.create')).toBe(true);
    expect(isValidPermissionKey('organisation.update')).toBe(true);
    expect(isValidPermissionKey('invalid.permission')).toBe(false);
  });

  it('enforces ASSIGNED_ONLY scope for non-owner users', () => {
    const user: AuthenticatedUser = {
      id: 'user-1',
      email: 'priya@acme.in',
      firstName: 'Priya',
      lastName: 'Singh',
      jobTitle: null,
      phone: null,
      isActive: true,
      isOwner: false,
      organisationId: 'org-a',
      organisationName: 'Acme',
      roleId: 'role-1',
      roleName: 'Junior Caller',
      leadVisibility: LeadVisibility.ASSIGNED_ONLY,
      permissions: ['leads.view'],
    };

    expect(buildLeadScopeWhere(user)).toEqual({
      organisationId: 'org-a',
      assignedToId: 'user-1',
    });
  });

  it('enforces organisationId scope without assignedToId restriction for ALL_ORG or owner', () => {
    const owner: AuthenticatedUser = {
      id: 'owner-1',
      email: 'saumya@acme.in',
      firstName: 'Saumya',
      lastName: 'Kashyap',
      jobTitle: null,
      phone: null,
      isActive: true,
      isOwner: true,
      organisationId: 'org-a',
      organisationName: 'Acme',
      roleId: null,
      roleName: 'Organisation Owner',
      leadVisibility: LeadVisibility.ALL_ORG,
      permissions: [...ALL_PERMISSION_KEYS],
    };

    expect(buildLeadScopeWhere(owner, { id: 'lead-9' })).toEqual({
      AND: [{ organisationId: 'org-a' }, { id: 'lead-9' }],
    });
  });

  describe('Environment Configuration Validation', () => {
    const validBase = {
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/leadzam_crm',
      JWT_SECRET: 'a-very-strong-secret-key-with-at-least-32-chars',
      JWT_EXPIRES_IN: '1d',
      PORT: '3001',
    };

    it('rejects missing JWT_SECRET', () => {
      expect(() =>
        validateEnv({ DATABASE_URL: validBase.DATABASE_URL }),
      ).toThrow(/JWT_SECRET/);
    });

    it('rejects insecure placeholder JWT_SECRET values', () => {
      expect(() =>
        validateEnv({
          ...validBase,
          JWT_SECRET: 'dev-secret-change-in-prod',
        }),
      ).toThrow(/placeholder/i);
    });

    it('rejects short JWT_SECRET in production', () => {
      expect(() =>
        validateEnv({
          ...validBase,
          NODE_ENV: 'production',
          JWT_SECRET: 'too-short-secret-1234',
        }),
      ).toThrow(/32 characters/);
    });

    it('rejects missing or non-postgres DATABASE_URL', () => {
      expect(() =>
        validateEnv({
          ...validBase,
          DATABASE_URL: 'mysql://localhost/db',
        }),
      ).toThrow(/DATABASE_URL/);
    });

    it('accepts valid environment configuration', () => {
      const parsed = validateEnv(validBase);
      expect(parsed.PORT).toBe(3001);
      expect(parsed.JWT_SECRET).toBe(validBase.JWT_SECRET);
    });
  });

  describe('CSV Formula Injection & RFC 4180 Sanitisation', () => {
    it('neutralises =, +, -, @, tab, and leading-whitespace formula payloads', () => {
      expect(sanitizeCsvCell('=1+1')).toBe('"\'=1+1"');
      expect(sanitizeCsvCell('+cmd|"/C calc"!A0')).toBe(
        '"\'+cmd|""/C calc""!A0"',
      );
      expect(sanitizeCsvCell('-2+3+cmd|"/C calc"!A0')).toBe(
        '"\'-2+3+cmd|""/C calc""!A0"',
      );
      expect(sanitizeCsvCell('@SUM(A1:A10)')).toBe('"\'@SUM(A1:A10)"');
      expect(sanitizeCsvCell('\t=HYPERLINK("http://evil")')).toBe(
        '"\'\t=HYPERLINK(""http://evil"")"',
      );
      expect(sanitizeCsvCell('  =2+2')).toBe('"\'  =2+2"');
      expect(sanitizeCsvCell('+91-9820100101')).toBe('"\'+91-9820100101"');
    });

    it('preserves legitimate pure numeric values without prefixing quotes', () => {
      expect(sanitizeCsvCell(42)).toBe('42');
      expect(sanitizeCsvCell(-15.5)).toBe('-15.5');
      expect(sanitizeCsvCell('1024')).toBe('1024');
      expect(sanitizeCsvCell('-99.25')).toBe('-99.25');
    });

    it('escapes commas, double quotes, and newlines while stripping control chars', () => {
      expect(sanitizeCsvCell('Acme, Inc.')).toBe('"Acme, Inc."');
      expect(sanitizeCsvCell('He said "Hello"')).toBe('"He said ""Hello"""');
      expect(sanitizeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
      expect(sanitizeCsvCell('Clean\x00Text')).toBe('CleanText');
      expect(sanitizeCsvCell(null)).toBe('');
      expect(sanitizeCsvCell(undefined)).toBe('');
    });
  });
});
