import type { APIRoute } from 'astro';
import { TURSO_AUTH_TOKEN, TURSO_DATABASE_URL, VERCEL_ENV } from 'astro:env/server';
import * as z from 'zod';
import {
  BROWSER_LANG,
  CAMPAIGN_VALUE,
  REFERRER_HOST,
  engagedBuckets,
  formResults,
  navSources,
  cvSources,
  sectionIds,
  socialNetworks,
} from '../../lib/analytics';
import { runBatch, type SqlValue, type Statement } from '../../lib/turso';
import { browserFamily, osFamily } from '../../lib/userAgent';

export const prerender = false;

/**
 * Receives the browser reports from src/components/Tracker.astro (engagement events, Web Vitals
 * and JS errors) and stores them in Turso (db/schema.sql), together with a monthly visitor hash
 * (see "Visitor hash" below). It always answers 204, so it never
 * tells a caller whether a report was stored.
 *
 * - Production: writes to Turso. If the write fails, or the database is not configured, the
 *   batch goes to the runtime logs instead, so nothing is lost silently.
 * - `astro dev`: validates and prints to the terminal, never writes.
 * - Preview: does nothing.
 */
const MAX_BODY = 16384;
/** Offsets are milliseconds since the page loaded. A day is far more than any real visit. */
const MAX_OFFSET = 86_400_000;

/** Crawlers, headless browsers and test tools would skew the numbers. Used for this test only. */
const BOT_UA =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|prerender|preview|facebookexternalhit|curl|wget|python|httpclient|axios|node-fetch|go-http/i;

const noContent = () => new Response(null, { status: 204 });

// z.object strips keys it does not list, so only these fields are ever stored.
const ms = z.number().min(0).max(120000);
const text = z.string().max(200);
const offset = z.number().min(0).max(MAX_OFFSET);
const rating = z.enum(['good', 'needs-improvement', 'poor']);
const nav = z.enum([
  'navigate',
  'reload',
  'back-forward',
  'back-forward-cache',
  'prerender',
  'restore',
  'soft-navigation',
]);
const loadState = z.enum(['loading', 'dom-interactive', 'dom-content-loaded', 'complete']);

/* ---------- Web Vitals ---------- */

/** Fields every metric may carry. Each metric adds its own attribution fields below. */
const common = { rating, nav: nav.optional() };

const LCPMetric = z.object({
  name: z.literal('LCP'),
  value: ms,
  ...common,
  target: text.optional(),
  url: text.optional(),
  timeToFirstByte: ms.optional(),
  resourceLoadDelay: ms.optional(),
  resourceLoadDuration: ms.optional(),
  elementRenderDelay: ms.optional(),
});

const INPMetric = z.object({
  name: z.literal('INP'),
  value: ms,
  ...common,
  target: text.optional(),
  interactionType: z.enum(['pointer', 'keyboard']).optional(),
  inputDelay: ms.optional(),
  processingDuration: ms.optional(),
  presentationDelay: ms.optional(),
  loadState: loadState.optional(),
});

const CLSMetric = z.object({
  name: z.literal('CLS'),
  value: z.number().min(0).max(100),
  ...common,
  target: text.optional(),
  loadState: loadState.optional(),
});

const FCPMetric = z.object({
  name: z.literal('FCP'),
  value: ms,
  ...common,
  timeToFirstByte: ms.optional(),
  firstByteToFCP: ms.optional(),
  loadState: loadState.optional(),
});

const TTFBMetric = z.object({
  name: z.literal('TTFB'),
  value: ms,
  ...common,
  waitingDuration: ms.optional(),
  cacheDuration: ms.optional(),
  dnsDuration: ms.optional(),
  connectionDuration: ms.optional(),
  requestDuration: ms.optional(),
});

const Metric = z.discriminatedUnion('name', [
  LCPMetric,
  INPMetric,
  CLSMetric,
  FCPMetric,
  TTFBMetric,
]);

/* ---------- Engagement events ---------- */

const section = z.enum(sectionIds);
const langCode = z.enum(['en', 'es']);

