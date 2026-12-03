import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import type { JwtUser } from '../jwt/jwt-user.interface';
import {
  ACTIVE_ROLES_KEY,
  ALLOW_ANY_AUTH_KEY,
  IS_CUSTOMER_AUTH_KEY,
  IS_PUBLIC_KEY,
  SUPER_ADMIN_READ_ONLY_KEY,
} from './role.decorator';
import { getActiveRole, isSuperAdmin } from './role-identity';

@Injectable()
export class RoleGuard implements CanActivate {
  private readonly logger = new Logger(RoleGuard.name);

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: JwtUser }>();
    const url = request.url;
    const method = request.method;

    this.logger.debug(`RoleGuard checking: ${method} ${url}`, 'RoleGuard');

    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      targets,
    );
    if (isPublic) return true;

    const isCustomerAuth = this.reflector.getAllAndOverride<boolean>(
      IS_CUSTOMER_AUTH_KEY,
      targets,
    );
    if (isCustomerAuth) return true;

    const user = request.user;
    if (
      user &&
      isSuperAdmin(user) &&
      method !== 'GET' &&
      method !== 'HEAD' &&
      method !== 'OPTIONS' &&
      this.reflector.getAllAndOverride<boolean>(
        SUPER_ADMIN_READ_ONLY_KEY,
        targets,
      )
    ) {
      throw new ForbiddenException('Super-admin access is read-only');
    }

    const allowAnyAuthenticated = this.reflector.getAllAndOverride<boolean>(
      ALLOW_ANY_AUTH_KEY,
      targets,
    );
    if (allowAnyAuthenticated) {
      if (!user) {
        throw new ForbiddenException('User not authenticated');
      }
      return true;
    }

    const activeRoles = this.reflector.get<UserRole[]>(
      ACTIVE_ROLES_KEY,
      context.getHandler(),
    );
    const requiredRoles =
      activeRoles ??
      this.reflector.getAllAndOverride<UserRole[]>('roles', targets);

    this.logger.debug(
      `Required roles: ${requiredRoles ? requiredRoles.join(', ') : 'none'}`,
      'RoleGuard',
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      this.logger.error(
        `Denied ${method} ${url}: missing explicit @Roles/@AuthenticatedOnly RBAC policy`,
        'RoleGuard',
      );
      throw new ForbiddenException('Missing RBAC role policy for endpoint');
    }

    if (!user) {
      this.logger.error(
        `No user found in request for ${method} ${url}`,
        'RoleGuard',
      );
      throw new ForbiddenException('User not authenticated');
    }

    // Pour les routes restantes, SUPER_ADMIN bypasse le check de role: l'ajouter a la main a chaque
    // @Roles(...)/@SetMetadata('roles', ...) de l'app serait fragile (c'est
    // exactement l'oubli qui a laisse finances-stats/* sans guard, cf. audit
    // Doc/architecture-multi-filiale-auth-rbac.md section 1.1/4.2).
    if (!activeRoles && isSuperAdmin(user)) {
      this.logger.debug(
        `User ${user.id} is SUPER_ADMIN, bypassing role check for ${method} ${url}`,
        'RoleGuard',
      );
      return true;
    }

    // L'autorisation se base UNIQUEMENT sur activeRole (POST /auth/switch-role,
    // voir jwt.strategy.ts) - un utilisateur multi-role qui n'a pas switche
    // vers un role donne ne peut pas agir avec les permissions de ce role,
    // meme s'il le possede. Avant l'introduction d'activeRole, ce guard
    // faisait un OR sur TOUS les roles de l'utilisateur (roles[]/
    // additionalRoles), ce qui contournait le principe de moindre privilege.
    const activeRole = getActiveRole(user);
    this.logger.debug(
      `User ${user.id} active role: ${activeRole}`,
      'RoleGuard',
    );

    if (!activeRole) {
      this.logger.error(
        `User ${user.id} has no role defined for ${method} ${url}`,
        'RoleGuard',
      );
      throw new ForbiddenException('User role not defined');
    }

    const hasRole = requiredRoles.includes(activeRole);
    if (!hasRole) {
      this.logger.error(
        `User ${user.id} lacks required role for ${method} ${url}. Active: ${activeRole}, Required: ${requiredRoles.join(', ')}`,
        'RoleGuard',
      );
      throw new ForbiddenException('Insufficient permissions');
    }

    this.logger.debug(
      `User ${user.id} has required role for ${method} ${url}`,
      'RoleGuard',
    );
    return hasRole;
  }
}
