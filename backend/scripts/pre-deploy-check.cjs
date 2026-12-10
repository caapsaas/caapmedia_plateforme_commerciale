// Read-only pre-deploy safety checks executed before `prisma migrate deploy` in production.
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const UUID_MIGRATIONS = [
  '20261201160000_lot4_production_sav_secretariat_raci',
  '20261202100000_record_sequences',
  '20261203100000_order_receipt_numbers',
];

const INVENTORY_TABLES = [
  'subsidiaries',
  'users',
  'items',
  'contacts',
  'suppliers',
  'orders',
  'proformas',
  'financial_transactions',
];

/**
 * Validate local migration folders and return them sorted in Prisma execution order.
 */
function inspectMigrationsDir(migrationsDir) {
  if (!fs.existsSync(migrationsDir)) {
    return { dirs: [], blockers: [`Dossier introuvable : ${migrationsDir}`] };
  }

  const dirs = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const blockers = [];
  let prevLotTimestamp = '';

  for (const name of dirs) {
    const sqlPath = path.join(migrationsDir, name, 'migration.sql');
    if (!fs.existsSync(sqlPath)) {
      blockers.push(`Fichier migration.sql manquant dans ${name}.`);
    }
    if (!/^\d{8,14}_/.test(name)) {
      blockers.push(`Nom de migration invalide (préfixe date manquant) : ${name}.`);
    }
    if (name >= '20261128') {
      const match = /^(\d{14})_/.exec(name);
      if (!match) {
        blockers.push(`Timestamp 14 chiffres requis sur la migration : ${name}.`);
      } else if (match[1] <= prevLotTimestamp) {
        blockers.push(`Ordre chronologique invalide ou doublon détecté sur : ${name}.`);
      } else {
        prevLotTimestamp = match[1];
      }
    }
  }

  return { dirs, blockers };
}

async function tableExists(queryFn, tableName) {
  const res = await queryFn('SELECT to_regclass($1) IS NOT NULL AS exists', [
    `"${tableName}"`,
  ]);
  return Boolean(res.rows[0]?.exists);
}

