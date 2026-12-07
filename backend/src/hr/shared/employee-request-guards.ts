import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { getActiveRole } from 'src/common/auth/role/role-identity';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
  type ScopableUser,
} from 'src/common/utils/subsidiary-scope';

// Rôles habilités à saisir une demande (congé, avance, régularisation) au nom
// d'un autre employé de leur périmètre.
const ON_BEHALF_ROLES: UserRole[] = [
  UserRole.HR_MANAGER,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
];

type Requester = ScopableUser & { id: string };

/** Un salarié ne dépose que pour lui-même ; RH/DAF/Admin pour leur filiale. */
export function assertCanRequestForEmployee(
  requester: Requester,
  employee: { userId: string | null; subsidiaryId: string },
): void {
  if (employee.userId === requester.id) return;
  const role = getActiveRole(requester);
  if (!role || !ON_BEHALF_ROLES.includes(role)) {
    throw new ForbiddenException(
      'Vous ne pouvez déposer une demande que pour vous-même.',
    );
  }
  assertSubsidiaryAccess(employee.subsidiaryId, resolveScopeContext(requester));
}

/** Séparation des tâches : personne ne décide de sa propre demande. */
export function assertNotOwnRequest(
  request: {
    requestedById: string | null;
    employee: { userId: string | null };
  },
  deciderId: string,
): void {
  if (
    request.employee.userId === deciderId ||
    request.requestedById === deciderId
  ) {
    throw new ForbiddenException(
      'Vous ne pouvez pas décider de votre propre demande.',
    );
  }
}
