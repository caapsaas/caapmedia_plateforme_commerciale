import { UserRole } from '../types';

export type AppPermission =
  | 'orders.view'
  | 'orders.create'
  | 'orders.validate_production'
  | 'orders.deliver'
  | 'orders.close'
  | 'orders.cancel'
  | 'orders.collect_payment'
  | 'orders.view_analytics'
  | 'invoices.view'
  | 'invoices.issue'
  | 'credit_notes.view'
  | 'credit_notes.create'
  | 'sav.view'
  | 'receipts.view'
  | 'needs.view'
  | 'needs.create'
  | 'needs.review'
  | 'needs.pay_or_expense'
  | 'needs.convert_po';

const ALL_STANDARD_STAFF: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL,
  UserRole.CAISSIER,
  UserRole.PURCHASING_MANAGER,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.SECRETARY,
  UserRole.HR_MANAGER,
  UserRole.PRODUCTION_DIRECTOR,
];

const ALL_AUTHENTICATED_ROLES: UserRole[] = [
  ...ALL_STANDARD_STAFF,
  UserRole.PRE_HIRE_MANAGER,
];

export const PERMISSION_ROLES: Record<AppPermission, readonly UserRole[]> = {
  'orders.view': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.FINANCIAL_DIRECTOR,
    // Lecture seule : reçus et factures ; aucune action du workflow (permissions distinctes).
    UserRole.CAISSIER,
  ],
  // Option A : création depuis Commandes réservée à COMMERCIAL & ADMIN (SUPER_ADMIN lecture seule, CAISSIER en Caisse)
  'orders.create': [UserRole.ADMIN, UserRole.COMMERCIAL],
  'orders.validate_production': [
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
  ],
  'orders.deliver': [
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
  ],
  'orders.close': [
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
  ],
  'orders.cancel': [
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
  ],
  'orders.collect_payment': [UserRole.CAISSIER],
  'orders.view_analytics': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
  ],
  'invoices.view': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  ],
  'invoices.issue': [
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  ],
  'credit_notes.view': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  ],
  'credit_notes.create': [
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  ],
  'sav.view': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  'receipts.view': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  ],
  'needs.view': [
    UserRole.SUPER_ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PURCHASING_MANAGER,
  ],
  'needs.create': [UserRole.COMMERCIAL],
  'needs.review': [UserRole.SUPER_ADMIN],
  'needs.pay_or_expense': [UserRole.FINANCIAL_DIRECTOR],
  'needs.convert_po': [
    UserRole.PURCHASING_MANAGER,
    UserRole.FINANCIAL_DIRECTOR,
  ],
};

/**
 * Source unique de vérité des rôles autorisés par route `/dashboard/*`,
 * alignée sur les décorateurs `@Roles(...)` côté backend NestJS.
 */
export const ROUTE_ALLOWED_ROLES: Record<string, readonly UserRole[]> = {
  '/dashboard': ALL_STANDARD_STAFF,
  '/dashboard/sales-analytics': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
  ],
  '/dashboard/purchase-analytics': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PURCHASING_MANAGER,
  ],
  '/dashboard/crm': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.SECRETARY,
  ],
  '/dashboard/need-requests': PERMISSION_ROLES['needs.view'],
  '/dashboard/proforma': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/quotes': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/sales': PERMISSION_ROLES['orders.view'],
  '/dashboard/caisse': [UserRole.CAISSIER],
  '/dashboard/cashier-receipts': [UserRole.CAISSIER, UserRole.SUPER_ADMIN],
  '/dashboard/production': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
  ],
  '/dashboard/purchasing': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PURCHASING_MANAGER,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/stock': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PURCHASING_MANAGER,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PRODUCTION_DIRECTOR,
  ],
  '/dashboard/maintenance': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
  ],
  '/dashboard/equipements': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/disbursement': [UserRole.SUPER_ADMIN],
  '/dashboard/finance': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  ],
  '/dashboard/credit-history': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  ],
  '/dashboard/financial-history': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/accountings': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/accounting-access-requests': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
  ],
  // The DAF validates and pays the payroll; HrManagement narrows it to that tab.
  '/dashboard/hr': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.HR_MANAGER,
    UserRole.FINANCIAL_DIRECTOR,
  ],
  '/dashboard/hr/cards': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.HR_MANAGER,
  ],
  '/dashboard/hr/history': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.HR_MANAGER,
  ],
  '/dashboard/hr/signing': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.HR_MANAGER,
  ],
  '/dashboard/hr/bonus': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.HR_MANAGER,
  ],
  '/dashboard/hr/pre-hire-training': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.HR_MANAGER,
    UserRole.PRE_HIRE_MANAGER,
  ],
  '/dashboard/secretariat': [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.SECRETARY,
  ],
  '/dashboard/projects': ALL_STANDARD_STAFF,
  '/dashboard/configuration': [UserRole.SUPER_ADMIN, UserRole.ADMIN],
  '/dashboard/configuration/integrations': [UserRole.SUPER_ADMIN],
  '/dashboard/governance/audit': [UserRole.SUPER_ADMIN],
  '/dashboard/notifications': ALL_AUTHENTICATED_ROLES,
  // Every employee consults their own payslips, leave and advances here.
  '/dashboard/my-hr': ALL_AUTHENTICATED_ROLES,
  '/dashboard/security': ALL_AUTHENTICATED_ROLES,
};

export function normalizeRoutePath(path: string): string {
  const clean = path.split('?')[0].split('#')[0];
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean;
}

export function hasPermission(
  role: UserRole | undefined | null,
  permission: AppPermission,
): boolean {
  if (!role) return false;
  return PERMISSION_ROLES[permission].includes(role);
}

export function canAccessRoute(
  role: UserRole | undefined | null,
  path: string,
): boolean {
  if (!role) return false;
  const normalized = normalizeRoutePath(path);
  const exact = ROUTE_ALLOWED_ROLES[normalized];
  if (exact) {
    return exact.includes(role);
  }
  // Fallback sur le préfixe le plus spécifique
  const match = Object.keys(ROUTE_ALLOWED_ROLES)
    .filter((key) => key !== '/dashboard' && normalized.startsWith(`${key}/`))
    .sort((a, b) => b.length - a.length)[0];
  if (match) {
    return ROUTE_ALLOWED_ROLES[match].includes(role);
  }
  return false;
}