async function columnExists(queryFn, tableName, columnName) {
  const res = await queryFn(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2
     LIMIT 1`,
    [tableName, columnName],
  );
  return res.rows.length > 0;
}

async function checkDecimalRates(queryFn, tableName, columnName, normalizeOverOne) {
  if (!(await columnExists(queryFn, tableName, columnName))) {
    return 0;
  }
  const expr = normalizeOverOne
    ? `CASE WHEN "${columnName}" > 1 THEN "${columnName}" / 100 ELSE "${columnName}" END`
    : `"${columnName}"`;
  const res = await queryFn(
    `SELECT COUNT(*)::int AS cnt FROM "${tableName}"
     WHERE "${columnName}" IS NOT NULL AND ABS(${expr}) >= 10`,
  );
  return Number(res.rows[0]?.cnt ?? 0);
}

async function checkSubsidiaryCodeSimulation(queryFn) {
  if (!(await tableExists(queryFn, 'subsidiaries'))) {
    return [];
  }
  const hasCode = await columnExists(queryFn, 'subsidiaries', 'code');
  const nullFilter = hasCode ? 'WHERE "code" IS NULL' : '';
  const res = await queryFn(
    `WITH cleaned AS (
       SELECT "id", REGEXP_REPLACE(
         UPPER(TRANSLATE(
           REGEXP_REPLACE("subsidiary_name", 'caap[[:space:]]*(media)?', '', 'gi'),
           'àâäçéèêëîïôöùûüÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ',
           'aaaceeeeiioouuuAAACEEEEIIOOUUU'
         )), '[^A-Z0-9]', '', 'g') AS letters
       FROM "subsidiaries" ${nullFilter}
     ), bases AS (
       SELECT "id",
         CASE WHEN LENGTH(letters) < 2 THEN 'FIL' ELSE LEFT(letters, 3) END AS base
       FROM cleaned
     ), ranked AS (
       SELECT "id", base || CASE WHEN ROW_NUMBER() OVER (PARTITION BY base ORDER BY "id") = 1 THEN '' ELSE ROW_NUMBER() OVER (PARTITION BY base ORDER BY "id")::text END AS generated_code
       FROM bases
     )
     SELECT generated_code, COUNT(*)::int AS cnt
     FROM ranked
     GROUP BY generated_code
     HAVING COUNT(*) > 1`,
  );
  return res.rows.map((r) => `${r.generated_code} (${r.cnt}x)`);
}

async function collectInventory(queryFn) {
  const inventory = {};
  for (const table of INVENTORY_TABLES) {
    if (await tableExists(queryFn, table)) {
      const res = await queryFn(`SELECT COUNT(*)::int AS cnt FROM "${table}"`);
      inventory[table] = Number(res.rows[0]?.cnt ?? 0);
    }
  }
  return inventory;
}

/**
 * Execute all read-only production safety checks before `prisma migrate deploy`.
 */
async function runPreDeployChecks(queryFn, options = {}) {
  const migrationsDir =
    options.migrationsDir || path.resolve(__dirname, '../prisma/migrations');
  const { dirs, blockers: dirBlockers } = inspectMigrationsDir(migrationsDir);
  const blockers = [...dirBlockers];
  const warnings = [];
  const info = [];

  // 1. PostgreSQL >= 12 required for multiple ALTER TYPE ... ADD VALUE in one migration.
  const verRes = await queryFn('SHOW server_version_num');
  const versionNum = Number(verRes.rows[0]?.server_version_num ?? 0);
  if (versionNum < 120000) {
    blockers.push(
      `PostgreSQL >= 12 requis (version détectée : ${versionNum}). Mettez PostgreSQL à niveau avant de déployer.`,
    );
  } else {
    info.push(`PostgreSQL compatible (server_version_num=${versionNum}).`);
  }

  // 2. Check Prisma migration table and list pending migrations.
  const hasMigrationsTable = await tableExists(queryFn, '_prisma_migrations');
  let appliedSet = new Set();
  if (!hasMigrationsTable) {
    blockers.push(
      'Table "_prisma_migrations" introuvable : cette base n\'est pas initialisée via Prisma Migrate. Faites un baseline ou restaurez un dump avant prisma migrate deploy.',
    );
  } else {
    const migRes = await queryFn(
      'SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"',
    );
    const failed = migRes.rows.filter(
      (row) => !row.finished_at && !row.rolled_back_at,
    );
    if (failed.length > 0) {
      blockers.push(
        `Migrations inachevées dans _prisma_migrations : ${failed.map((f) => f.migration_name).join(', ')}. Résolvez-les avec "npx prisma migrate resolve" avant déploiement.`,
      );
    }
    appliedSet = new Set(
      migRes.rows.filter((r) => r.finished_at).map((r) => r.migration_name),
    );
  }

  const pendingMigrations = dirs.filter((name) => !appliedSet.has(name));
  info.push(
    `Migrations détectées : ${dirs.length} au total, ${appliedSet.size} déjà appliquée(s), ${pendingMigrations.length} en attente.`,
  );

  // 3. Check gen_random_uuid() availability when any pending migration uses it.
  if (pendingMigrations.some((m) => UUID_MIGRATIONS.includes(m))) {
    const uuidRes = await queryFn(
      "SELECT to_regprocedure('gen_random_uuid()') AS fn_oid",
    );
    if (!uuidRes.rows[0]?.fn_oid) {
      blockers.push(
        'Fonction gen_random_uuid() absente (PostgreSQL 12 sans extension). Exécutez "CREATE EXTENSION IF NOT EXISTS pgcrypto;" avant prisma migrate deploy.',
      );
    }
  }

  // 4. VAT rate overflow guards (orders / sale / purchase_orders / expense_records -> DECIMAL(5,4)).
  if (pendingMigrations.includes('20261201090000_tax_kinds_and_regimes')) {
    const badOrders = await checkDecimalRates(
      queryFn,
      'orders',
      'tax_rate_value',
      true,
    );
    if (badOrders > 0) {
      blockers.push(
        `${badOrders} commande(s) ont un tax_rate_value hors plage DECIMAL(5,4) même après /100 (valeur >= 1000 ou <= -10). Corrigez-les avant migration.`,
      );
    }
    const badSales = await checkDecimalRates(queryFn, 'sale', 'tax_rate', true);
    if (badSales > 0) {
      blockers.push(
        `${badSales} vente(s) ont un tax_rate hors plage DECIMAL(5,4) même après /100. Corrigez-les avant migration.`,
      );
    }
  }

  if (
    pendingMigrations.includes('20261204090000_purchase_expense_vat_rate_precision')
  ) {
    const badPo = await checkDecimalRates(
      queryFn,
      'purchase_orders',
      'tax_rate',
      false,
    );
    if (badPo > 0) {
      blockers.push(
        `${badPo} bon(s) de commande fournisseur ont purchase_orders.tax_rate >= 10. Normalisez-les : UPDATE "purchase_orders" SET "tax_rate" = "tax_rate" / 100 WHERE "tax_rate" > 1;`,
      );
    }
    const badExp = await checkDecimalRates(
      queryFn,
      'expense_records',
      'tax_rate',
      false,
    );
    if (badExp > 0) {
      blockers.push(
        `${badExp} charge(s) ont expense_records.tax_rate >= 10. Normalisez-les : UPDATE "expense_records" SET "tax_rate" = "tax_rate" / 100 WHERE "tax_rate" > 1;`,
      );
    }
  }

  // 5. Subsidiaries code uniqueness & backfill check.
  if (
    pendingMigrations.includes('20261130120000_lot3_commercial_invoicing_portal') &&
    (await columnExists(queryFn, 'subsidiaries', 'code'))
  ) {
    const dupCodes = await queryFn(
      'SELECT "code", COUNT(*)::int AS cnt FROM "subsidiaries" WHERE "code" IS NOT NULL GROUP BY "code" HAVING COUNT(*) > 1',
    );
    if (dupCodes.rows.length > 0) {
      blockers.push(
        `Doublons détectés sur subsidiaries.code : ${dupCodes.rows.map((r) => `${r.code} (${r.cnt}x)`).join(', ')}.`,
      );
    }
  }

  if (pendingMigrations.includes('20261201120000_document_withholdings')) {
    const collisions = await checkSubsidiaryCodeSimulation(queryFn);
    if (collisions.length > 0) {
      blockers.push(
        `Collision simulée lors du backfill subsidiaries.code : ${collisions.join(', ')}. Renseignez manuellement les codes filiales distincts avant déploiement.`,
      );
    }
  }

  // 6. Employees <-> Users unique link checks (case-insensitive email collision guard).
  if (
    pendingMigrations.includes(
      '20261201160000_lot4_production_sav_secretariat_raci',
    ) &&
    (await tableExists(queryFn, 'employees')) &&
    (await tableExists(queryFn, 'users'))
  ) {
    const dupEmpEmails = await queryFn(
      `SELECT LOWER(e."email") AS email_key, e."subsidiary_id", COUNT(*)::int AS cnt
       FROM "employees" e
       WHERE EXISTS (
         SELECT 1 FROM "users" u
         WHERE LOWER(u."email") = LOWER(e."email")
           AND u."subsidiary_id" = e."subsidiary_id"
       )
       GROUP BY LOWER(e."email"), e."subsidiary_id"
       HAVING COUNT(*) > 1`,
    );
    if (dupEmpEmails.rows.length > 0) {
      blockers.push(
        `Doublons d'e-mail employé (insensible à la casse) correspondant à un utilisateur sur la même filiale : ${dupEmpEmails.rows.map((r) => r.email_key).join(', ')}. Corrigez les e-mails employés avant la migration Lot 4 (index unique employees_user_id_key).`,
      );
    }

    if (await columnExists(queryFn, 'employees', 'user_id')) {
      const dupLinks = await queryFn(
        'SELECT "user_id", COUNT(*)::int AS cnt FROM "employees" WHERE "user_id" IS NOT NULL GROUP BY "user_id" HAVING COUNT(*) > 1',
      );
      if (dupLinks.rows.length > 0) {
        blockers.push(
          `Doublons existants sur employees.user_id : ${dupLinks.rows.map((r) => `${r.user_id} (${r.cnt}x)`).join(', ')}.`,
        );
      }
      const orphanLinks = await queryFn(
        'SELECT COUNT(*)::int AS cnt FROM "employees" e WHERE e."user_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = e."user_id")',
      );
      if (Number(orphanLinks.rows[0]?.cnt ?? 0) > 0) {
        blockers.push(
          `${orphanLinks.rows[0].cnt} employé(s) pointent vers un user_id inexistant dans users.`,
        );
      }
    }

    if (await tableExists(queryFn, 'company_documents')) {
      const badDocs = await queryFn(
        'SELECT COUNT(*)::int AS cnt FROM "company_documents" WHERE "file_url" IS NULL OR "document_name" IS NULL',
      );
      if (Number(badDocs.rows[0]?.cnt ?? 0) > 0) {
        blockers.push(
          `${badDocs.rows[0].cnt} document(s) dans company_documents ont file_url ou document_name NULL.`,
        );
      }
    }
  }

  if (pendingMigrations.length > 0) {
    warnings.push(
      'Rappel sécurité : effectuez une sauvegarde pg_dump avant d\'appliquer les migrations en attente.',
    );
  }

  const inventory = await collectInventory(queryFn);
  return {
    ok: blockers.length === 0,
    blockers,
    warnings,
    info,
    pendingMigrations,
    appliedCount: appliedSet.size,
    inventory,
  };
}

