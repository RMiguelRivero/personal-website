/**
 * The rows behind the /admin/analytics dashboard, read once, and the dashboard's numbers computed
 * from them in TypeScript, so a filter click never reaches the database.
 *
 * Four statements return plain rows for the last 90 days (plus a day, see `rowsSince`). `resultsFor`
 * then builds the result sets that `toDashboard` (src/lib/dashboard.ts) reads. The first 14 reproduce,
 * number for number, what the dashboard's earlier GROUP BY statements returned (see git history),
 * which is why the helpers below mirror SQLite: strings are compared by code unit, as SQLite's
 * binary collation does, NULL sorts before any text or number, and NULL is its own group. Days are
 * UTC days.
 */
import { assessBotVisit } from './botSignal';
import {
  DAY,
  type DashboardData,
  type Filters,
  type RecentVisit,
  filterKeys,
  isoDay,
  type RangeDays,
  rangeOf,
  toDashboard,
} from './dashboard';
import { runBatch, type Row, type Statement } from './turso';

/** A page view (a `visits` row). Nullable columns stay null: GROUP BY keeps null as its own group. */
export interface ViewRow {
  visit: string;
  visitor: string | null;
  country: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  browserLang: string | null;
  referrer: string | null;
  ref: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  ts: number;
}

/** An `events` row. `detail` is the panel label of the event, from the SQL in `rowStatements`. */
export interface EventRow {
  ts: number;
  visit: string;
  lang: string;
  device: string;
  name: string;
  detail: string | null;
  seconds: number | null;
}

export interface VitalRow {
  ts: number;
  visit: string;
  metric: string;
  value: number;
  rating: string;
}

export interface ErrorEventRow {
  ts: number;
  visit: string;
  message: string;
  file: string | null;
  line: number | null;
}

export interface DashboardRows {
  /** The oldest timestamp these rows cover. */
  since: number;
  /** When they were read, epoch ms. */
  fetchedAt: number;
  visits: ViewRow[];
  events: EventRow[];
  vitals: VitalRow[];
  errors: ErrorEventRow[];
}

/** The oldest timestamp to read: the 90-day range's start, a day earlier for late `visits` rows. */
export const rowsSince = (now = Date.now()) => rangeOf(90, now).since - DAY;

/**
 * The four statements that read everything the dashboard needs. Each takes the same lower bound.
 * The events query has no name filter: `resultsFor` picks the names it needs.
 */
export const rowStatements = (since: number): Statement[] => [
  {
    sql:
      'SELECT visit, visitor, country, city, browser, os, browser_lang, referrer, ref,' +
      ' utm_source, utm_campaign, ts FROM visits' +
      ' WHERE ts >= ? OR visit IN (SELECT visit FROM events WHERE ts >= ?)',
    args: [since, since],
  },
  {
    sql:
      'SELECT ts, visit, lang, device, name, CASE name' +
      " WHEN 'engaged_time' THEN json_extract(props, '$.bucket')" +
      " WHEN 'section_view' THEN json_extract(props, '$.section')" +
      " WHEN 'job_expand' THEN json_extract(props, '$.job')" +
      " WHEN 'contact_form_submit' THEN json_extract(props, '$.result')" +
      " WHEN 'contact_social_click' THEN json_extract(props, '$.network')" +
      " WHEN 'nav_click' THEN json_extract(props, '$.source')" +
      " WHEN 'cv_download' THEN json_extract(props, '$.source')" +
      " WHEN 'language_switch' THEN json_extract(props, '$.from') || ' → ' || json_extract(props, '$.to')" +
      " ELSE '' END AS detail," +
      " CASE WHEN name = 'engaged_time' THEN json_extract(props, '$.seconds') END AS seconds" +
      ' FROM events WHERE ts >= ?',
    args: [since],
  },
  {
    sql: 'SELECT ts, visit, metric, value, rating FROM vitals WHERE ts >= ?',
    args: [since],
  },
  {
    sql: 'SELECT ts, visit, message, file, line FROM errors WHERE ts >= ?',
    args: [since],
  },
];

/* ---------- Rows ---------- */

