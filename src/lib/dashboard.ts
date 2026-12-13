/**
 * Queries for the /admin/analytics dashboard (src/pages/admin/analytics.astro), over the tables
 * that src/pages/api/collect.ts writes (db/schema.sql).
 *
 * Every number is aggregated in SQL: one round trip of GROUP BY statements that each return a
 * handful of rows, so a page load reads each row in the range a few times and never ships raw
 * rows to the function. Days are UTC days. Percentiles use the nearest-rank method with window
 * functions, as SQLite has no percentile function.
 */
import { engagedBuckets, sectionIds } from './analytics';
import { runBatch, type Row, type SqlValue, type Statement } from './turso';

export const ranges = [7, 30, 90] as const;
export type RangeDays = (typeof ranges)[number];
export const DEFAULT_RANGE: RangeDays = 30;

export const parseRange = (value: string | null): RangeDays =>
  ranges.find((r) => String(r) === value) ?? DEFAULT_RANGE;

export interface Count {
  label: string;
  value: number;
  /** The filter a click on this row applies, for panels that can filter. */
  filter?: Filters;
}

export type VitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
/** The three Core Web Vitals get a chart per day; FCP and TTFB only a summary. */
export const coreVitals = ['LCP', 'INP', 'CLS'] as const;
export type CoreVital = (typeof coreVitals)[number];

/** web.dev thresholds: at or below `good` is good, above `poor` is poor. */
export const vitalThresholds: Record<VitalName, { good: number; poor: number }> = {
  LCP: { good: 2500, poor: 4000 },
  INP: { good: 200, poor: 500 },
  CLS: { good: 0.1, poor: 0.25 },
  FCP: { good: 1800, poor: 3000 },
  TTFB: { good: 800, poor: 1800 },
};

export interface DailyPoint {
  day: string; // YYYY-MM-DD (UTC)
  value: number | null;
  n?: number;
}

export interface SourceRow {
  kind: 'ref' | 'utm' | 'referrer' | 'direct';
  source: string;
  views: number;
  visitors: number;
  reachedContact: number;
}

export interface VitalSummary {
  metric: VitalName;
  p75: number;
  n: number;
  good: number; // share 0–1
  poor: number; // share 0–1
}

export interface ErrorRow {
  message: string;
  file: string;
  line: number | null;
  count: number;
  views: number;
  lastSeen: number; // epoch ms
}

export interface DashboardData {
  range: RangeDays;
  /** UTC days in the range, oldest first. */
  days: string[];
  kpis: {
    views: number;
    visitors: number;
    returning: number;
    medianEngaged: number | null; // seconds
    reachedContact: number; // page views that saw the contact section
  };
  views: DailyPoint[];
  visitors: DailyPoint[];
  engaged: Count[];
  sections: Count[];
  jobs: Count[];
  contact: {
    seen: number;
    started: number;
    succeeded: number;
    results: Count[];
    social: Count[];
  };
  nav: Count[];
  languageSwitches: Count[];
  prints: number;
  cvDownloads: Count[];
  sources: SourceRow[];
  countries: Count[];
  cities: Count[];
  browsers: Count[];
  oses: Count[];
  devices: Count[];
  languages: Count[];
  vitals: VitalSummary[];
  vitalsDaily: Record<CoreVital, DailyPoint[]>;
  errors: ErrorRow[];
}

/* ---------- Range ---------- */

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The range starts at UTC midnight, `range - 1` days before today, so today is included. */
export const rangeOf = (range: RangeDays, now = Date.now()) => {
  const today = Math.floor(now / DAY) * DAY;
  const since = today - (range - 1) * DAY;
  const days = Array.from({ length: range }, (_, i) => isoDay(since + i * DAY));
  return { since, days };
};

/* ---------- Filters ---------- */

/**
 * Narrow every panel to matching page views. All but device and page language are stored per
 * page view in `visits`; those two are on `events`. Values match the labels the panels show, so a
 * clicked row becomes a filter as is.
 */
export const filterKeys = [
  'country',
  'city',
  'browser',
  'os',
  'device',
  'lang',
  'blang',
  'source',
] as const;
export type FilterKey = (typeof filterKeys)[number];
export type Filters = Partial<Record<FilterKey, string>>;

