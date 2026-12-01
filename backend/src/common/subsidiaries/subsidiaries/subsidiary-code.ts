export const SUBSIDIARY_CODE_PATTERN = /^[A-Z0-9]{2,5}$/;

const BASE_LENGTH = 3;
const MIN_LENGTH = 2;
const FALLBACK_CODE = 'FIL';
const COMPANY_NAME = /caap\s*(media)?/gi;

/**
 * Déduit un code libre du nom : « CAAP Douala » → DOU, puis DOU2, DOU3…
 * Même règle que la migration 20261201120000.
 */
export function deriveSubsidiaryCode(name: string, usedCodes: string[]) {
  const letters = name
    .replace(COMPANY_NAME, '')
    .normalize('NFD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const base =
    letters.length < MIN_LENGTH ? FALLBACK_CODE : letters.slice(0, BASE_LENGTH);
  const used = new Set(usedCodes);
  let code = base;
  for (let suffix = 2; used.has(code); suffix++) code = `${base}${suffix}`;
  return code;
}
