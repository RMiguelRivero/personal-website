/**
 * Runs the real row statements (src/lib/dashboardRows.ts) on the made-up tables from
 * src/lib/dashboardSample.ts, in an in-memory SQLite database, so `pnpm dev` exercises the same SQL
 * and TypeScript as production. Dev only: this file is never imported on a production path, only
 * behind `import.meta.env.DEV`.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { type DashboardRows, decodeRows, rowStatements, rowsSince } from './dashboardRows';
import { type SampleTables, sampleTables } from './dashboardSample';
import { buildVisit, type VisitDetail, visitStatements } from './visitDetail';
import { type Row, type SqlValue, type Statement } from './turso';

/** Columns of each table, in the order the sample rows are inserted. */
const columns: Record<keyof SampleTables, string[]> = {
  visits: [
    'visit',
    'visitor',
    'country',
    'city',
    'browser',
    'os',
    'browser_lang',
    'referrer',
    'ref',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'ts',
  ],
  events: ['ts', 'visit', 'path', 'lang', 'device', 'name', 'props'],
  vitals: [
    'ts',
    'visit',
    'path',
    'lang',
    'device',
    'conn',
    'metric',
    'value',
    'rating',
    'nav',
    'attribution',
  ],
  errors: [
    'ts',
    'visit',
    'path',
    'lang',
    'device',
    'conn',
    'kind',
    'message',
    'file',
    'line',
    'col',
  ],
};

/** A value as SQLite takes it: booleans become 0 or 1, missing values NULL. */
const sqlArg = (value: SqlValue): string | number | null => {
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value ?? null;
};

/** Runs each statement in order and returns its rows, the same shape Turso gives. */
export function runSqlite(db: DatabaseSync, statements: Statement[]): Row[][] {
  return statements.map(({ sql, args = [] }) => {
    const statement = db.prepare(sql);
    statement.setReturnArrays(true);
    const rows = statement.all(...args.map(sqlArg)) as unknown[][];
    return rows.map((row) =>
      row.map((cell) => (cell === undefined ? null : (cell as string | number | null))),
    );
  });
}

/** An in-memory database with db/schema.sql applied and the sample rows inserted. */
export function openSampleDb(tables: SampleTables): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8'));
  db.exec('BEGIN');
  try {
    for (const table of Object.keys(columns) as (keyof SampleTables)[]) {
      const names = columns[table];
      const insert = db.prepare(
        `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      );
      for (const row of tables[table]) insert.run(...names.map((name) => sqlArg(row[name])));
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return db;
}

/** The dashboard rows for the sample, as the real path would read them for the range ending `now`. */
export function sampleRows(now = Date.now()): DashboardRows {
  const db = openSampleDb(sampleTables(now));
  try {
    const since = rowsSince(now);
    return decodeRows(runSqlite(db, rowStatements(since)), since, now);
  } finally {
    db.close();
  }
}

/** One page view of the sample, as the real path would read it from Turso. */
export function sampleVisit(visit: string, now = Date.now()): VisitDetail | null {
  const db = openSampleDb(sampleTables(now));
  try {
    return buildVisit(runSqlite(db, visitStatements(visit)));
  } finally {
    db.close();
  }
}