const text = (v: unknown) => (v === null || v === undefined ? null : String(v));
const int = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Turns the results of `rowStatements` into typed rows. Turso sends integers as strings. */
export function decodeRows(results: Row[][], since: number, fetchedAt: number): DashboardRows {
  const [visits = [], events = [], vitals = [], errors = []] = results;
  return {
    since,
    fetchedAt,
    visits: visits.map((r) => ({
      visit: String(r[0]),
      visitor: text(r[1]),
      country: text(r[2]),
      city: text(r[3]),
      browser: text(r[4]),
      os: text(r[5]),
      browserLang: text(r[6]),
      referrer: text(r[7]),
      ref: text(r[8]),
      utmSource: text(r[9]),
      utmCampaign: text(r[10]),
      ts: Number(r[11]),
    })),
    events: events.map((r) => ({
      ts: Number(r[0]),
      visit: String(r[1]),
      lang: String(r[2]),
      device: String(r[3]),
      name: String(r[4]),
      detail: text(r[5]),
      seconds: int(r[6]),
    })),
    vitals: vitals.map((r) => ({
      ts: Number(r[0]),
      visit: String(r[1]),
      metric: String(r[2]),
      value: Number(r[3]),
      rating: String(r[4]),
    })),
    errors: errors.map((r) => ({
      ts: Number(r[0]),
      visit: String(r[1]),
      message: String(r[2]),
      file: text(r[3]),
      line: int(r[4]),
    })),
  };
}

/** Reads the rows from Turso in one round trip. Throws when Turso fails. */
export async function fetchDashboardRows(
  db: { url: string; authToken: string },
  now = Date.now(),
): Promise<DashboardRows> {
  const since = rowsSince(now);
  const results = await runBatch({ ...db, timeoutMs: 8000 }, rowStatements(since));
  return decodeRows(results, since, Date.now());
}

/* ---------- Helpers that mirror the SQL ---------- */

type Key = (string | number | null)[];

/** Binary order of two strings: by code unit, never locale. */
const binary = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Binary order with NULL first, as SQLite sorts it. */
const binaryNullFirst = (a: string | null, b: string | null) =>
  a === null ? (b === null ? 0 : -1) : b === null ? 1 : binary(a, b);
const numberNullFirst = (a: number | null, b: number | null) =>
  a === null ? (b === null ? 0 : -1) : b === null ? 1 : a - b;

/**
 * Items grouped by a key tuple, in first-seen order. Null parts are their own group, as in SQL's
 * GROUP BY: a null and an empty string are different keys.
 */
const groupBy = <T>(items: T[], keyOf: (item: T) => Key): [Key, T[]][] => {
  const groups = new Map<string, [Key, T[]]>();
  for (const item of items) {
    const key = keyOf(item);
    const id = JSON.stringify(key);
    const group = groups.get(id);
    if (group) group[1].push(item);
    else groups.set(id, [key, [item]]);
  }
  return [...groups.values()];
};

const distinct = <T>(items: T[]) => new Set(items).size;

/** "blang": the first two letters of the browser language, lower case. Missing is '?'. */
const blangOf = (browserLang: string | null) =>
  browserLang === null ? '?' : browserLang.slice(0, 2).toLowerCase();

/** The label of a page view's source, as the Sources panel shows it and `source=` filters it. */
const sourceOf = (v: ViewRow): string => {
  if (v.ref !== null) return v.ref;
  if (v.utmSource !== null) {
    return v.utmCampaign !== null ? `${v.utmSource} / ${v.utmCampaign}` : v.utmSource;
  }
  return v.referrer ?? '(direct)';
};

const kindOf = (v: ViewRow) =>
  v.ref !== null
    ? 'ref'
    : v.utmSource !== null
      ? 'utm'
      : v.referrer !== null
        ? 'referrer'
        : 'direct';

/**
 * The visits that match the filters, or null without filters. A visit matches when its `visits`
 * row (from a day before the range, too) matches every visit filter, and, for device and page
 * language, when one of its events from that day has both.
 */
