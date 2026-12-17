/**
 * Made-up table rows for the /admin/analytics dashboard in `pnpm dev`, when no database is
 * configured, so every panel can be reviewed locally. They have the shape of db/schema.sql's tables
 * and the odd cases that real data has (listed in `sampleTables`). Deterministic: the same UTC day
 * always gives the same rows, except one scanner-like visit, which is stamped relative to `now`.
 * Used only in `pnpm dev` (through src/lib/sampleDb.ts) and by local
 * checks, never in production.
 */
import { bucketOf } from './analytics';
import { DAY, type VitalName, vitalThresholds } from './dashboard';

/** One row of a sample table, keyed by the column names of db/schema.sql. */
export type SampleRow = Record<string, string | number | null>;

export interface SampleTables {
  visits: SampleRow[];
  events: SampleRow[];
  vitals: SampleRow[];
  errors: SampleRow[];
}

/** Small seeded PRNG (mulberry32). */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Rnd = () => number;
type Weighted<T> = [T, number][];

const SEED = 20260113;
/** Days of history, ending today: the 90-day range plus five days before it. */
const DAYS = 95;
/** The index of the day with the spike (about 60% through the history, as in the old sample). */
const SPIKE_DAY = Math.floor(DAYS * 0.6);
/** Extra page views on the spike day, mostly from one shared link. */
const SPIKE_VIEWS = 120;

/** A value from `items`, drawn by weight. */
const weighted = <T>(rnd: Rnd, items: Weighted<T>): T => {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rnd() * total;
  for (const [value, weight] of items) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return items[items.length - 1]![0];
};

/** A number from `lo` up to, not including, `hi`. */
const span = (rnd: Rnd, lo: number, hi: number) => lo + rnd() * (hi - lo);

const hexOf = (rnd: Rnd, length: number) =>
  Array.from({ length }, () => Math.floor(rnd() * 16).toString(16)).join('');

/** A UUID-shaped visit ID, derived from the PRNG. */
const uuidOf = (rnd: Rnd) => {
  const h = hexOf(rnd, 32);
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
};

/** The rating web.dev gives a value: at or below `good` is good, above `poor` is poor. */
const ratingOf = (metric: VitalName, value: number) =>
  value <= vitalThresholds[metric].good
    ? 'good'
    : value > vitalThresholds[metric].poor
      ? 'poor'
      : 'needs-improvement';

const pathOf = (lang: string) => (lang === 'es' ? '/es' : '/');

const countries: Weighted<string | null> = [
  ['ES', 44],
  ['MT', 13],
  ['GB', 12],
  ['DE', 8],
  ['NL', 6],
  ['US', 5],
  ['FR', 4],
  [null, 3],
];
const cities: Record<string, Weighted<string>> = {
  ES: [
    ['Madrid', 25],
    ['Sevilla', 15],
    ['Barcelona', 8],
    ['Málaga', 4],
  ],
  MT: [['Valletta', 12]],
  GB: [['London', 12]],
  DE: [['Berlin', 6]],
  NL: [['Amsterdam', 5]],
  US: [['New York', 5]],
  FR: [['Paris', 3]],
};
/** Browser languages as browsers send them: regional, bare, odd case, and missing. */
const browserLangs: Weighted<string | null> = [
  ['es-ES', 34],
  ['en-US', 22],
  ['en-GB', 9],
  ['es', 5],
  ['en', 5],
  ['EN-gb', 3],
  ['fr-FR', 2],
  ['de', 2],
  [null, 6],
];
const referrers: Weighted<string | null> = [
  ['linkedin.com', 22],
  ['com.linkedin.android', 8],
  ['google.com', 6],
  ['github.com', 3],
  ['news.ycombinator.com', 2],
  [null, 59],
];
const jobs: Weighted<string> = [
  ['casumo-tech-lead', 30],
  ['casumo-senior', 24],
  ['gig', 14],
  ['pixelnebula', 9],
  ['heg', 6],
  ['sign-up-technologies', 4],
  ['us-library', 2],
];