const Event = z.discriminatedUnion('name', [
  z.object({
    name: z.literal('engaged_time'),
    at: offset,
    seconds: z
      .int()
      .min(0)
      .max(MAX_OFFSET / 1000),
    bucket: z.enum(engagedBuckets),
    max_scroll: z.int().min(0).max(100),
  }),
  z.object({ name: z.literal('section_view'), at: offset, section }),
  z.object({
    name: z.literal('job_expand'),
    at: offset,
    // A job id from the resume files, e.g. "casumo-senior".
    job: z.string().regex(/^[a-z0-9-]{1,60}$/),
    current: z.boolean(),
  }),
  z.object({
    name: z.literal('contact_social_click'),
    at: offset,
    network: z.enum(socialNetworks),
  }),
  z.object({ name: z.literal('contact_form_start'), at: offset }),
  z.object({ name: z.literal('contact_form_submit'), at: offset, result: z.enum(formResults) }),
  z.object({
    name: z.literal('nav_click'),
    at: offset,
    target: section,
    source: z.enum(navSources),
  }),
  z.object({ name: z.literal('language_switch'), at: offset, from: langCode, to: langCode }),
  z.object({ name: z.literal('page_print'), at: offset }),
  z.object({ name: z.literal('cv_download'), at: offset, source: z.enum(cvSources) }),
]);

const campaignValue = z.string().regex(CAMPAIGN_VALUE).optional();

/* ---------- JS errors ---------- */

const ErrorReport = z.object({
  at: offset,
  kind: z.enum(['error', 'rejection']),
  message: z.string().min(1).max(200),
  // A same-origin path, as the client sends it.
  file: z.string().max(200).startsWith('/').optional(),
  line: z.int().min(0).max(1e7).optional(),
  col: z.int().min(0).max(1e7).optional(),
});

/* ---------- Batch ---------- */

const Batch = z
  .object({
    // Random per page load (crypto.randomUUID in the browser).
    visit: z.string().regex(/^[A-Za-z0-9-]{8,40}$/),
    path: z.enum(['/', '/es', '/es/']),
    lang: langCode,
    device: z.enum(['mobile', 'tablet', 'desktop']),
    conn: z
      .string()
      .max(10)
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    // Where the visit came from: referring hostname, `ref`/`utm_*` from the address, and the
    // browser's language. The same in every batch of a page view; stored with the first one.
    referrer: z.string().regex(REFERRER_HOST).optional(),
    campaign: z
      .object({
        ref: campaignValue,
        utm_source: campaignValue,
        utm_medium: campaignValue,
        utm_campaign: campaignValue,
      })
      .optional(),
    browserLang: z.string().regex(BROWSER_LANG).optional(),
    // When the batch left the browser, in ms since page load. Turns each `at` into a timestamp
    // without trusting the visitor's clock.
    sent: offset,
    vitals: z
      .array(Metric)
      .max(5)
      .refine((list) => new Set(list.map((m) => m.name)).size === list.length, {
        error: 'duplicate metric',
      })
      .optional(),
    events: z.array(Event).max(50).optional(),
    errors: z.array(ErrorReport).max(5).optional(),
  })
  .refine((b) => Boolean(b.vitals?.length || b.events?.length || b.errors?.length), {
    error: 'empty batch',
  });

type Batch = z.infer<typeof Batch>;

/** One multi-row INSERT: `count` rows of `columns` placeholders. */
const insert = (head: string, columns: number, rows: SqlValue[][], tail = ''): Statement => {
  const row = `(${Array(columns).fill('?').join(', ')})`;
  return {
    sql: `${head} VALUES ${rows.map(() => row).join(', ')}${tail}`,
    args: rows.flat(),
  };
};

