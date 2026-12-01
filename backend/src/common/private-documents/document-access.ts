import {
  DocumentConfidentiality,
  DocumentStatus,
  UserRole,
} from '@prisma/client';
import { getActiveRole, isSuperAdmin } from '../auth/role/role-identity';
import type { ScopableUser } from '../utils/subsidiary-scope';

const EDITOR_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.SECRETARY];
const HR_ROLES: UserRole[] = [...EDITOR_ROLES, UserRole.HR_MANAGER];
const DIRECTION_ROLES: UserRole[] = [
  ...HR_ROLES,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.PRODUCTION_DIRECTOR,
];

const ROLES_BY_LEVEL: Record<DocumentConfidentiality, UserRole[]> = {
  HR: HR_ROLES,
  DIRECTION: DIRECTION_ROLES,
  SUBSIDIARY: [
    ...DIRECTION_ROLES,
    UserRole.PURCHASING_MANAGER,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  ],
};

export const isDocumentEditor = (user: ScopableUser): boolean =>
  isSuperAdmin(user) || EDITOR_ROLES.includes(getActiveRole(user));

export const visibleConfidentialities = (
  user: ScopableUser,
): DocumentConfidentiality[] =>
  Object.values(DocumentConfidentiality).filter(
    (level) =>
      isSuperAdmin(user) || ROLES_BY_LEVEL[level].includes(getActiveRole(user)),
  );

export const isArchivedDocument = (document: {
  status?: DocumentStatus;
  isActive?: boolean;
}): boolean =>
  document.status === DocumentStatus.ARCHIVED || document.isActive === false;

/** Les listes, l'historique et les téléchargements partagent cette règle. */
export const canReadDocument = (
  user: ScopableUser,
  document: {
    confidentiality?: DocumentConfidentiality;
    status?: DocumentStatus;
    isActive?: boolean;
  },
): boolean => {
  if (isDocumentEditor(user)) return true;
  if (!document.confidentiality || isArchivedDocument(document)) return false;
  return visibleConfidentialities(user).includes(document.confidentiality);
};