export const filterNames: Record<FilterKey, string> = {
  country: 'Country',
  city: 'City',
  browser: 'Browser',
  os: 'OS',
  device: 'Device',
  lang: 'Page language',
  blang: 'Browser language',
  source: 'Source',
};

/** Only well-formed values; anything else is ignored rather than matching nothing. */
const filterRules: Record<FilterKey, RegExp> = {
  country: /^([A-Z]{2}|\?)$/,
  city: /^.{1,100}$/,
  browser: /^[A-Za-z]{1,20}$/,
  os: /^[A-Za-z]{1,20}$/,
  device: /^(mobile|tablet|desktop)$/,
  lang: /^(en|es)$/,
  blang: /^([a-z]{2,3}|\?)$/,
  source: /^.{1,260}$/,
};

export const parseFilters = (params: URLSearchParams): Filters => {
  const filters: Filters = {};
  for (const key of filterKeys) {
    const value = params.get(key);
    if (value && filterRules[key].test(value)) filters[key] = value;
  }
  return filters;
};

/* ---------- SQL ---------- */

const day = (column: string) => `date(${column} / 1000, 'unixepoch')`;

/** The label of a page view's source, as the Sources panel shows it and `source=` filters it. */
const sourceOf = (v: string) =>
  `coalesce(${v}.ref, ${v}.utm_source || coalesce(' / ' || ${v}.utm_campaign, ''), ${v}.referrer, '(direct)')`;

/** Columns of `visits` (alias fv) and `events` each filter compares with. */
const visitFilters: Partial<Record<FilterKey, string>> = {
  country: "coalesce(fv.country, '?')",
  city: 'fv.city',
  browser: "coalesce(fv.browser, 'Other')",
  os: "coalesce(fv.os, 'Other')",
  blang: "coalesce(lower(substr(fv.browser_lang, 1, 2)), '?')",
  source: sourceOf('fv'),
};
const eventFilters: Partial<Record<FilterKey, string>> = { device: 'device', lang: 'lang' };

/**
 * The page views that match the filters, as SQL plus its arguments, or null without filters.
 * A page view's `visits` row is written with its first report, which can come a little after its
 * first event, so the lookup starts a day early; each query still applies its own range.
 */
const matchingViews = (filters: Filters, since: number) => {
  const conditions: string[] = [];
  const args: SqlValue[] = [];
  for (const key of filterKeys) {
    const column = visitFilters[key];
    if (column && filters[key] !== undefined) {
      conditions.push(`${column} = ?`);
      args.push(filters[key]);
    }
  }
  const eventKeys = filterKeys.filter((k) => eventFilters[k] && filters[k] !== undefined);
  if (eventKeys.length) {
    conditions.push(
      'fv.visit IN (SELECT visit FROM events WHERE ts >= ? AND ' +
        eventKeys.map((k) => `${eventFilters[k]} = ?`).join(' AND ') +
        ')',
    );
    args.push(since - DAY, ...eventKeys.map((k) => filters[k]));
  }
  if (!conditions.length) return null;
  return {
    sql: `SELECT fv.visit FROM visits fv WHERE fv.ts >= ? AND ${conditions.join(' AND ')}`,
    args: [since - DAY, ...args],
  };
};

const contactSeen =
  "SELECT DISTINCT visit FROM events WHERE name = 'section_view' AND ts >= $S" +
  " AND json_extract(props, '$.section') = 'contact'";

/**
 * The statements, in the order `toDashboard` reads them. `$S` binds the start of the range and
 * `$F(column)` adds "and this page view matches the filters" on that column (nothing without
 * filters), so every panel narrows the same way.
 */
