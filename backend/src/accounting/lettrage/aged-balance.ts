const DAY_MS = 24 * 60 * 60 * 1000;
const CENT = 100;

/** Tranches d'ancienneté usuelles d'une balance âgée (en jours). */
export const AGE_BUCKETS = [
  { key: 'notDue', maxDays: 30 },
  { key: 'days31to60', maxDays: 60 },
  { key: 'days61to90', maxDays: 90 },
  { key: 'over90', maxDays: Number.POSITIVE_INFINITY },
] as const;

export type AgeBucketKey = (typeof AGE_BUCKETS)[number]['key'];

export interface OpenLine {
  entryDate: Date;
  debitAmount: number;
  creditAmount: number;
  thirdPartyKey: string;
  thirdPartyName: string;
}

export interface AgedBalanceRow {
  thirdPartyKey: string;
  thirdPartyName: string;
  buckets: Record<AgeBucketKey, number>;
  total: number;
}

const round = (value: number) => Math.round(value * CENT) / CENT;

export function bucketFor(entryDate: Date, asOf: Date): AgeBucketKey {
  const ageDays = Math.floor((asOf.getTime() - entryDate.getTime()) / DAY_MS);
  const bucket = AGE_BUCKETS.find((candidate) => ageDays <= candidate.maxDays);
  return (bucket ?? AGE_BUCKETS[AGE_BUCKETS.length - 1]).key;
}

function emptyBuckets(): Record<AgeBucketKey, number> {
  return { notDue: 0, days31to60: 0, days61to90: 0, over90: 0 };
}

/**
 * Regroupe les lignes non lettrées par tiers et par ancienneté. Le solde est
 * débit − crédit : positif = créance (411), négatif = dette (401).
 */
export function buildAgedBalance(
  lines: OpenLine[],
  asOf: Date,
): AgedBalanceRow[] {
  const rows = new Map<string, AgedBalanceRow>();
  for (const line of lines) {
    const row = rows.get(line.thirdPartyKey) ?? {
      thirdPartyKey: line.thirdPartyKey,
      thirdPartyName: line.thirdPartyName,
      buckets: emptyBuckets(),
      total: 0,
    };
    const balance = line.debitAmount - line.creditAmount;
    const bucket = bucketFor(line.entryDate, asOf);
    row.buckets[bucket] = round(row.buckets[bucket] + balance);
    row.total = round(row.total + balance);
    rows.set(line.thirdPartyKey, row);
  }
  return [...rows.values()]
    .filter((row) => row.total !== 0)
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}