function formatReport(report) {
  const lines = ['=== Contrôle pré-déploiement Base de Données ==='];
  for (const line of report.info) lines.push(`[INFO] ${line}`);
  const counts = Object.entries(report.inventory)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  if (counts) lines.push(`[INFO] Données existantes : ${counts}`);
  for (const w of report.warnings) lines.push(`[ALERTE] ${w}`);
  for (const b of report.blockers) lines.push(`[BLOQUANT] ${b}`);
  lines.push(
    report.ok
      ? '[OK] Aucune anomalie bloquante détectée. Compatible avec prisma migrate deploy sans reset.'
      : `[ECHEC] ${report.blockers.length} point(s) bloquant(s) à corriger avant prisma migrate deploy.`,
  );
  return lines.join('\n');
}

async function main() {
  require('dotenv').config({ quiet: true });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error(
      '[BLOQUANT] DATABASE_URL absent : définissez DATABASE_URL avant de contrôler la base de données.',
    );
    process.exit(1);
  }

  const pool = new Pool({ connectionString });
  try {
    const report = await runPreDeployChecks((sql, params) =>
      pool.query(sql, params),
    );
    console.log(formatReport(report));
    if (!report.ok) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[BLOQUANT] Erreur lors du contrôle pré-déploiement :', err.message);
    process.exit(1);
  });
}

module.exports = {
  inspectMigrationsDir,
  runPreDeployChecks,
  formatReport,
};