const matchingVisits = (
  rows: DashboardRows,
  since: number,
  filters: Filters,
): Set<string> | null => {
  if (!filterKeys.some((key) => filters[key] !== undefined)) return null;
  const from = since - DAY;
  const eventFilter = filters.device !== undefined || filters.lang !== undefined;
  const withEvent = new Set<string>();
  if (eventFilter) {
    for (const e of rows.events) {
      if (
        e.ts >= from &&
        (filters.device === undefined || e.device === filters.device) &&
        (filters.lang === undefined || e.lang === filters.lang)
      ) {
        withEvent.add(e.visit);
      }
    }
  }
  const matching = new Set<string>();
  for (const v of rows.visits) {
    if (v.ts < from) continue;
    if (filters.country !== undefined && (v.country ?? '?') !== filters.country) continue;
    if (filters.city !== undefined && v.city !== filters.city) continue;
    if (filters.browser !== undefined && (v.browser ?? 'Other') !== filters.browser) continue;
    if (filters.os !== undefined && (v.os ?? 'Other') !== filters.os) continue;
    if (filters.blang !== undefined && blangOf(v.browserLang) !== filters.blang) continue;
    if (filters.source !== undefined && sourceOf(v) !== filters.source) continue;
    if (eventFilter && !withEvent.has(v.visit)) continue;
    matching.add(v.visit);
  }
  return matching;
};

/** The 75th percentile of a group (nearest rank), with the shares rated good and poor. */
const p75Of = (items: VitalRow[]) => {
  const sorted = items.map((i) => i.value).sort((a, b) => a - b);
  const n = sorted.length;
  return {
    p75: sorted[Math.floor((3 * n + 3) / 4) - 1] ?? null,
    n,
    good: items.filter((i) => i.rating === 'good').length / n,
    poor: items.filter((i) => i.rating === 'poor').length / n,
  };
};

const CONTACT_EVENTS = new Set([
  'contact_form_start',
  'contact_form_submit',
  'contact_social_click',
  'nav_click',
  'language_switch',
  'page_print',
  'cv_download',
]);

/**
 * The result sets of the dashboard for the range that starts at `since`, narrowed to `filters`,
 * in the order and with the columns `toDashboard` reads (numbered in the comments below). Sets 0-13
 * match the old SQL; set 14 (distinct visitors per list) is new.
 */
