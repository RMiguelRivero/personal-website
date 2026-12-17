/**
 * Everything one page view reported, for /admin/analytics/visit/<id>: its `visits` row, then its
 * events, vitals and errors as one timeline. Unlike the dashboard, which reads cached rows, this
 * reads the four tables for one `visit` ID straight from Turso, so a visit that just happened is
 * there at once and no column is left out.
 */
import { assessBotVisit, type BotAssessment } from './botSignal';
import { type Row, runBatch, type Statement } from './turso';

/** The ID format /api/collect accepts: anything else cannot be a visit. */
export const VISIT_ID = /^[A-Za-z0-9-]{8,40}$/;

/** One step of the page view. */
export interface TimelineItem {
  /** Milliseconds after the visit's first event. */
  after: number;
  kind: 'view' | 'event' | 'error';
  label: string;
  detail: string;
}

/**
 * One Web Vital of the page view. It has no time: the collector stamps vitals with the time their
 * batch arrived, not the moment they were measured.
 */
export interface VitalItem {
  metric: string;
  /** "712 ms", or the unitless score for CLS. */
  value: string;
  rating: string;
  /** Navigation type, attribution fields and connection. */
  detail: string;
}

export interface VisitDetail {
  /** First report of the page view, epoch ms. */
  ts: number;
  /** Label and value pairs for the header, without the empty ones. */
  facts: [label: string, value: string][];
  items: TimelineItem[];
  vitals: VitalItem[];
  bot: BotAssessment;
}

/** The four statements that read one page view. The read-only Turso token is enough. */
export const visitStatements = (visit: string): Statement[] => [
  {
    sql:
      'SELECT country, city, browser, os, browser_lang, referrer, ref, utm_source, utm_medium,' +
      ' utm_campaign, ts FROM visits WHERE visit = ?',
    args: [visit],
  },
  {
    sql: 'SELECT ts, path, lang, device, name, props FROM events WHERE visit = ? ORDER BY ts, id',
    args: [visit],
  },
  {
    sql:
      'SELECT ts, path, lang, device, conn, metric, value, rating, nav, attribution' +
      ' FROM vitals WHERE visit = ? ORDER BY id',
    args: [visit],
  },
  {
    sql:
      'SELECT ts, path, lang, device, conn, kind, message, file, line, col' +
      ' FROM errors WHERE visit = ? ORDER BY ts, id',
    args: [visit],
  },
];

/** Reads one page view from Turso. Throws when Turso fails. */
export async function fetchVisit(
  db: { url: string; authToken: string },
  visit: string,
): Promise<VisitDetail | null> {
  return buildVisit(await runBatch({ ...db, timeoutMs: 5000 }, visitStatements(visit)));
}

const text = (v: Row[number] | undefined) => (v === null || v === undefined ? null : String(v));

/** `key: value` pairs of a JSON object column, joined; the raw text when it is not an object. */
const propsText = (json: Row[number] | undefined): string => {
  const raw = text(json);
  if (raw === null) return '';
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return raw;
    return Object.entries(value)
      .map(([key, v]) => `${key}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  } catch {
    return raw;
  }
};

/** The `section` of an event's props JSON, or null when absent or not parseable. */
const sectionOfProps = (json: Row[number] | undefined): string | null => {
  const raw = text(json);
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    const section = (value as Record<string, unknown>).section;
    return typeof section === 'string' ? section : null;
  } catch {
    return null;
  }
};

const vitalText = (metric: string, value: number) =>
  metric === 'CLS' ? value.toFixed(2) : `${Math.round(value)} ms`;

const joined = (...parts: (string | null | undefined)[]) =>
  parts.filter((part) => part).join(' · ');

/**
 * The page view from the results of `visitStatements`, or null when no table holds it.
 *
 * The time is measured from the earliest event or error, not from the `visits` row: that row is
 * stamped when the first batch arrives, and the page sends its batch when it is hidden, so every
 * event is older than it. Events and errors carry the moment they happened (the collector
 * rebuilds it from the offset the browser sent); vitals are stamped with the batch's arrival, so
 * they are listed apart, without a time.
 */
export function buildVisit(results: Row[][]): VisitDetail | null {
  const [visits = [], events = [], vitals = [], errors = []] = results;
  const view = visits[0];
  if (!view && events.length + vitals.length + errors.length === 0) return null;

  const times = [...events, ...errors].map((r) => Number(r[0]));
  const viewTs = view ? Number(view[10]) : undefined;
  const start = Math.min(...times, ...(viewTs === undefined ? [] : [viewTs]));
  // The page, language and device are the same on every row of a page view: take the first.
  const any = events[0] ?? vitals[0] ?? errors[0];
  const place = view
    ? text(view[0]) === null
      ? '–'
      : text(view[1]) === null
        ? text(view[0])
        : `${text(view[1])}, ${text(view[0])}`
    : null;

  const facts: [string, string][] = [];
  const fact = (label: string, value: string | null | undefined) => {
    if (value) facts.push([label, value]);
  };
  fact('Place', place);
  if (view) fact('Browser', joined(text(view[2]) ?? 'Other', text(view[3]) ?? 'Other'));
  fact('Browser language', view ? text(view[4]) : null);
  fact('Page', any ? text(any[1]) : null);
  fact('Page language', any ? text(any[2]) : null);
  fact('Device', any ? text(any[3]) : null);
  fact('Referrer', view ? text(view[5]) : null);
  fact('ref', view ? text(view[6]) : null);
  fact('utm_source', view ? text(view[7]) : null);
  fact('utm_medium', view ? text(view[8]) : null);
  fact('utm_campaign', view ? text(view[9]) : null);

  const items: TimelineItem[] = [
    { after: 0, kind: 'view', label: 'Page opened', detail: '' },
    ...events.map(
      (r): TimelineItem => ({
        after: Number(r[0]) - start,
        kind: 'event',
        label: String(r[4]),
        detail: propsText(r[5]),
      }),
    ),
    ...errors.map(
      (r): TimelineItem => ({
        after: Number(r[0]) - start,
        kind: 'error',
        label: `JavaScript ${String(r[5])}`,
        detail: joined(
          String(r[6]),
          text(r[7]) === null
            ? null
            : `${text(r[7])}${text(r[8]) === null ? '' : `:${text(r[8])}`}${text(r[9]) === null ? '' : `:${text(r[9])}`}`,
          text(r[4]) === null ? null : `connection: ${text(r[4])}`,
        ),
      }),
    ),
  ];
  // Array.sort is stable: items with the same time keep the order above.
  items.sort((a, b) => a.after - b.after);

  return {
    ts: Number.isFinite(start) ? start : 0,
    facts,
    items,
    vitals: vitals.map(
      (r): VitalItem => ({
        metric: String(r[5]),
        value: vitalText(String(r[5]), Number(r[6])),
        rating: String(r[7]),
        detail: joined(
          text(r[8]),
          propsText(r[9]),
          text(r[4]) === null ? null : `connection: ${text(r[4])}`,
        ),
      }),
    ),
    bot: assessBotVisit({
      events: events.map((r) => ({
        name: String(r[4]),
        ts: Number(r[0]),
        section: sectionOfProps(r[5]),
      })),
      facts: view
        ? {
            country: text(view[0]),
            city: text(view[1]),
            browser: text(view[2]),
            os: text(view[3]),
            browserLang: text(view[4]),
            referrer: text(view[5]),
            ref: text(view[6]),
            utmSource: text(view[7]),
            device: any ? text(any[3]) : null,
          }
        : null,
    }),
  };
}