interface ErrorTemplate {
  kind: 'error' | 'rejection';
  message: string;
  file: string | null;
  line: number | null;
  col: number | null;
}
const errorKinds: Weighted<ErrorTemplate> = [
  [
    {
      kind: 'error',
      message: "TypeError: Cannot read properties of null (reading 'focus')",
      file: '/_astro/Contact.astro_astro_type_script_index_0_lang.js',
      line: 1,
      col: 2345,
    },
    4,
  ],
  [
    {
      kind: 'rejection',
      message: 'Unhandled rejection: AbortError',
      file: null,
      line: null,
      col: null,
    },
    3,
  ],
  [
    {
      kind: 'error',
      message: 'ResizeObserver loop completed with undelivered notifications.',
      file: null,
      line: null,
      col: null,
    },
    2,
  ],
  [
    {
      kind: 'error',
      message: 'TypeError: Failed to fetch',
      file: '/_astro/Tracker.astro_astro_type_script_index_0_lang.js',
      line: 1,
      col: 1180,
    },
    1,
  ],
  [
    {
      kind: 'error',
      message: "SyntaxError: Unexpected token '<'",
      file: '/_astro/Filters.astro_astro_type_script_index_0_lang.js',
      line: 14,
      col: 7,
    },
    1,
  ],
  [
    {
      kind: 'error',
      message: 'Script error.',
      file: '/_astro/Tracker.astro_astro_type_script_index_0_lang.js',
      line: null,
      col: null,
    },
    1,
  ],
];

/**
 * The sample rows for the range ending `now`. Covers:
 * - visitors who return on several days, and visits with no visitor hash
 * - null country, city, browser and OS (the labels become "?" and "Other"), and browser languages
 *   that are null, two letters, regional, or in odd case
 * - `ref`, `utm_source` with and without `utm_campaign`, a referrer, and direct visits; some
 *   with `ref` and `utm_source` together
 * - visits rows written 5 s to 2 min after the first event; about 1% of page views have events but
 *   no visits row; about 4% send no events at all
 * - page views that start before UTC midnight, so their events fall on two days
 * - page views from the five days before the 90-day range
 * - every event name in src/pages/api/collect.ts, with its properties; some section views and form
 *   starts have NULL properties, as the endpoint stores them; a few visits switch language or
 *   device part way through; engaged seconds repeat (ties)
 * - Web Vitals: all five metrics for most reporting page views, INP missing for 40% of those;
 *   values with ties and ratings from vitalThresholds
 * - JavaScript errors: a few messages, repeated across visits, some with a file, some with a file
 *   and no line, some with neither
 * - one scanner-like page view (profile click, no contact section view), stamped after the latest
 *   row, so it is the newest and shows the Possible bot flag
 */
