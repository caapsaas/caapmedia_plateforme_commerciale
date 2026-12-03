import { UserRole } from '@prisma/client';
import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

export const SUPER_ADMIN_READ_ONLY_KEY = 'superAdminReadOnly';
export const SuperAdminReadOnly = () =>
  SetMetadata(SUPER_ADMIN_READ_ONLY_KEY, true);

export const ACTIVE_ROLES_KEY = 'activeRoles';
export const ActiveRoles = (...roles: UserRole[]) =>
  SetMetadata(ACTIVE_ROLES_KEY, roles);

export const ROLES_KEY = 'roles'; // Clé de métadonnées pour les rôles
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const IS_CUSTOMER_AUTH_KEY = 'isCustomerAuth';
export const CustomerAuth = () => SetMetadata(IS_CUSTOMER_AUTH_KEY, true);

export const ALLOW_ANY_AUTH_KEY = 'allowAnyAuth';
export const AuthenticatedOnly = () => SetMetadata(ALLOW_ANY_AUTH_KEY, true);

/**
 * Décorateur @CurrentUser
 * Extrait l'objet utilisateur de la requête.
 * La requête est enrichie par le JwtAuthGuard.
 *
 * @example
 * someMethod(@CurrentUser() user: User) { ... }
 */
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
