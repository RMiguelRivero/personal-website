/**
 * The few Node built-ins that src/lib/sampleDb.ts uses (dev and local checks only), typed by hand:
 * the project has no Node type definitions (@types/node), like astro.config.mjs, which reads
 * `process` through an alias. Only what is used here is declared.
 */
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
}

declare module 'node:sqlite' {
  type SqliteValue = string | number | bigint | null | Uint8Array;

  export class StatementSync {
    /** Rows as arrays of column values instead of objects. */
    setReturnArrays(enabled: boolean): void;
    all(...params: SqliteValue[]): unknown[];
    run(...params: SqliteValue[]): unknown;
  }

  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}

declare module 'node:test' {
  export function test(name: string, fn: () => void | Promise<void>): void;
}

declare module 'node:assert/strict' {
  const assert: {
    equal(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
  };
  export default assert;
}
