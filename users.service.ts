import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { ALL_PERMISSION_KEYS } from '../permissions/permission-registry';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const SALT_ROUNDS = 10;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private formatMember<
    T extends {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      jobTitle: string | null;
      phone: string | null;
      isActive: boolean;
      isOwner: boolean;
      organisationId: string;
      roleId: string | null;
      createdAt: Date;
      updatedAt: Date;
      role: {
        id: string;
        name: string;
        leadVisibility: string;
        rolePermissions?: Array<{ permission: { key: string } }>;
      } | null;
      _count?: { assignedLeads: number };
    },
  >(member: T, includeEffectivePermissions: boolean) {
    const effectivePermissions = includeEffectivePermissions
      ? member.isOwner
        ? [...ALL_PERMISSION_KEYS]
        : (member.role?.rolePermissions?.map((rp) => rp.permission.key) ?? [])
      : undefined;

    return {
      id: member.id,
      email: member.email,
      firstName: member.firstName,
      lastName: member.lastName,
      jobTitle: member.jobTitle,
      phone: member.phone,
      isActive: member.isActive,
      isOwner: member.isOwner,
      organisationId: member.organisationId,
      roleId: member.roleId,
      role: member.role
        ? {
            id: member.role.id,
            name: member.role.name,
            leadVisibility: member.role.leadVisibility,
          }
        : null,
      assignedLeadCount: member._count?.assignedLeads ?? 0,
      effectivePermissions,
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
    };
  }

  private canViewPermissions(user: AuthenticatedUser): boolean {
    return user.isOwner || user.permissions.includes('roles.view');
  }

  async findAssignees(user: AuthenticatedUser) {
    const members = await this.prisma.user.findMany({
      where: {
        organisationId: user.organisationId,
        isActive: true,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        jobTitle: true,
        isOwner: true,
        role: {
          select: { name: true },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });

    return members.map((m) => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      jobTitle: m.jobTitle,
      isOwner: m.isOwner,
      roleName: m.isOwner
        ? 'Organisation Owner'
        : (m.role?.name ?? 'Unassigned'),
    }));
  }

  async findAll(user: AuthenticatedUser, search?: string) {
    const where: Prisma.UserWhereInput = {
      organisationId: user.organisationId,
    };

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { jobTitle: { contains: q, mode: 'insensitive' } },
      ];
    }

    const includePermissions = this.canViewPermissions(user);

    const members = await this.prisma.user.findMany({
      where,
      include: {
        role: {
          include: includePermissions
            ? {
                rolePermissions: {
                  include: {
                    permission: { select: { key: true } },
                  },
                },
              }
            : undefined,
        },
        _count: {
          select: { assignedLeads: true },
        },
      },
      orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
    });

    return members.map((m) => this.formatMember(m, includePermissions));
  }

  async findOne(user: AuthenticatedUser, memberId: string) {
    const includePermissions = this.canViewPermissions(user);

    const member = await this.prisma.user.findFirst({
      where: {
        id: memberId,
        organisationId: user.organisationId,
      },
      include: {
        role: {
          include: includePermissions
            ? {
                rolePermissions: {
                  include: {
                    permission: { select: { key: true } },
                  },
                },
              }
            : undefined,
        },
        _count: {
          select: { assignedLeads: true },
        },
      },
    });

    if (!member) {
      throw new NotFoundException('Team member not found');
    }

    return this.formatMember(member, includePermissions);
  }

  async create(user: AuthenticatedUser, dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    if (dto.roleId !== undefined) {
      if (!user.isOwner) {
        throw new ForbiddenException(
          'Only the organisation owner can assign roles to team members',
        );
      }
      const role = await this.prisma.role.findFirst({
        where: { id: dto.roleId, organisationId: user.organisationId },
      });
      if (!role) {
        throw new NotFoundException(
          'Selected role was not found in your organisation',
        );
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);
    const includePermissions = this.canViewPermissions(user);

    const created = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        jobTitle: dto.jobTitle?.trim() || null,
        phone: dto.phone?.trim() || null,
        isActive: dto.isActive ?? true,
        isOwner: false, // Never allow creating an owner via team creation
        organisationId: user.organisationId,
        roleId: dto.roleId ?? null,
      },
      include: {
        role: {
          include: includePermissions
            ? {
                rolePermissions: {
                  include: {
                    permission: { select: { key: true } },
                  },
                },
              }
            : undefined,
        },
        _count: {
          select: { assignedLeads: true },
        },
      },
    });

    return this.formatMember(created, includePermissions);
  }

  async update(user: AuthenticatedUser, memberId: string, dto: UpdateUserDto) {
    const target = await this.prisma.user.findFirst({
      where: { id: memberId, organisationId: user.organisationId },
    });

    if (!target) {
      throw new NotFoundException('Team member not found');
    }

    if (target.isOwner && !user.isOwner) {
      throw new ForbiddenException('Cannot modify the organisation owner');
    }

    if (target.id === user.id) {
      if (dto.isActive === false) {
        throw new ForbiddenException('You cannot deactivate your own account');
      }
      if (dto.roleId !== undefined) {
        throw new ForbiddenException(
          'You cannot modify your own role or permissions',
        );
      }
    }

    if (target.isOwner && dto.isActive === false) {
      throw new ForbiddenException('Cannot deactivate the organisation owner');
    }

    if (dto.roleId !== undefined) {
      if (!user.isOwner) {
        throw new ForbiddenException(
          'Only the organisation owner can assign or change roles',
        );
      }
      if (target.isOwner) {
        throw new ForbiddenException(
          'Cannot assign a custom role to the organisation owner',
        );
      }
      if (dto.roleId !== null) {
        const role = await this.prisma.role.findFirst({
          where: { id: dto.roleId, organisationId: user.organisationId },
        });
        if (!role) {
          throw new NotFoundException(
            'Selected role was not found in your organisation',
          );
        }
      }
    }

    const includePermissions = this.canViewPermissions(user);

    const updated = await this.prisma.user.update({
      where: { id: memberId },
      data: {
        ...(dto.firstName !== undefined
          ? { firstName: dto.firstName.trim() }
          : {}),
        ...(dto.lastName !== undefined
          ? { lastName: dto.lastName.trim() }
          : {}),
        ...(dto.jobTitle !== undefined
          ? { jobTitle: dto.jobTitle.trim() || null }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.roleId !== undefined ? { roleId: dto.roleId } : {}),
      },
      include: {
        role: {
          include: includePermissions
            ? {
                rolePermissions: {
                  include: {
                    permission: { select: { key: true } },
                  },
                },
              }
            : undefined,
        },
        _count: {
          select: { assignedLeads: true },
        },
      },
    });

    return this.formatMember(updated, includePermissions);
  }

  async assignRole(user: AuthenticatedUser, memberId: string, roleId: string) {
    return this.update(user, memberId, { roleId });
  }

  async updateStatus(
    user: AuthenticatedUser,
    memberId: string,
    isActive: boolean,
  ) {
    return this.update(user, memberId, { isActive });
  }

  async remove(user: AuthenticatedUser, memberId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: memberId, organisationId: user.organisationId },
    });

    if (!target) {
      throw new NotFoundException('Team member not found');
    }

    if (target.isOwner) {
      throw new ForbiddenException('Cannot delete the organisation owner');
    }

    if (target.id === user.id) {
      throw new ForbiddenException('You cannot delete your own account');
    }

    await this.prisma.user.delete({
      where: { id: memberId },
    });

    return { deleted: true, id: memberId };
  }
}
