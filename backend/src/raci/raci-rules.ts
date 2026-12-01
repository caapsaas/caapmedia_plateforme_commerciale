import { BadRequestException } from '@nestjs/common';
import { RaciRole } from '@prisma/client';

export interface RaciAssignmentInput {
  userId: string;
  role: RaciRole;
}

export interface RaciStepRuleInput {
  title: string;
  isFinancialControl?: boolean;
  assignments: RaciAssignmentInput[];
}

/**
 * Applique les invariants RACI (§3.13 Bible v3) :
 * - Exactement 1 seul Approbateur (A) par étape.
 * - Au moins 1 Réalisateur (R) par étape.
 * - Règle Maker-Checker : R ≠ A sur les étapes de contrôle financier.
 */
export function validateStepAssignments(step: RaciStepRuleInput): void {
  const seen = new Set<string>();
  for (const a of step.assignments) {
    const key = `${a.userId}:${a.role}`;
    if (seen.has(key)) {
      throw new BadRequestException(
        `Doublon détecté sur l'étape "${step.title}" pour le rôle ${a.role}.`,
      );
    }
    seen.add(key);
  }

  const aHolders = step.assignments.filter((a) => a.role === RaciRole.A);
  if (aHolders.length !== 1) {
    throw new BadRequestException(
      `L'étape "${step.title}" doit avoir strictement 1 seul Approbateur (A) (actuellement : ${aHolders.length}).`,
    );
  }

  const rHolders = step.assignments.filter((a) => a.role === RaciRole.R);
  if (rHolders.length < 1) {
    throw new BadRequestException(
      `L'étape "${step.title}" doit comporter au moins 1 Réalisateur (R).`,
    );
  }

  if (step.isFinancialControl) {
    const aUserId = aHolders[0].userId;
    if (rHolders.some((r) => r.userId === aUserId)) {
      throw new BadRequestException(
        `Contrôle interne Maker-Checker sur "${step.title}" : le Réalisateur (R) et l'Approbateur (A) doivent être des personnes distinctes.`,
      );
    }
  }
}

export interface DelegableAssignment {
  userId: string;
  role: RaciRole;
  delegatedToUserId?: string | null;
  delegatedFrom?: Date | null;
  delegatedUntil?: Date | null;
}

/** Indique si un utilisateur détient le rôle directement ou via une délégation active. */
export function userHoldsRoleInAssignments(
  assignments: DelegableAssignment[],
  userId: string,
  role: RaciRole,
  now: Date = new Date(),
): boolean {
  return assignments.some((a) => {
    if (a.role !== role) return false;
    if (a.userId === userId) return true;
    if (a.delegatedToUserId === userId) {
      const afterStart = !a.delegatedFrom || a.delegatedFrom <= now;
      const beforeEnd = !a.delegatedUntil || a.delegatedUntil >= now;
      return afterStart && beforeEnd;
    }
    return false;
  });
}

export function isDelegationActive(
  a: Pick<
    DelegableAssignment,
    'delegatedToUserId' | 'delegatedFrom' | 'delegatedUntil'
  >,
  now: Date = new Date(),
): boolean {
  if (!a.delegatedToUserId) return false;
  const afterStart = !a.delegatedFrom || a.delegatedFrom <= now;
  const beforeEnd = !a.delegatedUntil || a.delegatedUntil >= now;
  return afterStart && beforeEnd;
}