const toStatements = (batch: Batch, now: number): Statement[] => {
  const { visit, path, lang, device, conn, sent } = batch;
  // An `at` after `sent` would be a client bug: clamp it so the timestamp never lands in the future.
  const tsOf = (at: number) => now - Math.max(0, sent - at);
  const statements: Statement[] = [];

  if (batch.events?.length) {
    const head = 'INSERT INTO events (ts, visit, path, lang, device, name, props)';
    const toRow = ({ name, at, ...props }: NonNullable<Batch['events']>[number]) => [
      tsOf(at),
      visit,
      path,
      lang,
      device,
      name,
      Object.keys(props).length ? JSON.stringify(props) : null,
    ];
    const engaged = batch.events.filter((e) => e.name === 'engaged_time');
    const others = batch.events.filter((e) => e.name !== 'engaged_time');

    if (others.length) statements.push(insert(head, 7, others.map(toRow)));
    // engaged_time carries the running total and is sent on every hide: keep one row per page
    // view and only ever move it forward, in case two beacons arrive out of order.
    for (const event of engaged) {
      statements.push(
        insert(
          head,
          7,
          [toRow(event)],
          " ON CONFLICT (visit) WHERE name = 'engaged_time' DO UPDATE SET ts = excluded.ts," +
            ' props = excluded.props' +
            " WHERE json_extract(excluded.props, '$.seconds') >= json_extract(events.props, '$.seconds')",
        ),
      );
    }
  }

  if (batch.vitals?.length) {
    const rows = batch.vitals.map(({ name, value, rating, nav, ...attribution }) => [
      now,
      visit,
      path,
      lang,
      device,
      conn,
      name,
      value,
      rating,
      nav,
      Object.keys(attribution).length ? JSON.stringify(attribution) : null,
    ]);
    statements.push(
      insert(
        'INSERT INTO vitals (ts, visit, path, lang, device, conn, metric, value, rating, nav, attribution)',
        11,
        rows,
        // A later report of the same metric for this page view replaces the earlier one.
        ' ON CONFLICT (visit, metric) DO UPDATE SET ts = excluded.ts, value = excluded.value,' +
          ' rating = excluded.rating, attribution = excluded.attribution',
      ),
    );
  }

  if (batch.errors?.length) {
    const rows = batch.errors.map((e) => [
      tsOf(e.at),
      visit,
      path,
      lang,
      device,
      conn,
      e.kind,
      e.message,
      e.file,
      e.line,
      e.col,
    ]);
    statements.push(
      insert(
        'INSERT INTO errors (ts, visit, path, lang, device, conn, kind, message, file, line, col)',
        11,
        rows,
      ),
    );
  }

  return statements;
};

/* ---------- Visitor hash ---------- */

/**
 * Recognizes a returning browser within one calendar month without storing anything on it:
 * visitor = SHA-256(salt + IP address + user agent), truncated. The salt is random, kept in the
 * `salts` table for the current UTC month only, and the previous month's salt is deleted, so a
 * visitor cannot be linked across months and the hash cannot be turned back into an IP address.
 */
type Db = { url: string; authToken: string };

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

/** UTC month, "YYYY-MM". */
const periodOf = (now: number) => new Date(now).toISOString().slice(0, 7);
const randomSalt = () => hex(crypto.getRandomValues(new Uint8Array(32)));

// Fluid compute reuses warm instances, so most requests skip the database round trip for the salt.
let saltCache: { period: string; salt: string } | undefined;

const currentSalt = async (db: Db, now: number): Promise<string> => {
  const period = periodOf(now);
  if (saltCache?.period === period) return saltCache.salt;
  // Race-safe across instances: the first insert of the month wins and everyone reads it back.
  const [, , rows] = await runBatch(db, [
    {
      sql: 'INSERT INTO salts (period, salt) VALUES (?, ?) ON CONFLICT (period) DO NOTHING',
      args: [period, randomSalt()],
    },
    // Only older months: an instance whose clock lags a moment must not delete the new salt.
    { sql: 'DELETE FROM salts WHERE period < ?', args: [period] },
    { sql: 'SELECT salt FROM salts WHERE period = ?', args: [period] },
  ]);
  const salt = rows?.[0]?.[0];
  if (typeof salt !== 'string') throw new Error('salt missing');
  saltCache = { period, salt };
  return salt;
};

/** In `astro dev` there is no database: a salt per server process is enough to see the hash. */
const devSalt = randomSalt();

