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
