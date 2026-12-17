/**
 * Keeps the dashboard's rows in Vercel's Runtime Cache for five minutes, so page loads and filter
 * clicks within that time skip the database. Server side only, and never a CDN cache: the page
 * sits behind Basic Auth, so its data must not be shared between visitors at the edge. Deleting a
 * visit drops the entry (invalidateDashboardRows), so the next load reads Turso.
 *
 * The Runtime Cache is per region and shared by every Hobby project in that region, so the
 * namespace keeps our keys apart. Entries survive deploys, so the key carries a version: bump it
 * whenever the shape of DashboardRows changes. In `pnpm dev`, @vercel/functions falls back to an
 * in-memory cache.
 */
import { getCache } from '@vercel/functions';
import { type DashboardRows, fetchDashboardRows, rowsSince } from './dashboardRows';

/*
 * Gzip and base64 with web-standard APIs (CompressionStream, btoa), which Node has too: the
 * project has no Node type definitions. Gzip shrinks the rows' JSON about eight times.
 */
const pipe = async (
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  // In chunks: String.fromCharCode takes its bytes as arguments, and those are limited.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const encode = async (rows: DashboardRows) =>
  toBase64(
    await pipe(new TextEncoder().encode(JSON.stringify(rows)), new CompressionStream('gzip')),
  );
const decode = async (text: string) =>
  JSON.parse(
    new TextDecoder().decode(await pipe(fromBase64(text), new DecompressionStream('gzip'))),
  ) as DashboardRows;

/** Bump the version when DashboardRows changes shape: old entries would decode wrongly. */
const KEY = 'dashboard-rows-v1';
const NAMESPACE = 'rivero-cv-analytics';
const TTL_SECONDS = 300;
/** Upper bound on the stored text, well under the cache's item size limit. */
const MAX_CHARS = 1_900_000;

type Db = { url: string; authToken: string };

const cacheOf = () => getCache({ namespace: NAMESPACE });

/** The cached rows, or undefined when there are none. Cache errors are logged, not thrown. */
const readCache = async (): Promise<DashboardRows | undefined> => {
  try {
    const value = await cacheOf().get(KEY);
    if (typeof value !== 'string') return undefined;
    return await decode(value);
  } catch (error) {
    console.error('analytics cache read', error instanceof Error ? error.message : error);
    return undefined;
  }
};

/** Stores the rows as base64 of gzipped JSON. Cache errors are logged, not thrown. */
const writeCache = async (rows: DashboardRows): Promise<void> => {
  const encoded = await encode(rows);
  if (encoded.length > MAX_CHARS) {
    console.warn(`analytics cache: ${encoded.length} characters, too big to store; not cached`);
    return;
  }
  try {
    await cacheOf().set(KEY, encoded, { name: 'analytics dashboard rows', ttl: TTL_SECONDS });
  } catch (error) {
    console.error('analytics cache write', error instanceof Error ? error.message : error);
  }
};

/**
 * The dashboard rows: from the cache when it holds rows that cover the range now, otherwise read
 * from Turso and stored. `refresh` skips the cache. Throws when Turso fails.
 */
export async function getDashboardRows(
  db: Db,
  now = Date.now(),
  { refresh = false }: { refresh?: boolean } = {},
): Promise<{ rows: DashboardRows; cached: boolean }> {
  if (!refresh) {
    const hit = await readCache();
    if (hit && hit.since <= rowsSince(now)) return { rows: hit, cached: true };
  }
  const rows = await fetchDashboardRows(db, now);
  await writeCache(rows);
  return { rows, cached: false };
}

/** Drops the cached rows so the next dashboard load reads Turso. Cache errors are logged, not thrown. */
export async function invalidateDashboardRows(): Promise<void> {
  try {
    await cacheOf().delete(KEY);
  } catch (error) {
    console.error('analytics cache delete', error instanceof Error ? error.message : error);
  }
}