const queries: string[] = [
  // 0 KPIs. Returning = a visitor hash seen on more than one UTC day.
  'SELECT count(*), count(DISTINCT visitor),' +
    ' (SELECT count(*) FROM (SELECT visitor FROM visits' +
    '   WHERE ts >= $S $F(visit) AND visitor IS NOT NULL' +
    `   GROUP BY visitor HAVING count(DISTINCT ${day('ts')}) > 1))` +
    ' FROM visits WHERE ts >= $S $F(visit)',
  // 1 Page views and visitors per day
  `SELECT ${day('ts')} AS d, count(*), count(DISTINCT visitor) FROM visits` +
    ' WHERE ts >= $S $F(visit) GROUP BY d',
  // 2 Engaged-time buckets
  "SELECT json_extract(props, '$.bucket') AS b, count(*) FROM events" +
    " WHERE name = 'engaged_time' AND ts >= $S $F(visit) GROUP BY b",
  // 3 Median engaged seconds (lower median)
  'SELECT s FROM (' +
    " SELECT json_extract(props, '$.seconds') AS s," +
    "  row_number() OVER (ORDER BY json_extract(props, '$.seconds')) AS rn, count(*) OVER () AS n" +
    "  FROM events WHERE name = 'engaged_time' AND ts >= $S $F(visit)" +
    ') WHERE rn = (n + 1) / 2',
  // 4 Section reach: page views that saw each section
  "SELECT json_extract(props, '$.section') AS s, count(DISTINCT visit) FROM events" +
    " WHERE name = 'section_view' AND ts >= $S $F(visit) GROUP BY s",
  // 5 Jobs opened
  "SELECT json_extract(props, '$.job') AS j, count(*) FROM events" +
    " WHERE name = 'job_expand' AND ts >= $S $F(visit) GROUP BY j ORDER BY 2 DESC, j LIMIT 20",
  // 6 Contact, navigation, language, print and CV download events, with their main property
  'SELECT name, CASE name' +
    "  WHEN 'contact_form_submit' THEN json_extract(props, '$.result')" +
    "  WHEN 'contact_social_click' THEN json_extract(props, '$.network')" +
    "  WHEN 'nav_click' THEN json_extract(props, '$.source')" +
    "  WHEN 'cv_download' THEN json_extract(props, '$.source')" +
    "  WHEN 'language_switch' THEN json_extract(props, '$.from') || ' → ' || json_extract(props, '$.to')" +
    "  ELSE '' END AS detail, count(*), count(DISTINCT visit)" +
    ' FROM events WHERE ts >= $S $F(visit) AND name IN (' +
    "  'contact_form_start', 'contact_form_submit', 'contact_social_click', 'nav_click'," +
    "  'language_switch', 'page_print', 'cv_download')" +
    ' GROUP BY name, detail',
  // 7 Sources: ref first, then utm_source (with campaign), then the referring site
  "SELECT CASE WHEN v.ref IS NOT NULL THEN 'ref' WHEN v.utm_source IS NOT NULL THEN 'utm'" +
    "  WHEN v.referrer IS NOT NULL THEN 'referrer' ELSE 'direct' END AS kind," +
    `  ${sourceOf('v')} AS source, count(*), count(DISTINCT v.visitor), count(c.visit)` +
    ` FROM visits v LEFT JOIN (${contactSeen}) c ON c.visit = v.visit` +
    ' WHERE v.ts >= $S $F(v.visit) GROUP BY kind, source ORDER BY 3 DESC, source LIMIT 25',
  // 8 Country and city
  "SELECT coalesce(country, '?'), coalesce(city, ''), count(*) FROM visits" +
    ' WHERE ts >= $S $F(visit) GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 200',
  // 9 Browser and OS families
  "SELECT coalesce(browser, 'Other'), coalesce(os, 'Other'), count(*) FROM visits" +
    ' WHERE ts >= $S $F(visit) GROUP BY 1, 2',
  // 10 Device and page language (stored on events) by browser language (stored on visits)
  "SELECT p.device, p.lang, coalesce(lower(substr(v.browser_lang, 1, 2)), '?'), count(*)" +
    ' FROM (SELECT visit, max(device) AS device, max(lang) AS lang FROM events' +
    '  WHERE ts >= $S $F(visit) GROUP BY visit) p' +
    ' LEFT JOIN visits v ON v.visit = p.visit GROUP BY 1, 2, 3',
  // 11 Web Vitals over the range: p75 and share rated good and poor
  'SELECT metric, value, n, good, poor FROM (' +
    ' SELECT metric, value, row_number() OVER w AS rn, count(*) OVER p AS n,' +
    "  avg(rating = 'good') OVER p AS good, avg(rating = 'poor') OVER p AS poor" +
    ' FROM vitals WHERE ts >= $S $F(visit)' +
    ' WINDOW p AS (PARTITION BY metric), w AS (p ORDER BY value)' +
    ') WHERE rn = (3 * n + 3) / 4',
  // 12 p75 per day of LCP, INP and CLS
  'SELECT metric, d, value, n FROM (' +
    ` SELECT metric, ${day('ts')} AS d, value,` +
    '  row_number() OVER w AS rn, count(*) OVER p AS n' +
    " FROM vitals WHERE ts >= $S $F(visit) AND metric IN ('LCP', 'INP', 'CLS')" +
    ` WINDOW p AS (PARTITION BY metric, ${day('ts')}), w AS (p ORDER BY value)` +
    ') WHERE rn = (3 * n + 3) / 4',
  // 13 Top errors
  "SELECT message, coalesce(file, ''), line, count(*), count(DISTINCT visit), max(ts) FROM errors" +
    ' WHERE ts >= $S $F(visit) GROUP BY message, file, line ORDER BY 4 DESC, 6 DESC LIMIT 10',
];

