const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  inspectMigrationsDir,
  runPreDeployChecks,
  formatReport,
} = require('../scripts/pre-deploy-check.cjs');

const REAL_MIGRATIONS_DIR = path.resolve(__dirname, '../prisma/migrations');

function createFakeQuery(handlers = {}) {
  return async (sql, params = []) => {
    for (const [pattern, handler] of Object.entries(handlers)) {
      if (sql.includes(pattern)) {
        return typeof handler === 'function' ? handler(sql, params) : handler;
      }
    }
    if (sql.includes('SHOW server_version_num')) {
      return { rows: [{ server_version_num: '160004' }] };
    }
    if (sql.includes('to_regclass') && params[0] === '"_prisma_migrations"') {
      return { rows: [{ exists: true }] };
    }
    if (sql.includes('to_regclass')) {
      return { rows: [{ exists: true }] };
    }
    if (sql.includes('information_schema.columns')) {
      return { rows: [{ '?column?': 1 }] };
    }
    if (sql.includes('FROM "_prisma_migrations"')) {
      return { rows: [] };
    }
    if (sql.includes('gen_random_uuid')) {
      return { rows: [{ fn_oid: '1234' }] };
    }
    if (sql.includes('COUNT(*)::int AS cnt')) {
      return { rows: [{ cnt: 0 }] };
    }
    return { rows: [] };
  };
}

test('real prisma/migrations directory is strictly valid and ordered', () => {
  const { dirs, blockers } = inspectMigrationsDir(REAL_MIGRATIONS_DIR);
  assert.equal(blockers.length, 0, blockers.join('; '));
  assert.ok(dirs.length >= 136);
});

test('inspectMigrationsDir detects duplicate lot timestamps or missing migration.sql', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caap-mig-'));
  try {
    fs.mkdirSync(path.join(tmpDir, '20261201120000_first'));
    fs.writeFileSync(
      path.join(tmpDir, '20261201120000_first', 'migration.sql'),
      '-- ok',
    );
    fs.mkdirSync(path.join(tmpDir, '20261201120000_dup'));
    const { blockers } = inspectMigrationsDir(tmpDir);
    assert.ok(blockers.some((b) => b.includes('migration.sql manquant')));
    assert.ok(blockers.some((b) => b.includes('Ordre chronologique invalide')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('blocks deploy on PostgreSQL < 12, failed migrations, and overflow VAT rates', async () => {
  const query = createFakeQuery({
    'SHOW server_version_num': { rows: [{ server_version_num: '110022' }] },
    'FROM "_prisma_migrations"': {
      rows: [
        {
          migration_name: '20261128120000_lot1_governance_cameroon_audit',
          finished_at: null,
          rolled_back_at: null,
        },
      ],
    },
    'FROM "orders"': (sql) =>
      sql.includes('tax_rate_value')
        ? { rows: [{ cnt: 2 }] }
        : { rows: [{ cnt: 5 }] },
  });

  const report = await runPreDeployChecks(query, {
    migrationsDir: REAL_MIGRATIONS_DIR,
  });
  assert.equal(report.ok, false);
  assert.ok(report.blockers.some((b) => b.includes('PostgreSQL >= 12')));
  assert.ok(report.blockers.some((b) => b.includes('Migrations inachevées')));
  assert.ok(report.blockers.some((b) => b.includes('2 commande(s)')));
});

test('blocks deploy on case-insensitive duplicate employee emails matching users', async () => {
  const query = createFakeQuery({
    'FROM "employees" e': (sql) =>
      sql.includes('LOWER(e."email")')
        ? { rows: [{ email_key: 'jean@caapmedia.com', subsidiary_id: 's1', cnt: 2 }] }
        : { rows: [{ cnt: 0 }] },
  });

  const report = await runPreDeployChecks(query, {
    migrationsDir: REAL_MIGRATIONS_DIR,
  });
  assert.equal(report.ok, false);
  assert.ok(
    report.blockers.some((b) => b.includes('jean@caapmedia.com')),
  );
});

test('passes cleanly when all checks succeed and formats clear French report', async () => {
  const allDirs = inspectMigrationsDir(REAL_MIGRATIONS_DIR).dirs;
  const query = createFakeQuery({
    'FROM "_prisma_migrations"': {
      rows: allDirs.map((migration_name) => ({
        migration_name,
        finished_at: new Date().toISOString(),
        rolled_back_at: null,
      })),
    },
    'FROM "orders"': { rows: [{ cnt: 42 }] },
  });

  const report = await runPreDeployChecks(query, {
    migrationsDir: REAL_MIGRATIONS_DIR,
  });
  assert.equal(report.ok, true);
  assert.equal(report.pendingMigrations.length, 0);
  const text = formatReport(report);
  assert.match(text, /\[OK\] Aucune anomalie bloquante détectée/);
  assert.match(text, /orders=42/);
});