const visitorHash = async (salt: string, ip: string, userAgent: string) =>
  hex(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${ip}|${userAgent}`)),
  ).slice(0, 32);

/* ---------- Location ---------- */

/**
 * Country and city from Vercel's IP geolocation headers. Absent outside Vercel (e.g. `astro dev`)
 * and for addresses Vercel cannot place. Anything that doesn't look like a value is dropped.
 */
const geoOf = (headers: Headers) => {
  const country = headers.get('x-vercel-ip-country')?.toUpperCase();
  let city: string | undefined;
  try {
    // Vercel percent-encodes non-ASCII characters (RFC 3986), e.g. "M%C3%A1laga".
    city = decodeURIComponent(headers.get('x-vercel-ip-city') ?? '').trim();
  } catch {
    city = undefined;
  }
  return {
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    city: city && city.length <= 100 ? city : null,
  };
};

/* ---------- Handler ---------- */

/** Writes the batch to the runtime logs: in dev, and in production when Turso is unavailable. */
const logBatch = (
  batch: Batch,
  meta: Record<string, string | null>,
  level: 'info' | 'warn',
  reason?: string,
) => {
  const record = { ...(reason ? { fallback: reason } : {}), ...meta, ...batch };
  const line = 'collect ' + JSON.stringify(record);
  if (level === 'warn') console.warn(line);
  else console.info(line);
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const production = VERCEL_ENV === 'production';
  // Preview builds never record: skip all work for them.
  if (!production && !import.meta.env.DEV) return noContent();

  // Only our own pages may send. Browsers always send Origin on POST, so a missing one is rejected.
  if (request.headers.get('origin') !== new URL(request.url).origin) return noContent();

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY) return noContent();

  const userAgent = request.headers.get('user-agent') ?? '';
  if (BOT_UA.test(userAgent)) return noContent();
  let ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (!ip) {
    try {
      ip = clientAddress;
    } catch {
      // The adapter could not tell: the page view is stored without a visitor.
    }
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return noContent();
  }
  if (raw.length > MAX_BODY) return noContent();

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return noContent();
  }

  // One invalid field rejects the whole batch.
  const result = Batch.safeParse(body);
  if (!result.success) {
    if (import.meta.env.DEV) console.warn('collect rejected', z.prettifyError(result.error));
    return noContent();
  }
  const batch = result.data;

  const { country, city } = geoOf(request.headers);
  // Families only, never the user agent itself.
  const browser = browserFamily(userAgent);
  const os = osFamily(userAgent);
  const viewMeta = { country, city, browser, os };

  if (!production) {
    const visitor = ip ? await visitorHash(devSalt, ip, userAgent) : null;
    logBatch(batch, { visitor, ...viewMeta }, 'info');
    return noContent();
  }

  if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) {
    logBatch(batch, { visitor: null, ...viewMeta }, 'warn', 'turso not configured');
    return noContent();
  }

  const db = { url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN };
  const now = Date.now();
  let visitor: string | null = null;
  try {
    if (ip) visitor = await visitorHash(await currentSalt(db, now), ip, userAgent);
    await runBatch(db, [
      // Once per page view: later batches of the same visit leave the row as it is.
      {
        sql:
          'INSERT INTO visits (visit, visitor, country, city, browser, os, browser_lang,' +
          ' referrer, ref, utm_source, utm_medium, utm_campaign, ts)' +
          ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)' +
          ' ON CONFLICT (visit) DO NOTHING',
        args: [
          batch.visit,
          visitor,
          country,
          city,
          browser,
          os,
          batch.browserLang,
          batch.referrer,
          batch.campaign?.ref,
          batch.campaign?.utm_source,
          batch.campaign?.utm_medium,
          batch.campaign?.utm_campaign,
          now,
        ],
      },
      ...toStatements(batch, now),
    ]);
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 200) : 'write failed';
    logBatch(batch, { visitor, ...viewMeta }, 'warn', reason);
  }
  return noContent();
};

export const ALL: APIRoute = () => new Response(null, { status: 405 });