/** Turns a template into SQL with `?` placeholders and its arguments, in order. */
const compile = (template: string, since: number, filters: Filters): Statement => {
  const match = matchingViews(filters, since);
  const args: SqlValue[] = [];
  const sql = template.replace(/\$S\b|\$F\(([\w.]+)\)/g, (token, column?: string) => {
    if (token === '$S') {
      args.push(since);
      return '?';
    }
    if (!match) return '';
    args.push(...match.args);
    return `AND ${column} IN (${match.sql})`;
  });
  return { sql, args };
};

export const statementsFor = (since: number, filters: Filters = {}): Statement[] =>
  queries.map((q) => compile(q, since, filters));

/* ---------- Rows → data ---------- */

const num = (v: Row[number] | undefined) => (v === null || v === undefined ? 0 : Number(v));
const str = (v: Row[number] | undefined) => (v === null || v === undefined ? '' : String(v));

const byValue = (a: Count, b: Count) => b.value - a.value || a.label.localeCompare(b.label);

/**
 * Sums values per label, largest first, keeping each label's filter. For folding
 * already-aggregated rows.
 */
const fold = (rows: [label: string, value: number, filter?: Filters][]): Count[] => {
  const totals = new Map<string, Count>();
  for (const [label, value, filter] of rows) {
    const count = totals.get(label);
    if (count) count.value += value;
    else totals.set(label, { label, value, ...(filter ? { filter } : {}) });
  }
  return [...totals.values()].sort(byValue);
};

/** One value per day in the range; days without rows get `empty`. */
const fillDays = (
  days: string[],
  rows: Map<string, { value: number; n?: number }>,
  empty: number | null,
): DailyPoint[] =>
  days.map((d) => {
    const row = rows.get(d);
    return row ? { day: d, ...row } : { day: d, value: empty };
  });

/** In the order of `labels`, with zeros for missing ones. */
const ordered = (labels: readonly string[], rows: Row[]): Count[] => {
  const map = new Map(rows.map((r) => [str(r[0]), num(r[1])]));
  return labels.map((label) => ({ label, value: map.get(label) ?? 0 }));
};

