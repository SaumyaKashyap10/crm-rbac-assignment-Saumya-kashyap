import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { LeadVisibility } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { ALL_PERMISSION_KEYS } from '../permissions/permission-registry';
import { PrismaService } from '../prisma/prisma.service';

export interface JwtPayload {
  sub: string;
  organisationId: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = configService.getOrThrow<string>('JWT_SECRET');
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub || !payload?.organisationId) {
      throw new UnauthorizedException('Invalid authentication token');
    }

    // Always load live user, role, visibility, and permissions from PostgreSQL
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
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

    if (!user || user.organisationId !== payload.organisationId) {
      throw new UnauthorizedException('Invalid authentication token');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been deactivated');
    }

    const permissions: string[] = user.isOwner
      ? [...ALL_PERMISSION_KEYS]
      : (user.role?.rolePermissions.map((rp) => rp.permission.key) ?? []);

    const leadVisibility: LeadVisibility = user.isOwner
      ? LeadVisibility.ALL_ORG
      : (user.role?.leadVisibility ?? LeadVisibility.ASSIGNED_ONLY);

    return {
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
  }
}
