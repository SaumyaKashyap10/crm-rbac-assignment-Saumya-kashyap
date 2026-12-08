import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { LeadVisibility } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { ALL_PERMISSION_KEYS } from '../permissions/permission-registry';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto): Promise<{
    accessToken: string;
    user: AuthenticatedUser;
  }> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        organisation: {
          select: { id: true, name: true },
        },
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: {
                  select: { key: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'Your account is deactivated. Please contact your organisation owner.',
      );
    }

    const permissions: string[] = user.isOwner
      ? [...ALL_PERMISSION_KEYS]
      : (user.role?.rolePermissions.map((rp) => rp.permission.key) ?? []);

    const leadVisibility: LeadVisibility = user.isOwner
      ? LeadVisibility.ALL_ORG
      : (user.role?.leadVisibility ?? LeadVisibility.ASSIGNED_ONLY);

    // Keep JWT payload minimal: do NOT embed permissions or mutable role flags
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      organisationId: user.organisationId,
    });

    const profile: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      jobTitle: user.jobTitle,
      phone: user.phone,
      isActive: user.isActive,
      isOwner: user.isOwner,
      organisationId: user.organisationId,
      organisationName: user.organisation.name,
      roleId: user.roleId,
      roleName: user.isOwner ? 'Organisation Owner' : (user.role?.name ?? null),
      leadVisibility,
      permissions,
    };

    return { accessToken, user: profile };
  }
}
