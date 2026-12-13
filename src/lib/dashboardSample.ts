/**
 * Made-up numbers for the /admin/analytics dashboard in `pnpm dev`, when no database is
 * configured, so every chart can be reviewed locally. Deterministic: the same range always shows
 * the same data. Never used in production. Filters only change the links: the numbers stay the same.
 */
import {
  type Count,
  type DashboardData,
  type DailyPoint,
  type Filters,
  type RangeDays,
  rangeOf,
} from './dashboard';

/** Small seeded PRNG (mulberry32). */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Adds the filter each row applies when clicked. */
const filterBy = (items: Count[], filterOf: (label: string) => Filters): Count[] =>
  items.map((item) => ({ ...item, filter: filterOf(item.label) }));

const share = (total: number, weights: [string, number][]): Count[] => {
  const sum = weights.reduce((s, [, w]) => s + w, 0);
  return weights.map(([label, w]) => ({ label, value: Math.round((total * w) / sum) }));
};

export function sampleDashboard(range: RangeDays, now = Date.now()): DashboardData {
  const rnd = random(range);
  const { days } = rangeOf(range, now);

  const views: DailyPoint[] = days.map((day, i) => {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    const base = weekday === 0 || weekday === 6 ? 3 : 9;
    // One spike, as when a link is shared in an application.
    const spike = i === Math.floor(days.length * 0.6) ? 25 : 0;
    return { day, value: Math.round(base + rnd() * 8 + spike) };
  });
  const visitors = views.map((p) => ({ ...p, value: Math.round((p.value ?? 0) * 0.78) }));
  const total = views.reduce((s, p) => s + (p.value ?? 0), 0);

  const vital = (base: number, spread: number, gaps = 0.15): DailyPoint[] =>
    days.map((day) =>
      rnd() < gaps
        ? { day, value: null }
        : { day, value: base + rnd() * spread, n: 1 + Math.floor(rnd() * 12) },
    );

  const reached = Math.round(total * 0.38);
  const started = Math.round(reached * 0.22);

  return {
    range,
    days,
    kpis: {
      views: total,
      visitors: Math.round(total * 0.7),
      returning: Math.round(total * 0.12),
      medianEngaged: 74,
      reachedContact: reached,
    },
    views,
    visitors,
    engaged: share(total, [
      ['0-10s', 22],
      ['10-30s', 18],
      ['30-60s', 16],
      ['1-2m', 19],
      ['2-5m', 15],
      ['5m+', 10],
    ]),
    sections: [
      { label: 'top', value: total },
      { label: 'experience', value: Math.round(total * 0.71) },
      { label: 'skills', value: Math.round(total * 0.49) },
      { label: 'contact', value: reached },
    ],
    jobs: share(Math.round(total * 0.6), [
      ['casumo-tech-lead', 30],
      ['casumo-senior', 24],
      ['gig', 14],
      ['pixelnebula', 9],
      ['heg', 6],
      ['sign-up-technologies', 4],
      ['us-library', 2],
    ]),
    contact: {
      seen: reached,
      started,
      succeeded: Math.round(started * 0.6),
      results: [
        { label: 'success', value: Math.round(started * 0.6) },
        { label: 'invalid_email', value: 2 },
        { label: 'network', value: 1 },
      ],
      social: [
        { label: 'linkedin', value: Math.round(reached * 0.3) },
        { label: 'github', value: Math.round(reached * 0.12) },
      ],
    },
    nav: share(Math.round(total * 0.4), [
      ['header', 50],
      ['menu', 25],
      ['back_to_top', 15],
      ['brand', 10],
    ]),
    languageSwitches: [
      { label: 'en → es', value: 9 },
      { label: 'es → en', value: 4 },
    ],
    prints: 3,
    cvDownloads: [
      { label: 'header', value: 6 },
      { label: 'contact', value: 3 },
      { label: 'menu', value: 2 },
    ],
    sources: [
      {
        kind: 'referrer',
        source: 'linkedin.com',
        views: Math.round(total * 0.34),
        visitors: Math.round(total * 0.27),
        reachedContact: Math.round(total * 0.15),
      },
      {
        kind: 'direct',
        source: '(direct)',
        views: Math.round(total * 0.3),
        visitors: Math.round(total * 0.2),
        reachedContact: Math.round(total * 0.1),
      },
      {
        kind: 'referrer',
        source: 'com.linkedin.android',
        views: Math.round(total * 0.12),
        visitors: Math.round(total * 0.1),
        reachedContact: Math.round(total * 0.04),
      },
      { kind: 'ref', source: 'acme', views: 14, visitors: 5, reachedContact: 6 },
      { kind: 'ref', source: 'cv-pdf', views: 9, visitors: 7, reachedContact: 3 },
      { kind: 'referrer', source: 'google.com', views: 8, visitors: 8, reachedContact: 1 },
      { kind: 'utm', source: 'newsletter / winter', views: 4, visitors: 4, reachedContact: 0 },
    ],
    countries: filterBy(
      share(total, [
        ['ES', 46],
        ['MT', 14],
        ['GB', 12],
        ['DE', 8],
        ['NL', 6],
        ['US', 5],
        ['?', 2],
      ]),
      (country) => ({ country }),
    ),
    cities: filterBy(
      share(Math.round(total * 0.8), [
        ['Madrid, ES', 25],
        ['Sevilla, ES', 15],
        ['Valletta, MT', 12],
        ['London, GB', 11],
        ['Barcelona, ES', 8],
        ['Berlin, DE', 6],
        ['Amsterdam, NL', 5],
      ]),
      (label) => {
        const [city = '', country = ''] = label.split(', ');
        return { country, city };
      },
    ),
    browsers: filterBy(
      share(total, [
        ['Chrome', 44],
        ['Safari', 22],
        ['LinkedIn', 18],
        ['Edge', 8],
        ['Firefox', 6],
        ['Other', 2],
      ]),
      (browser) => ({ browser }),
    ),
    oses: filterBy(
      share(total, [
        ['macOS', 34],
        ['Windows', 28],
        ['iOS', 20],
        ['Android', 15],
        ['Linux', 3],
      ]),
      (os) => ({ os }),
    ),
    devices: filterBy(
      share(total, [
        ['desktop', 62],
        ['mobile', 34],
        ['tablet', 4],
      ]),
      (device) => ({ device }),
    ),
    languages: filterBy(
      share(total, [
        ['Page EN · browser EN', 38],
        ['Page ES · browser ES', 30],
        ['Page EN · browser ES', 24],
        ['Page ES · browser EN', 8],
      ]),
      (label) => {
        const [, lang = '', blang = ''] = label.match(/Page (\w+) · browser (\S+)/) ?? [];
        return { lang: lang.toLowerCase(), blang: blang.toLowerCase() };
      },
    ),
    vitals: [
      { metric: 'LCP', p75: 1840, n: total, good: 0.86, poor: 0.04 },
      { metric: 'INP', p75: 96, n: Math.round(total * 0.6), good: 0.93, poor: 0.01 },
      { metric: 'CLS', p75: 0.02, n: total, good: 0.97, poor: 0.01 },
      { metric: 'FCP', p75: 1210, n: total, good: 0.88, poor: 0.03 },
      { metric: 'TTFB', p75: 420, n: total, good: 0.91, poor: 0.02 },
    ],
    vitalsDaily: {
      LCP: vital(1300, 1600),
      INP: vital(40, 180, 0.3),
      CLS: vital(0, 0.06),
    },
    errors: [
      {
        message: "TypeError: Cannot read properties of null (reading 'focus')",
        file: '/_astro/Contact.astro_astro_type_script_index_0_lang.js',
        line: 1,
        count: 4,
        views: 3,
        lastSeen: now - 3 * 3_600_000,
      },
      {
        message: 'Unhandled rejection: AbortError',
        file: '',
        line: null,
        count: 1,
        views: 1,
        lastSeen: now - 5 * 86_400_000,
      },
    ],
  };
}
