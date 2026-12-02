import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  Order,
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import { getNetToPay } from '../taxes/withholdings';
import {
  getActiveRole,
  isSuperAdmin,
  RoleIdentity,
} from '../../common/auth/role/role-identity';

export const BEFORE_PRODUCTION: OrderStatus[] = [
  OrderStatus.NEW,
  OrderStatus.PENDING_VALIDATION,
];
export const PRODUCTION_STAGES: ProductionStatus[] = [
  ProductionStatus.PREPRESS,
  ProductionStatus.PRINTING,
  ProductionStatus.FINISHING,
  ProductionStatus.READY_FOR_DELIVERY,
];
const PRODUCTION_ROLES = [UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR];
export const DELIVERY_ROLES = [
  ...PRODUCTION_ROLES,
  UserRole.COMMERCIAL,
  UserRole.CAISSIER,
];
type WorkflowOrder = Pick<
  Order,
  'status' | 'productionStatus' | 'paymentStatus' | 'amountPaid' | 'totalAmount'
> &
  Partial<Pick<Order, 'airAmount' | 'vatWithheldAmount' | 'isPaused'>>;

export function assertWorkflowRole(user: RoleIdentity, roles: UserRole[]) {
  const role = getActiveRole(user);
  if (isSuperAdmin(user) || !role || !roles.includes(role)) {
    throw new ForbiddenException(
      'Votre rôle actif ne permet pas cette action sur la commande.',
    );
  }
}

export function assertOrderTransition(
  order: WorkflowOrder,
  target: OrderStatus,
  user: RoleIdentity,
) {
  if (target === order.status) return;
  if (
    target === OrderStatus.NEEDS_REVISION &&
    BEFORE_PRODUCTION.includes(order.status)
  ) {
    assertWorkflowRole(user, PRODUCTION_ROLES);
    return;
  }
  if (
    target === OrderStatus.PENDING_VALIDATION &&
    order.status === OrderStatus.NEEDS_REVISION
  ) {
    assertWorkflowRole(user, DELIVERY_ROLES);
    return;
  }
  if (
    target === OrderStatus.IN_PRODUCTION &&
    BEFORE_PRODUCTION.includes(order.status)
  ) {
    assertWorkflowRole(user, PRODUCTION_ROLES);
    return;
  }
  if (target === OrderStatus.CANCELLED) {
    assertWorkflowRole(user, DELIVERY_ROLES);
    return;
  }
  if (
    target === OrderStatus.PENDING_DELIVERY &&
    order.status === OrderStatus.IN_PRODUCTION &&
    order.productionStatus === ProductionStatus.READY_FOR_DELIVERY
  ) {
    assertWorkflowRole(user, PRODUCTION_ROLES);
    return;
  }
  if (
    target === OrderStatus.DELIVERED &&
    order.status === OrderStatus.PENDING_DELIVERY &&
    order.productionStatus === ProductionStatus.READY_FOR_DELIVERY
  ) {
    assertWorkflowRole(user, DELIVERY_ROLES);
    return;
  }
  if (
    target === OrderStatus.COMPLETED &&
    order.status === OrderStatus.DELIVERED
  ) {
    assertWorkflowRole(user, DELIVERY_ROLES);
    if (
      order.paymentStatus !== PaymentStatus.PAID ||
      order.amountPaid.lessThan(getNetToPay(order))
    ) {
      throw new ConflictException(
        'La commande doit être intégralement payée avant sa clôture.',
      );
    }
    return;
  }
  throw new ConflictException(
    `Transition de commande interdite : ${order.status} → ${target}.`,
  );
}

export function nextOrderStatusForProduction(
  order: WorkflowOrder,
  target: ProductionStatus,
  user: RoleIdentity,
): OrderStatus {
  assertWorkflowRole(user, PRODUCTION_ROLES);
  if (order.isPaused) {
    throw new ConflictException(
      'La commande est en pause. Reprenez la production avant de changer d’étape.',
    );
  }
  if (order.status !== OrderStatus.IN_PRODUCTION) {
    throw new ConflictException(
      'Seule une commande validée et en production peut changer d’étape de fabrication.',
    );
  }
  if (
    PRODUCTION_STAGES.indexOf(target) !==
    PRODUCTION_STAGES.indexOf(order.productionStatus) + 1
  ) {
    throw new ConflictException(
      'La fabrication doit suivre les étapes Prépresse → Impression → Finition → Prête à livrer.',
    );
  }
  return target === ProductionStatus.READY_FOR_DELIVERY
    ? OrderStatus.PENDING_DELIVERY
    : OrderStatus.IN_PRODUCTION;
}

export function demoteOrderStatusForProduction(
  order: WorkflowOrder,
  target: ProductionStatus,
  user: RoleIdentity,
  reason: string,
): OrderStatus {
  assertWorkflowRole(user, PRODUCTION_ROLES);
  if (!reason?.trim()) {
    throw new ConflictException(
      'Un motif est obligatoire pour rétrograder une étape de fabrication.',
    );
  }
  if (order.isPaused) {
    throw new ConflictException(
      'La commande est en pause. Reprenez la production avant de rétrograder une étape.',
    );
  }
  if (
    order.status !== OrderStatus.IN_PRODUCTION &&
    order.status !== OrderStatus.PENDING_DELIVERY
  ) {
    throw new ConflictException(
      'Seule une commande en production ou prête à livrer peut être rétrogradée.',
    );
  }
  const currentIdx = PRODUCTION_STAGES.indexOf(order.productionStatus);
  const targetIdx = PRODUCTION_STAGES.indexOf(target);
  if (targetIdx < 0 || targetIdx >= currentIdx) {
    throw new ConflictException(
      'La rétrogradation doit cibler une étape antérieure de fabrication.',
    );
  }
  return OrderStatus.IN_PRODUCTION;
}
