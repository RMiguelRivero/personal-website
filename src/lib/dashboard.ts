/**
 * The /admin/analytics dashboard (src/pages/admin/analytics.astro): its ranges, filters and the
 * shape of its data, over the tables that src/pages/api/collect.ts writes (db/schema.sql).
 *
 * The rows are read and the numbers computed in src/lib/dashboardRows.ts; `toDashboard` turns
 * those result sets into what the page shows. Days are UTC days. Percentiles use the nearest-rank
 * method.
 */
import { engagedBuckets, sectionIds } from './analytics';
import type { BotAssessment } from './botSignal';
import type { Row } from './turso';

export const ranges = [7, 30, 90] as const;
export type RangeDays = (typeof ranges)[number];
export const DEFAULT_RANGE: RangeDays = 30;

export const parseRange = (value: string | null): RangeDays =>
  ranges.find((r) => String(r) === value) ?? DEFAULT_RANGE;

export interface Count {
  label: string;
  value: number;
  /** Distinct visitors behind `value`, for the lists that have them. */
  visitors?: number;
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

/** One page view in the "Recent visits" list. */
export interface RecentVisit {
  visit: string;
  ts: number; // epoch ms
  /** "Madrid, ES", "ES" or "–". */
  place: string;
  /** "Chrome · macOS". */
  tech: string;
  device: string | null;
  /** The Sources panel's label for the visit. */
  source: string;
  /** Engagement events, not counting the engaged-time total. */
  events: number;
  engaged: number | null; // seconds
  bot: BotAssessment;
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
  /** The newest page views that match the filters. Set by `dashboardFromRows`. */
  recent: RecentVisit[];
}

/* ---------- Range ---------- */

export const DAY = 86_400_000;
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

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

/** The page's data from the result sets of `resultsFor` (src/lib/dashboardRows.ts). */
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

  /** Distinct visitors by list and key (result set 14); a list without rows shows no column. */
  const visitorsOf = (list: string, labelOf: (a: string, b: string) => string) => {
    const map = new Map<string, number>();
    for (const row of r(14)) {
      if (str(row[0]) === list) map.set(labelOf(str(row[1]), str(row[2])), num(row[3]));
    }
    return (counts: Count[]): Count[] =>
      map.size === 0 ? counts : counts.map((c) => ({ ...c, visitors: map.get(c.label) ?? 0 }));
  };
  const withCountryVisitors = visitorsOf('country', (a) => a);
  const withCityVisitors = visitorsOf('city', (country, city) => `${city}, ${country}`);
  const withBrowserVisitors = visitorsOf('browser', (a) => a);
  const withOsVisitors = visitorsOf('os', (a) => a);
  const withDeviceVisitors = visitorsOf('device', (a) => a);
  const withLanguageVisitors = visitorsOf(
    'language',
    (lang, blang) => `Page ${lang.toUpperCase()} · browser ${blang.toUpperCase()}`,
  );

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
    countries: withCountryVisitors(
      fold(geo.map((g) => [g.country, g.count, { country: g.country }])).slice(0, 15),
    ),
    cities: withCityVisitors(
      fold(
        geo
          .filter((g) => g.city)
          .map((g) => [`${g.city}, ${g.country}`, g.count, { country: g.country, city: g.city }]),
      ).slice(0, 15),
    ),
    browsers: withBrowserVisitors(
      fold(tech.map((t) => [t.browser, t.count, { browser: t.browser }])),
    ),
    oses: withOsVisitors(fold(tech.map((t) => [t.os, t.count, { os: t.os }]))),
    devices: withDeviceVisitors(
      fold(perView.map((v) => [v.device, v.count, { device: v.device }])),
    ),
    languages: withLanguageVisitors(
      fold(
        perView.map((v) => [
          `Page ${v.lang.toUpperCase()} · browser ${v.browserLang.toUpperCase()}`,
          v.count,
          { lang: v.lang, blang: v.browserLang },
        ]),
      ),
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
    recent: [],
  };
}

/** The dashboard with no rows at all: what an empty database shows. */
export const emptyDashboard = (range: RangeDays, now = Date.now()): DashboardData => {
  const { days } = rangeOf(range, now);
  return toDashboard(range, days, []);
};
