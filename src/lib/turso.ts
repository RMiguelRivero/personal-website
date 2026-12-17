/**
 * Minimal Turso client over its SQL-over-HTTP API (POST /v2/pipeline), so the project needs
 * no database driver. See https://docs.turso.tech/sdk/http/reference
 */

export type SqlValue = string | number | boolean | null | undefined;
export interface Statement {
  sql: string;
  args?: SqlValue[];
}

type Arg =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string };

/** Integers travel as strings so 64-bit values keep their precision. */
const toArg = (value: SqlValue): Arg => {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value };
  }
  return { type: 'text', value };
};

/** Turso hands out libsql:// URLs. The HTTP API is the same host over https. */
const pipelineUrl = (databaseUrl: string) =>
  `${databaseUrl.replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '')}/v2/pipeline`;

interface PipelineResult {
  type: 'ok' | 'error';
  error?: { message?: string };
  response?: {
    type: string;
    result?: { rows?: { type: string; value?: string | number | null }[][] };
  };
}

/** The result of a Hrana `batch` request: one entry per step, null when the step did not run. */
interface BatchPipelineResult {
  type: 'ok' | 'error';
  error?: { message?: string };
  response?: {
    type: string;
    result?: {
      step_results: ({ affected_row_count?: number } | null)[];
      step_errors: ({ message?: string } | null)[];
    };
  };
}

/** Values of one result row. Integers come back as strings, as they are sent. */
export type Row = (string | number | null)[];

/**
 * Runs the statements in order, in one round trip. Each statement commits on its own (a
 * multi-row INSERT is still all-or-nothing). Returns each statement's rows, in order (empty for
 * writes). Throws when the request fails or any statement errors.
 */
export async function runBatch(
  config: { url: string; authToken: string; timeoutMs?: number },
  statements: Statement[],
): Promise<Row[][]> {
  if (statements.length === 0) return [];
  const execute = (sql: string, args?: SqlValue[]) => ({
    type: 'execute',
    stmt: args ? { sql, args: args.map(toArg) } : { sql },
  });
  const requests = [...statements.map((s) => execute(s.sql, s.args)), { type: 'close' }];

  const res = await fetch(pipelineUrl(config.url), {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.authToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
    signal: AbortSignal.timeout(config.timeoutMs ?? 3000),
  });
  if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);

  const data = (await res.json()) as { results?: PipelineResult[] };
  const failed = data.results?.find((r) => r.type === 'error');
  if (failed) throw new Error(`Turso: ${failed.error?.message ?? 'statement failed'}`);

  // The last result belongs to the `close` request.
  return (data.results ?? [])
    .slice(0, statements.length)
    .map((r) =>
      (r.response?.result?.rows ?? []).map((row) => row.map((cell) => cell.value ?? null)),
    );
}

/**
 * Runs the statements as ONE transaction in one round trip (Hrana `batch` request with
 * conditions): BEGIN, each statement only if the previous step succeeded, COMMIT only if the last
 * statement succeeded, ROLLBACK otherwise. Returns the affected row count of each statement.
 * Throws when the request fails or any step errors; then nothing was committed.
 */
export async function runTransaction(
  config: { url: string; authToken: string; timeoutMs?: number },
  statements: Statement[],
): Promise<number[]> {
  const n = statements.length;
  // Step 0 is BEGIN; statement i (1..n) is step i and runs only if step i - 1 succeeded.
  const steps = [
    { stmt: { sql: 'BEGIN' } },
    ...statements.map((s, i) => ({
      stmt: { sql: s.sql, args: (s.args ?? []).map(toArg) },
      condition: { type: 'ok', step: i },
    })),
    { stmt: { sql: 'COMMIT' }, condition: { type: 'ok', step: n } },
    { stmt: { sql: 'ROLLBACK' }, condition: { type: 'not', cond: { type: 'ok', step: n + 1 } } },
  ];

  const res = await fetch(pipelineUrl(config.url), {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.authToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ type: 'batch', batch: { steps } }, { type: 'close' }] }),
    signal: AbortSignal.timeout(config.timeoutMs ?? 5000),
  });
  if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);

  const data = (await res.json()) as { results?: BatchPipelineResult[] };
  const first = data.results?.[0];
  if (!first || first.type === 'error') {
    throw new Error(`Turso: ${first?.error?.message ?? 'batch failed'}`);
  }

  const stepErrors = first.response?.result?.step_errors ?? [];
  // The ROLLBACK step (index n + 2) errors when there was nothing to roll back: not a failure.
  const failed = stepErrors
    .slice(0, n + 2)
    .find((e): e is { message?: string } => e !== null && e !== undefined);
  if (failed) throw new Error(`Turso: ${failed.message ?? 'statement failed'}`);

  const stepResults = first.response?.result?.step_results ?? [];
  if (stepResults[n + 1] === null || stepResults[n + 1] === undefined) {
    throw new Error('Turso: transaction was not committed');
  }
  return stepResults.slice(1, n + 1).map((s) => Number(s?.affected_row_count ?? 0));
}