export function sampleTables(now = Date.now()): SampleTables {
  const rnd = random(SEED);
  const today = Math.floor(now / DAY) * DAY;
  const tables: SampleTables = { visits: [], events: [], vitals: [], errors: [] };
  const visitors: string[] = [];

  const pageView = (dayStart: number, spike: boolean) => {
    // A few page views start a few minutes before midnight, and their events go on past it.
    const crossing = rnd() < 0.01;
    const start = Math.floor(
      crossing ? dayStart + DAY - span(rnd, 30_000, 150_000) : dayStart + rnd() * DAY,
    );
    const visit = uuidOf(rnd);

    const roll = rnd();
    let visitor: string | null;
    if (roll < 0.06) visitor = null;
    else if (roll < 0.24 && visitors.length > 0)
      visitor = visitors[Math.floor(rnd() * visitors.length)] ?? null;
    else {
      visitor = hexOf(rnd, 32);
      visitors.push(visitor);
    }

    const country = weighted(rnd, countries);
    const city =
      country === null || rnd() < 0.08 ? null : weighted(rnd, cities[country] ?? [['Other', 1]]);
    const browser = weighted<string | null>(rnd, [
      ['Chrome', 44],
      ['Safari', 22],
      ['LinkedIn', 18],
      ['Edge', 8],
      ['Firefox', 6],
      ['Samsung', 2],
      ['Other', 2],
      [null, 3],
    ]);
    const os = weighted<string | null>(rnd, [
      ['macOS', 34],
      ['Windows', 28],
      ['iOS', 20],
      ['Android', 15],
      ['Linux', 3],
      [null, 2],
    ]);
    const browserLang = weighted(rnd, browserLangs);

    // Where the visit came from. Spike visits mostly come from LinkedIn.
    const referrer = spike && rnd() < 0.7 ? 'linkedin.com' : weighted(rnd, referrers);
    let ref: string | null = null;
    let utmSource: string | null = null;
    let utmMedium: string | null = null;
    let utmCampaign: string | null = null;
    const campaign = rnd();
    if (campaign < 0.009) ref = 'acme';
    else if (campaign < 0.016) ref = 'cv-pdf';
    else if (campaign < 0.019) {
      ref = 'acme';
      utmSource = 'newsletter';
      utmMedium = 'email';
    } else if (campaign < 0.026) {
      utmSource = 'newsletter';
      utmMedium = 'email';
      utmCampaign = 'winter';
    } else if (campaign < 0.03) {
      utmSource = 'newsletter';
      utmMedium = 'email';
    }

    // The page's language follows the browser's, mostly. The depth of the visit decides which
    // sections it reached, and each deeper section implies the ones above it.
    const spanish = (browserLang ?? '').toLowerCase().startsWith('es');
    const visitLang = rnd() < (spanish ? 0.85 : 0.1) ? 'es' : 'en';
    const device = weighted(rnd, [
      ['desktop', 62],
      ['mobile', 34],
      ['tablet', 4],
    ]);
    const depth = rnd();

    const hasVisitRow = rnd() >= 0.01;
    const visitsTs = start + span(rnd, 5_000, 120_000);
    if (hasVisitRow) {
      tables.visits.push({
        visit,
        visitor,
        country,
        city,
        browser,
        os,
        browser_lang: browserLang,
        referrer,
        ref,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        ts: Math.floor(visitsTs),
      });
    }

    // Events: offsets in ms from the page's first event, sorted before they are stored.
    const silent = !crossing && rnd() < 0.04;
    const pending: {
      at: number;
      name: string;
      props: Record<string, string | number | boolean> | null;
    }[] = [];
    const add = (
      at: number,
      name: string,
      props: Record<string, string | number | boolean> | null = null,
    ) => pending.push({ at, name, props });

    let switchAt: number | undefined;
    const switchTo = visitLang === 'es' ? 'en' : 'es';
    const flipDevice = rnd() < 0.02;

    if (!silent) {
      const sectionAt = (section: string, at: number) =>
        add(at, 'section_view', rnd() < 0.01 ? null : { section });
      sectionAt('top', 400);
      if (depth < 0.71) sectionAt('experience', span(rnd, 3_000, 30_000));
      if (depth < 0.49) sectionAt('skills', span(rnd, 15_000, 90_000));
      if (depth < 0.38) sectionAt('contact', span(rnd, 30_000, 240_000));

      if (depth < 0.71 && rnd() < 0.3) {
        const count = rnd() < 0.3 ? 2 : 1;
        for (let j = 0; j < count; j++) {
          const job = weighted(rnd, jobs);
          add(span(rnd, 5_000, 90_000), 'job_expand', { job, current: job === 'casumo-tech-lead' });
        }
      }
      if (rnd() < 0.15) {
        add(span(rnd, 10_000, 200_000), 'nav_click', {
          target: weighted(rnd, [
            ['experience', 30],
            ['contact', 30],
            ['skills', 20],
            ['top', 20],
          ]),
          source: weighted(rnd, [
            ['header', 50],
            ['menu', 25],
            ['back_to_top', 15],
            ['brand', 10],
          ]),
        });
      }
      if (rnd() < 0.015) {
        add(span(rnd, 10_000, 200_000), 'cv_download', {
          source: weighted(rnd, [
            ['header', 50],
            ['menu', 30],
            ['contact', 20],
          ]),
        });
      }
      if (rnd() < 0.01) add(span(rnd, 10_000, 200_000), 'page_print');
      if (rnd() < 0.03) {
        switchAt = span(rnd, 10_000, 120_000);
        add(switchAt, 'language_switch', { from: visitLang, to: switchTo });
      }
      if (depth < 0.38) {
        const social = weighted<string | null>(rnd, [
          ['linkedin', 25],
          ['github', 8],
          [null, 67],
        ]);
        if (social) add(span(rnd, 60_000, 240_000), 'contact_social_click', { network: social });
        if (rnd() < 0.22) {
          const startAt = span(rnd, 60_000, 240_000);
          add(startAt, 'contact_form_start');
          if (rnd() < 0.75) {
            add(startAt + span(rnd, 5_000, 30_000), 'contact_form_submit', {
              result: weighted(rnd, [
                ['success', 86],
                ['invalid_email', 9],
                ['network', 5],
              ]),
            });
          }
        }
      }

      // Engaged time is sent once per page view, when the page is hidden: its offset is the
      // time spent. Seconds are rounded to tens for many visits, so values repeat.
      if (crossing || rnd() < 0.9) {
        const raw = Math.exp(rnd() * Math.log(900));
        const seconds = crossing
          ? Math.round(span(rnd, 200, 900))
          : Math.max(5, Math.round(rnd() < 0.35 ? Math.round(raw / 10) * 10 : raw));
        add(seconds * 1000, 'engaged_time', {
          seconds,
          bucket: bucketOf(seconds),
          max_scroll: Math.round(rnd() * 100),
        });
      }
    }

    pending.sort((a, b) => a.at - b.at);
    pending.forEach((event, index) => {
      const lang = switchAt !== undefined && event.at > switchAt ? switchTo : visitLang;
      let eventDevice = device;
      if (flipDevice && index % 2 === 1) eventDevice = device === 'mobile' ? 'tablet' : 'mobile';
      tables.events.push({
        ts: Math.floor(start + event.at),
        visit,
        path: pathOf(lang),
        lang,
        device: eventDevice,
        name: event.name,
        props: event.props ? JSON.stringify(event.props) : null,
      });
    });

    // Web Vitals: all five metrics for most reporting page views, INP missing for 40% of those.
    if (rnd() < 0.85) {
      const reportAt = Math.floor(start + span(rnd, 1_500, 30_000));
      const conn = weighted<string | null>(rnd, [
        ['4g', 80],
        [null, 20],
      ]);
      const nav = weighted<string | null>(rnd, [
        ['navigate', 90],
        ['back-forward', 6],
        ['reload', 3],
        [null, 1],
      ]);
      const metrics: [VitalName, number][] = [
        ['LCP', Math.round((1100 + rnd() * rnd() * 4200) / 100) * 100],
        ['CLS', Math.round(rnd() * rnd() * 40) / 100],
        ['FCP', Math.round((500 + rnd() * rnd() * 3200) / 10) * 10],
        ['TTFB', Math.round((120 + rnd() * rnd() * 1900) / 10) * 10],
      ];
      if (rnd() >= 0.4) metrics.push(['INP', Math.round((40 + rnd() * rnd() * 500) / 8) * 8]);
      for (const [metric, value] of metrics) {
        tables.vitals.push({
          ts: reportAt,
          visit,
          path: pathOf(visitLang),
          lang: visitLang,
          device,
          conn,
          metric,
          value,
          rating: ratingOf(metric, value),
          nav,
          attribution: null,
        });
      }
    }

    if (rnd() < 0.015) {
      const error = weighted(rnd, errorKinds);
      tables.errors.push({
        ts: Math.floor(start + span(rnd, 2_000, 60_000)),
        visit,
        path: pathOf(visitLang),
        lang: visitLang,
        device,
        conn: null,
        kind: error.kind,
        message: error.message,
        file: error.file,
        line: error.line,
        col: error.col,
      });
    }
  };

  for (let day = 0; day < DAYS; day++) {
    const dayStart = today - (DAYS - 1 - day) * DAY;
    const weekend = [0, 6].includes(new Date(dayStart).getUTCDay());
    const views = Math.round((weekend ? 18 : 40) * (0.7 + rnd() * 0.6));
    // The spike day gets extra page views on top of its normal count.
    const extra = day === SPIKE_DAY ? SPIKE_VIEWS : 0;
    for (let n = 0; n < views + extra; n++) pageView(dayStart, n >= views);
  }

  // One scanner-like visit, always the newest row, so Recent visits shows it at the top: a
  // profile click with no contact section view. Written without the PRNG, so no other row moves.
  const botStart =
    tables.visits.reduce((latest, v) => Math.max(latest, Number(v.ts)), now) + 60_000;
  const botVisit = 'bot00000-0000-4000-8000-0000000000b1';
  tables.visits.push({
    visit: botVisit,
    visitor: null,
    country: 'US',
    city: 'Ashburn',
    browser: 'Chrome',
    os: 'Linux',
    browser_lang: 'en-US',
    referrer: null,
    ref: null,
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
    ts: botStart + 8_000,
  });
  for (const [at, name, props] of [
    [400, 'section_view', { section: 'top' }],
    [1_200, 'contact_social_click', { network: 'linkedin' }],
  ] as const) {
    tables.events.push({
      ts: botStart + at,
      visit: botVisit,
      path: '/',
      lang: 'en',
      device: 'desktop',
      name,
      props: JSON.stringify(props),
    });
  }
  return tables;
}
