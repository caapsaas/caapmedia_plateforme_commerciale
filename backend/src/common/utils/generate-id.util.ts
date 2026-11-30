import { randomInt } from 'node:crypto';

/**
 * Generates semantic IDs with format: PREFIX-TIMESTAMP_BASE36+RANDOM_BASE36
 * Example: EMP-SNCM1AB2C3 (Employee), PRD-SNCM1XY2Z9 (Product)
 */
export const generateId = (prefix: string): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomInt(0, 2176782336) // 36^6
    .toString(36)
    .padStart(6, '0')
    .toUpperCase();
  return `${prefix.toUpperCase()}-${ts}${rand}`;
};