export function resultsFor(rows: DashboardRows, since: number, filters: Filters): Row[][] {
  const matching = matchingVisits(rows, since, filters);
  const inMatch = (visit: string) => matching === null || matching.has(visit);
  const V = rows.visits.filter((v) => v.ts >= since && inMatch(v.visit));
  const E = rows.events.filter((e) => e.ts >= since && inMatch(e.visit));
  const VI = rows.vitals.filter((x) => x.ts >= since && inMatch(x.visit));
  const ER = rows.errors.filter((x) => x.ts >= since && inMatch(x.visit));

  // 0. Page views, visitors, and visitors seen on more than one day
  const daysByVisitor = new Map<string, Set<string>>();
  for (const v of V) {
    if (v.visitor === null) continue;
    const days = daysByVisitor.get(v.visitor) ?? new Set<string>();
    days.add(isoDay(v.ts));
    daysByVisitor.set(v.visitor, days);
  }
  const kpis: Row[] = [
    [
      V.length,
      daysByVisitor.size,
      [...daysByVisitor.values()].filter((days) => days.size > 1).length,
    ],
  ];

  // 1. Page views and visitors per day
  const perDay = groupBy(V, (v) => [isoDay(v.ts)]).map(
    ([[day], views]): Row => [
      day,
      views.length,
      distinct(views.flatMap((v) => (v.visitor === null ? [] : [v.visitor]))),
    ],
  );

  // 2. Engaged-time buckets
  const engaged = E.filter((e) => e.name === 'engaged_time');
  const buckets = groupBy(engaged, (e) => [e.detail]).map(
    ([[bucket], items]): Row => [bucket, items.length],
  );

  // 3. Median engaged seconds (the lower median, nulls first)
  const seconds = engaged.map((e) => e.seconds).sort(numberNullFirst);
  const n = seconds.length;
  const median: Row[] = n > 0 ? [[seconds[Math.floor((n + 1) / 2) - 1] ?? null]] : [];

  // 4. Section reach: distinct page views per section
  const sectionViews = E.filter((e) => e.name === 'section_view');
  const sections = groupBy(sectionViews, (e) => [e.detail]).map(
    ([[section], items]): Row => [section, distinct(items.map((e) => e.visit))],
  );

  // 5. Jobs opened: most first, then by job id, at most 20
  const jobs = groupBy(
    E.filter((e) => e.name === 'job_expand'),
    (e) => [e.detail],
  )
    .map(([[job], items]) => ({ job: job === null ? null : String(job), count: items.length }))
    .sort((a, b) => b.count - a.count || binaryNullFirst(a.job, b.job))
    .slice(0, 20)
    .map(({ job, count }): Row => [job, count]);

  // 6. Contact, navigation, language, print and CV download events, with their main property
  const otherEvents = groupBy(
    E.filter((e) => CONTACT_EVENTS.has(e.name)),
    (e) => [e.name, e.detail],
  ).map(
    ([[name, detail], items]): Row => [
      name,
      detail,
      items.length,
      distinct(items.map((e) => e.visit)),
    ],
  );

  // 7. Sources: visits grouped by kind and source, with contact reach. Which page views reached
  // contact ignores the filters: the visits themselves are already filtered.
  const contactSeen = new Set(
    rows.events
      .filter((e) => e.ts >= since && e.name === 'section_view' && e.detail === 'contact')
      .map((e) => e.visit),
  );
  const sources = groupBy(V, (v) => [kindOf(v), sourceOf(v)])
    .map(([[kind, source], items]) => ({
      kind: String(kind),
      source: String(source),
      count: items.length,
      visitors: distinct(items.flatMap((v) => (v.visitor === null ? [] : [v.visitor]))),
      reached: items.filter((v) => contactSeen.has(v.visit)).length,
    }))
    .sort((a, b) => b.count - a.count || binary(a.source, b.source) || binary(a.kind, b.kind))
    .slice(0, 25)
    .map(
      ({ kind, source, count, visitors, reached }): Row => [kind, source, count, visitors, reached],
    );

  // 8. Country and city, most first, at most 200
  const geo = groupBy(V, (v) => [v.country ?? '?', v.city ?? ''])
    .map(([[country, city], items]) => ({
      country: String(country),
      city: String(city),
      count: items.length,
    }))
    .sort((a, b) => b.count - a.count || binary(a.country, b.country) || binary(a.city, b.city))
    .slice(0, 200)
    .map(({ country, city, count }): Row => [country, city, count]);

  // 9. Browser and OS families
  const tech = groupBy(V, (v) => [v.browser ?? 'Other', v.os ?? 'Other']).map(
    ([[browser, os], items]): Row => [browser, os, items.length],
  );

  // 10. Device and page language (per visit: the largest values on its events), by browser language
  const viewsById = new Map(rows.visits.map((v) => [v.visit, v] as const));
  const perVisit = groupBy(E, (e) => [e.visit]).map(([[visit], items]) => {
    const maxOf = (values: string[]) => values.reduce((a, b) => (b > a ? b : a));
    return {
      device: maxOf(items.map((e) => e.device)),
      lang: maxOf(items.map((e) => e.lang)),
      blang: blangOf(viewsById.get(String(visit))?.browserLang ?? null),
      visitor: viewsById.get(String(visit))?.visitor ?? null,
    };
  });
  const devices = groupBy(perVisit, (p) => [p.device, p.lang, p.blang]).map(
    ([[device, lang, blang], items]): Row => [device, lang, blang, items.length],
  );

  // 11. Web Vitals over the range
  const vitalsByMetric = groupBy(VI, (x) => [x.metric]).map(([[metric], items]): Row => {
    const s = p75Of(items);
    return [metric, s.p75, s.n, s.good, s.poor];
  });

  // 12. p75 per day of LCP, INP and CLS
  const vitalsDaily = groupBy(
    VI.filter((x) => x.metric === 'LCP' || x.metric === 'INP' || x.metric === 'CLS'),
    (x) => [x.metric, isoDay(x.ts)],
  ).map(([[metric, day], items]): Row => {
    const s = p75Of(items);
    return [metric, day, s.p75, s.n];
  });

  // 13. Top errors: most frequent first, then the latest, at most 10
  const errors = groupBy(ER, (x) => [x.message, x.file, x.line])
    .map(([[message, file, line], items]) => ({
      message: String(message),
      file: file === null ? '' : String(file),
      line: line === null ? null : Number(line),
      count: items.length,
      views: distinct(items.map((x) => x.visit)),
      lastSeen: Math.max(...items.map((x) => x.ts)),
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lastSeen - a.lastSeen ||
        binary(a.message, b.message) ||
        binary(a.file, b.file) ||
        numberNullFirst(a.line, b.line),
    )
    .slice(0, 10)
    .map(
      ({ message, file, line, count, views, lastSeen }): Row => [
        message,
        file,
        line,
        count,
        views,
        lastSeen,
      ],
    );

  // 14. Distinct visitors behind the geo, tech and device lists. Not part of the old SQL: a visitor
  // who appears under two browsers counts once under each, so these cannot be summed from rows 8-10.
  // Rows are [list, key, second key, visitors]; page views without a visitor hash are not counted.
  const visitorCount = (visitors: (string | null)[]) =>
    distinct(visitors.filter((v): v is string => v !== null));
  const visitorsBy = (list: string, groups: [Key, (string | null)[]][]): Row[] =>
    groups.map(
      ([key, visitors]): Row => [
        list,
        String(key[0]),
        String(key[1] ?? ''),
        visitorCount(visitors),
      ],
    );
  const viewGroups = (keyOf: (v: ViewRow) => Key) =>
    groupBy(V, keyOf).map(([key, items]): [Key, (string | null)[]] => [
      key,
      items.map((v) => v.visitor),
    ]);
  const visitGroups = (keyOf: (p: (typeof perVisit)[number]) => Key) =>
    groupBy(perVisit, keyOf).map(([key, items]): [Key, (string | null)[]] => [
      key,
      items.map((p) => p.visitor),
    ]);
  const visitorsRows: Row[] = [
    ...visitorsBy(
      'country',
      viewGroups((v) => [v.country ?? '?']),
    ),
    ...visitorsBy(
      'city',
      viewGroups((v) => [v.country ?? '?', v.city ?? '']),
    ),
    ...visitorsBy(
      'browser',
      viewGroups((v) => [v.browser ?? 'Other']),
    ),
    ...visitorsBy(
      'os',
      viewGroups((v) => [v.os ?? 'Other']),
    ),
    ...visitorsBy(
      'device',
      visitGroups((p) => [p.device]),
    ),
    ...visitorsBy(
      'language',
      visitGroups((p) => [p.lang, p.blang]),
    ),
  ];

  return [
    kpis,
    perDay,
    buckets,
    median,
    sections,
    jobs,
    otherEvents,
    sources,
    geo,
    tech,
    devices,
    vitalsByMetric,
    vitalsDaily,
    errors,
    visitorsRows,
  ];
}

/* ---------- Single page views ---------- */

/** How many page views the "Recent visits" list shows. */
const RECENT_LIMIT = 20;

const placeOf = (v: ViewRow) =>
  v.country === null ? '–' : v.city === null ? v.country : `${v.city}, ${v.country}`;

/** Events, vitals and errors grouped by the page view they belong to. */
const byVisit = <T extends { visit: string }>(items: T[]) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.visit);
    if (group) group.push(item);
    else groups.set(item.visit, [item]);
  }
  return groups;
};