export function toDashboard(range: RangeDays, days: string[], results: Row[][]): DashboardData {
  const r = (i: number) => results[i] ?? [];
  const kpi = r(0)[0] ?? [];

  const daily = r(1);
  const views = fillDays(
    days,
    new Map(daily.map((row) => [str(row[0]), { value: num(row[1]) }])),
    0,
  );
  const visitors = fillDays(
    days,
    new Map(daily.map((row) => [str(row[0]), { value: num(row[2]) }])),
    0,
  );

  const sections = ordered(sectionIds, r(4));
  const reachedContact = sections.find((s) => s.label === 'contact')?.value ?? 0;

  const events = r(6).map((row) => ({
    name: str(row[0]),
    detail: str(row[1]),
    count: num(row[2]),
    views: num(row[3]),
  }));
  const of = (name: string) => events.filter((e) => e.name === name);

  const geo = r(8).map((row) => ({ country: str(row[0]), city: str(row[1]), count: num(row[2]) }));
  const tech = r(9).map((row) => ({ browser: str(row[0]), os: str(row[1]), count: num(row[2]) }));
  const perView = r(10).map((row) => ({
    device: str(row[0]),
    lang: str(row[1]),
    browserLang: str(row[2]),
    count: num(row[3]),
  }));

  const vitalsDaily = Object.fromEntries(
    coreVitals.map((metric) => {
      const rows = r(12).filter((row) => row[0] === metric);
      const map = new Map(rows.map((row) => [str(row[1]), { value: num(row[2]), n: num(row[3]) }]));
      return [metric, fillDays(days, map, null)];
    }),
  ) as Record<CoreVital, DailyPoint[]>;

  const medianRow = r(3)[0];

  return {
    range,
    days,
    kpis: {
      views: num(kpi[0]),
      visitors: num(kpi[1]),
      returning: num(kpi[2]),
      medianEngaged: medianRow ? num(medianRow[0]) : null,
      reachedContact,
    },
    views,
    visitors,
    engaged: ordered(engagedBuckets, r(2)),
    sections,
    jobs: r(5).map((row) => ({ label: str(row[0]), value: num(row[1]) })),
    contact: {
      seen: reachedContact,
      started: of('contact_form_start').reduce((sum, e) => sum + e.views, 0),
      succeeded: of('contact_form_submit').find((e) => e.detail === 'success')?.views ?? 0,
      results: of('contact_form_submit')
        .map((e) => ({ label: e.detail, value: e.count }))
        .sort(byValue),
      social: of('contact_social_click')
        .map((e) => ({ label: e.detail, value: e.count }))
        .sort(byValue),
    },
    nav: of('nav_click')
      .map((e) => ({ label: e.detail, value: e.count }))
      .sort(byValue),
    languageSwitches: of('language_switch')
      .map((e) => ({ label: e.detail, value: e.count }))
      .sort(byValue),
    prints: of('page_print').reduce((sum, e) => sum + e.count, 0),
    cvDownloads: of('cv_download')
      .map((e) => ({ label: e.detail, value: e.count }))
      .sort(byValue),
    sources: r(7).map((row) => ({
      kind: str(row[0]) as SourceRow['kind'],
      source: str(row[1]),
      views: num(row[2]),
      visitors: num(row[3]),
      reachedContact: num(row[4]),
    })),
    countries: fold(geo.map((g) => [g.country, g.count, { country: g.country }])).slice(0, 15),
    cities: fold(
      geo
        .filter((g) => g.city)
        .map((g) => [`${g.city}, ${g.country}`, g.count, { country: g.country, city: g.city }]),
    ).slice(0, 15),
    browsers: fold(tech.map((t) => [t.browser, t.count, { browser: t.browser }])),
    oses: fold(tech.map((t) => [t.os, t.count, { os: t.os }])),
    devices: fold(perView.map((v) => [v.device, v.count, { device: v.device }])),
    languages: fold(
      perView.map((v) => [
        `Page ${v.lang.toUpperCase()} · browser ${v.browserLang.toUpperCase()}`,
        v.count,
        { lang: v.lang, blang: v.browserLang },
      ]),
    ),
    vitals: r(11)
      .map((row) => ({
        metric: str(row[0]) as VitalName,
        p75: num(row[1]),
        n: num(row[2]),
        good: num(row[3]),
        poor: num(row[4]),
      }))
      .sort(
        (a, b) =>
          Object.keys(vitalThresholds).indexOf(a.metric) -
          Object.keys(vitalThresholds).indexOf(b.metric),
      ),
    vitalsDaily,
    errors: r(13).map((row) => ({
      message: str(row[0]),
      file: str(row[1]),
      line: row[2] === null || row[2] === undefined ? null : num(row[2]),
      count: num(row[3]),
      views: num(row[4]),
      lastSeen: num(row[5]),
    })),
  };
}

/** The dashboard with no rows at all: what an empty database shows. */
export const emptyDashboard = (range: RangeDays, now = Date.now()): DashboardData => {
  const { days } = rangeOf(range, now);
  return toDashboard(range, days, []);
};

/** Reads the whole dashboard, narrowed to `filters`, in one round trip. Throws when Turso fails. */
export async function loadDashboard(
  db: { url: string; authToken: string },
  range: RangeDays,
  filters: Filters = {},
  now = Date.now(),
): Promise<DashboardData> {
  const { since, days } = rangeOf(range, now);
  const results = await runBatch({ ...db, timeoutMs: 8000 }, statementsFor(since, filters));
  return toDashboard(range, days, results);
}
