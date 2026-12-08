import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  IS_PUBLIC_KEY,
  REQUIRE_OWNER_KEY,
} from '../decorators/auth-flags.decorator';
import { REQUIRED_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import { AuthenticatedUser } from '../types/authenticated-user.interface';
import {
  PERMISSION_REGISTRY,
  PermissionKey,
} from '../../permissions/permission-registry';

const OWNER_ONLY_PERMISSION_SET = new Set<string>(
  PERMISSION_REGISTRY.filter((p) => p.ownerOnly).map((p) => p.key),
);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been deactivated');
    }

    const requireOwner = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_OWNER_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requireOwner && !user.isOwner) {
      throw new ForbiddenException(
        'Only the organisation owner can perform this administrative action',
      );
    }

    const requiredPermissions = this.reflector.getAllAndOverride<
      PermissionKey[]
    >(REQUIRED_PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    // Organisation owners hold full administrative authority within their own tenant
    if (user.isOwner) {
      return true;
    }

    // Non-owners cannot exercise owner-protected administrative permissions even if attached to a custom role
    const ownerRestricted = requiredPermissions.filter((perm) =>
      OWNER_ONLY_PERMISSION_SET.has(perm),
    );
    if (ownerRestricted.length > 0) {
      throw new ForbiddenException(
        `Only the organisation owner can perform actions requiring: ${ownerRestricted.join(', ')}`,
      );
    }

    const userPermissionSet = new Set(user.permissions);
    const missing = requiredPermissions.filter(
      (perm) => !userPermissionSet.has(perm),
    );

    if (missing.length > 0) {
      throw new ForbiddenException(
        `Missing required permission(s): ${missing.join(', ')}`,
      );
    }

    return true;
  }
}
