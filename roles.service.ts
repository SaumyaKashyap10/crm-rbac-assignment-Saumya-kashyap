import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import {
  isValidPermissionKey,
  PERMISSION_REGISTRY,
} from '../permissions/permission-registry';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

const OWNER_ONLY_KEYS = new Set<string>(
  PERMISSION_REGISTRY.filter((p) => p.ownerOnly).map((p) => p.key),
);

const RESERVED_OWNER_ROLE_NAMES = new Set<string>([
  'organisation owner',
  'organization owner',
  'owner',
  'org owner',
  'super admin',
]);

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  private formatRole<
    T extends {
      id: string;
      name: string;
      description: string | null;
      leadVisibility: string;
      organisationId: string;
      createdAt: Date;
      updatedAt: Date;
      rolePermissions: Array<{
        permission: {
          id: string;
          key: string;
          group: string;
          label: string;
          ownerOnly: boolean;
        };
      }>;
      users?: Array<{
        id: string;
        firstName: string;
        lastName: string;
        email: string;
        jobTitle: string | null;
        isActive: boolean;
      }>;
      _count?: { users: number };
    },
  >(role: T) {
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      leadVisibility: role.leadVisibility,
      organisationId: role.organisationId,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
      permissions: role.rolePermissions.map((rp) => rp.permission.key),
      permissionDetails: role.rolePermissions.map((rp) => rp.permission),
      users: role.users ?? [],
      userCount: role._count?.users ?? role.users?.length ?? 0,
    };
  }

  private async resolveValidatedPermissionIds(
    permissionKeys: string[],
  ): Promise<string[]> {
    const invalidKeys = permissionKeys.filter((k) => !isValidPermissionKey(k));
    if (invalidKeys.length > 0) {
      throw new BadRequestException(
        `Invalid permission key(s): ${invalidKeys.join(', ')}`,
      );
    }

    const protectedKeys = permissionKeys.filter((k) => OWNER_ONLY_KEYS.has(k));
    if (protectedKeys.length > 0) {
      throw new ForbiddenException(
        `Owner-protected permissions cannot be assigned to custom roles: ${protectedKeys.join(', ')}`,
      );
    }

    const dbPermissions = await this.prisma.permission.findMany({
      where: { key: { in: permissionKeys } },
      select: { id: true, key: true, ownerOnly: true },
    });

    if (dbPermissions.length !== permissionKeys.length) {
      throw new BadRequestException(
        'One or more permission keys are not registered in the database',
      );
    }

    const dbProtected = dbPermissions.filter((p) => p.ownerOnly);
    if (dbProtected.length > 0) {
      throw new ForbiddenException(
        `Owner-protected permissions cannot be assigned to custom roles: ${dbProtected.map((p) => p.key).join(', ')}`,
      );
    }

    return dbPermissions.map((p) => p.id);
  }

  private assertRoleNameAllowed(name: string): void {
    if (RESERVED_OWNER_ROLE_NAMES.has(name.trim().toLowerCase())) {
      throw new BadRequestException(
        'Role name cannot impersonate the Organisation Owner',
      );
    }
  }

  async findAll(user: AuthenticatedUser) {
    const roles = await this.prisma.role.findMany({
      where: { organisationId: user.organisationId },
      include: {
        rolePermissions: {
          include: {
            permission: {
              select: {
                id: true,
                key: true,
                group: true,
                label: true,
                ownerOnly: true,
              },
            },
          },
          orderBy: { permission: { key: 'asc' } },
        },
        users: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            jobTitle: true,
            isActive: true,
          },
          orderBy: { firstName: 'asc' },
        },
        _count: { select: { users: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return roles.map((r) => this.formatRole(r));
  }

  async findOne(user: AuthenticatedUser, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organisationId: user.organisationId,
      },
      include: {
        rolePermissions: {
          include: {
            permission: {
              select: {
                id: true,
                key: true,
                group: true,
                label: true,
                ownerOnly: true,
              },
            },
          },
          orderBy: { permission: { key: 'asc' } },
        },
        users: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            jobTitle: true,
            isActive: true,
          },
          orderBy: { firstName: 'asc' },
        },
        _count: { select: { users: true } },
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    return this.formatRole(role);
  }

  async create(user: AuthenticatedUser, dto: CreateRoleDto) {
    if (!user.isOwner) {
      throw new ForbiddenException(
        'Only the organisation owner can create role templates',
      );
    }

    const trimmedName = dto.name.trim();
    this.assertRoleNameAllowed(trimmedName);
    const existing = await this.prisma.role.findFirst({
      where: {
        organisationId: user.organisationId,
        name: { equals: trimmedName, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new ConflictException(
        `A role named "${trimmedName}" already exists in your organisation`,
      );
    }

    const permissionIds = await this.resolveValidatedPermissionIds(
      dto.permissions,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          name: trimmedName,
          description: dto.description?.trim() || null,
          leadVisibility: dto.leadVisibility,
          organisationId: user.organisationId,
          rolePermissions: {
            create: permissionIds.map((permissionId) => ({ permissionId })),
          },
        },
        include: {
          rolePermissions: {
            include: {
              permission: {
                select: {
                  id: true,
                  key: true,
                  group: true,
                  label: true,
                  ownerOnly: true,
                },
              },
            },
          },
          users: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              jobTitle: true,
              isActive: true,
            },
          },
          _count: { select: { users: true } },
        },
      });
      return role;
    });

    return this.formatRole(created);
  }

  async update(user: AuthenticatedUser, roleId: string, dto: UpdateRoleDto) {
    if (!user.isOwner) {
      throw new ForbiddenException(
        'Only the organisation owner can modify role templates',
      );
    }

    const existingRole = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organisationId: user.organisationId,
      },
    });

    if (!existingRole) {
      throw new NotFoundException('Role not found');
    }

    if (dto.name !== undefined) {
      const trimmedName = dto.name.trim();
      this.assertRoleNameAllowed(trimmedName);
      const duplicate = await this.prisma.role.findFirst({
        where: {
          organisationId: user.organisationId,
          name: { equals: trimmedName, mode: 'insensitive' },
          id: { not: roleId },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `A role named "${trimmedName}" already exists in your organisation`,
        );
      }
    }

    let permissionIds: string[] | undefined;
    if (dto.permissions !== undefined) {
      permissionIds = await this.resolveValidatedPermissionIds(dto.permissions);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (permissionIds !== undefined) {
        await tx.rolePermission.deleteMany({
          where: { roleId },
        });
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({
            roleId,
            permissionId,
          })),
        });
      }

      return tx.role.update({
        where: { id: roleId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.leadVisibility !== undefined
            ? { leadVisibility: dto.leadVisibility }
            : {}),
        },
        include: {
          rolePermissions: {
            include: {
              permission: {
                select: {
                  id: true,
                  key: true,
                  group: true,
                  label: true,
                  ownerOnly: true,
                },
              },
            },
            orderBy: { permission: { key: 'asc' } },
          },
          users: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              jobTitle: true,
              isActive: true,
            },
            orderBy: { firstName: 'asc' },
          },
          _count: { select: { users: true } },
        },
      });
    });

    return this.formatRole(updated);
  }

  async remove(user: AuthenticatedUser, roleId: string) {
    if (!user.isOwner) {
      throw new ForbiddenException(
        'Only the organisation owner can delete role templates',
      );
    }

    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organisationId: user.organisationId,
      },
      include: {
        _count: { select: { users: true } },
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (role._count.users > 0) {
      throw new ConflictException(
        `Cannot delete role "${role.name}" while it is assigned to ${role._count.users} team member(s). Reassign them first.`,
      );
    }

    await this.prisma.role.delete({
      where: { id: roleId },
    });

    return { deleted: true, id: roleId };
  }

  async assignToUser(
    user: AuthenticatedUser,
    roleId: string,
    targetUserId: string,
  ) {
    if (!user.isOwner) {
      throw new ForbiddenException(
        'Only the organisation owner can assign roles',
      );
    }

    const role = await this.prisma.role.findFirst({
      where: { id: roleId, organisationId: user.organisationId },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    const targetUser = await this.prisma.user.findFirst({
      where: { id: targetUserId, organisationId: user.organisationId },
    });
    if (!targetUser) {
      throw new NotFoundException('Team member not found');
    }

    if (targetUser.isOwner) {
      throw new ForbiddenException(
        'Cannot assign a custom role to the organisation owner',
      );
    }

    if (targetUser.id === user.id) {
      throw new ForbiddenException('You cannot modify your own role');
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { roleId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        roleId: true,
        role: { select: { id: true, name: true, leadVisibility: true } },
      },
    });

    return updatedUser;
  }
}
