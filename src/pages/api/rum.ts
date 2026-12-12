import type { APIRoute } from 'astro';
import { VERCEL_ENV } from 'astro:env/server';
import * as z from 'zod';

export const prerender = false;

/**
 * Receives the browser reports from src/components/Rum.astro. It always answers 204, so it
 * never tells a caller whether a report was logged. Only production logs (see `shouldLog`).
 */
const MAX_BODY = 8192;

/** Crawlers, headless browsers and test tools would skew the numbers. Used for this test only. */
const BOT_UA =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|prerender|preview|facebookexternalhit|curl|wget|python|httpclient|axios|node-fetch|go-http/i;

const noContent = () => new Response(null, { status: 204 });

// z.object strips keys it does not list, so only these fields ever reach the logs.
const ms = z.number().min(0).max(120000);
const text = z.string().max(200);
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

/** Page, language, device and (optionally) connection type. Sent with every report. */
const context = {
  path: z.enum(['/', '/es', '/es/']),
  lang: z.enum(['en', 'es']),
  device: z.enum(['mobile', 'tablet', 'desktop']),
  conn: z
    .string()
    .max(10)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
};

const Vitals = z.object({
  ...context,
  type: z.literal('vitals'),
  metrics: z
    .array(Metric)
    .min(1)
    .max(5)
    .refine((list) => new Set(list.map((m) => m.name)).size === list.length, {
      error: 'duplicate metric',
    }),
});

const ErrorReport = z.object({
  ...context,
  type: z.literal('error'),
  kind: z.enum(['error', 'rejection']),
  message: z.string().min(1).max(200),
  // A same-origin path, as the client sends it.
  file: z.string().max(200).startsWith('/').optional(),
  line: z.int().min(0).max(1e7).optional(),
  col: z.int().min(0).max(1e7).optional(),
});

const Payload = z.discriminatedUnion('type', [Vitals, ErrorReport]);

export const POST: APIRoute = async ({ request }) => {
  // Preview and local builds never log: skip all work for them.
  const shouldLog = VERCEL_ENV === 'production' || import.meta.env.DEV;
  if (!shouldLog) return noContent();

  // Only our own pages may send. Browsers always send Origin on POST, so a missing one is rejected.
  if (request.headers.get('origin') !== new URL(request.url).origin) return noContent();

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY) return noContent();

  // The user agent is read for this check only. It is never logged.
  if (BOT_UA.test(request.headers.get('user-agent') ?? '')) return noContent();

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

  // One invalid field rejects the whole report.
  const result = Payload.safeParse(body);
  if (!result.success) return noContent();

  const { path, lang, device, conn, ...report } = result.data;
  const ctx = { path, lang, device, conn };
  if (report.type === 'vitals') {
    for (const metric of report.metrics) {
      console.info('rum ' + JSON.stringify({ type: 'vital', ...metric, ...ctx }));
    }
  } else {
    const { type: _type, ...error } = report;
    console.warn('rum ' + JSON.stringify({ type: 'error', ...error, ...ctx }));
  }
  return noContent();
};

export const ALL: APIRoute = () => new Response(null, { status: 405 });