/** The newest page views in the range that match the filters. */
export function recentVisits(rows: DashboardRows, since: number, filters: Filters): RecentVisit[] {
  const matching = matchingVisits(rows, since, filters);
  const events = byVisit(rows.events);
  return rows.visits
    .filter((v) => v.ts >= since && (matching === null || matching.has(v.visit)))
    .sort((a, b) => b.ts - a.ts || binary(a.visit, b.visit))
    .slice(0, RECENT_LIMIT)
    .map((v) => {
      const own = events.get(v.visit) ?? [];
      return {
        visit: v.visit,
        ts: v.ts,
        place: placeOf(v),
        tech: `${v.browser ?? 'Other'} · ${v.os ?? 'Other'}`,
        device: own[0]?.device ?? null,
        source: sourceOf(v),
        events: own.filter((e) => e.name !== 'engaged_time').length,
        engaged: own.find((e) => e.name === 'engaged_time')?.seconds ?? null,
        bot: assessBotVisit({
          events: own.map((e) => ({ name: e.name, ts: e.ts, section: e.detail })),
          facts: {
            country: v.country,
            city: v.city,
            browser: v.browser,
            os: v.os,
            browserLang: v.browserLang,
            referrer: v.referrer,
            ref: v.ref,
            utmSource: v.utmSource,
            device: own[0]?.device ?? null,
          },
        }),
      };
    });
}

/** The dashboard for `range` (7, 30 or 90 days ending today), computed from the rows. */
export function dashboardFromRows(
  rows: DashboardRows,
  range: RangeDays,
  filters: Filters,
  now = Date.now(),
): DashboardData {
  const { since, days } = rangeOf(range, now);
  return {
    ...toDashboard(range, days, resultsFor(rows, since, filters)),
    recent: recentVisits(rows, since, filters),
  };
}
