# personal-website

Single-page resume and portfolio built with **Astro (SSR)** on **Vercel**, with no UI framework and no Tailwind. The content comes from JSON Resume files in English and Spanish, and the contact form sends mail through [Resend](https://resend.com).

## Quick start

You need Node 24 (see `.nvmrc`) and pnpm. Dependencies must have been published at least 3 days ago: the limit is `minimumReleaseAge` in `pnpm-workspace.yaml`.

```bash
pnpm install
cp .env.example .env.local   # add RESEND_API_KEY and CONTACT_TO_EMAIL
pnpm dev
```

`.env.local` is git-ignored, so your key stays out of the repository. The contact form cannot send until both values are set.

## Customizing

Edit the resume in [`src/data/resume.en.json`](src/data/resume.en.json) and [`src/data/resume.es.json`](src/data/resume.es.json). Each language has its own file, and both follow the [JSON Resume v1.0.0 schema](https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json).

The hero tiles read the short copy in the `x-site` block of each file (headline, tagline, current highlights, focus areas, AI note, location, stack). The "Where I've worked" tile is built from each job's `industry`, oldest first, and the current job's industry is highlighted.

## Contact form

The form posts to `/api/contact`, which sends the message through Resend with a small client in [`src/lib/resend.ts`](src/lib/resend.ts).

- `RESEND_API_KEY`: a Resend API key with **Sending access**.
- `CONTACT_TO_EMAIL`: where messages arrive.
- `CONTACT_FROM_EMAIL` (optional): the sender. The default is `Portfolio <onboarding@resend.dev>`.

Until you verify a domain in Resend, the default sender only delivers to the email address on your Resend account, so set `CONTACT_TO_EMAIL` to that address. Sending to any other address returns a 403. Verify a domain at [resend.com/domains](https://resend.com/domains) to lift the limit. Messages carry the visitor's address as Reply-To, so Reply goes straight to them.

Spam protection: a hidden honeypot field, and a limit of 5 messages per 10 minutes per IP address (counted per running server instance).

## Analytics and Real User Monitoring

One script, [`src/components/Tracker.astro`](src/components/Tracker.astro), reports engagement events, Core Web Vitals (LCP, INP, CLS, FCP, TTFB, with attribution) and JavaScript errors to [`src/pages/api/collect.ts`](src/pages/api/collect.ts), which stores them in a [Turso](https://turso.tech) database (free plan). The tables are in [`db/schema.sql`](db/schema.sql). The endpoint talks to Turso over its HTTP API with plain `fetch` ([`src/lib/turso.ts`](src/lib/turso.ts)), so there is no database driver. Vercel Web Analytics still counts page views.

**Events** (table `events`, properties as JSON in `props`):

| Event                  | Properties                                                                          | When                                                                                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `engaged_time`         | `seconds`, `bucket` (0-10s … 5m+), `max_scroll` (0–100)                             | Each time the page is hidden, with the running total; one row per page view, updated in place. Counts visible time only, and stops 30 s after the last scroll, pointer or key input. |
| `section_view`         | `section` (top, experience, skills, contact)                                        | Once per section, when half of it, or a section filling half the screen, stays in view for 1 s                                                                                       |
| `job_expand`           | `job` (the job's `id` in the resume files), `current`                               | Once per job card opened                                                                                                                                                             |
| `contact_social_click` | `network` (linkedin, github)                                                        | Click on a profile link                                                                                                                                                              |
| `contact_form_start`   | none                                                                                | First focus in the contact form                                                                                                                                                      |
| `contact_form_submit`  | `result` (success, an error code from `src/lib/contactErrors.ts`, network, unknown) | When the form's request settles                                                                                                                                                      |
| `nav_click`            | `target` (section), `source` (header, menu, brand, back_to_top)                     | Click on an in-page link                                                                                                                                                             |
| `language_switch`      | `from`, `to`                                                                        | Click on the EN/ES switch                                                                                                                                                            |
| `page_print`           | none                                                                                | The page is printed or saved as PDF (once per page view)                                                                                                                             |

Every row also has the time, the page (`/` or `/es/`), the language and a device class (mobile, tablet or desktop). Web Vitals (table `vitals`, one row per metric per page view) and errors (table `errors`) add the connection type when the browser reports it.

**Location:** each `visits` row also stores `country` (ISO code, e.g. `ES`) and `city`, read from Vercel's IP geolocation headers (`x-vercel-ip-country`, `x-vercel-ip-city`). They are approximate: VPNs and company proxies show their exit point. City is the most identifying field stored: with low traffic, a city and a time can point to one company or person, so treat the data accordingly.

**Source and language:** each `visits` row also stores where the visit came from and the browser's language:

- `referrer`: the hostname of the site the visitor came from, without `www.` (e.g. `linkedin.com`, `google.com`; LinkedIn's Android app reports `com.linkedin.android`). Empty for direct visits, email and chat apps, and links between our own pages.
- `ref`, `utm_source`, `utm_medium`, `utm_campaign`: read from the page address. Use them on links you share, e.g. `https://<site>/?ref=acme` in one application or `?ref=cv-pdf` in the PDF résumé, to see when that link is opened and what was read. Values are limited to 100 letters, digits, spaces and `. _ ~ + -`; other parameters are ignored.
- `browser_lang`: the browser's preferred language (e.g. `es-ES`), to compare with the page version chosen.

**Browser and OS:** each `visits` row also stores a `browser` family (Chrome, Safari, Firefox, Edge, Samsung, LinkedIn or Other) and an `os` family (Windows, macOS, iOS, Android, Linux, ChromeOS or Other), parsed from the user agent in [`src/lib/userAgent.ts`](src/lib/userAgent.ts). No versions or device models are kept. LinkedIn is LinkedIn's in-app browser on iOS and Android, where many recruiters open profile links. Other in-app browsers count as Other, and iPads in desktop mode as macOS.

**Returning visitors** (table `visits`, one row per page view): `visitor` is a SHA-256 hash of a random salt, the IP address and the user agent, computed on the server. The salt changes at the start of each UTC month and the old one is deleted (table `salts` holds only the current one), so the same browser on the same network is recognized across days within a month, but never across months. This is the same approach as Umami's default. It can't tell people apart who share an IP address and browser, and it counts a visitor as new when their IP address changes (mobile data, VPN, another network). Deleting a visit (see [Dashboard](#dashboard)) removes its `visits` row, so its visitor hash goes with it.

- **Privacy:** no cookies and no form contents. Nothing is stored in the browser, except one flag you can set yourself (see **Excluding yourself** below). IP addresses and user agents are never stored or logged: the server reads them only to drop crawlers and to compute the monthly visitor hash above. Country, city and the browser and OS families are stored as described above. Rows from one page view share a random `visit` ID that exists only in that page's memory. Query strings and hashes are stripped from URLs, except the `ref` and `utm_*` values above. Only the referring site's hostname is kept, never the page. Errors from other origins (extensions, third-party scripts) are ignored, at most 5 errors and 100 events are sent per page view, and crawlers are dropped by user agent (read for that check only).
- **Sending:** everything is queued and sent in one beacon when the page is hidden (tab switch, navigation, close). Errors and the contact-form result go out at once.
- **Production only:** preview and local builds render the script as off, and the endpoint stores nothing outside production. To check the script anywhere, open a page with `?analytics=debug`: it prints each event, metric, error and batch to the console and sends nothing. In `pnpm dev` the endpoint validates posted batches and prints them to the terminal.
- **Excluding yourself:** open any page of the site with `?analytics=off` once in a browser (for example `https://your-domain/?analytics=off`) and that browser sends nothing from then on, not even page views or errors. `?analytics=on` undoes it. The flag is a single `localStorage` entry (`analytics-off`), so it applies per browser and per device, and a private window forgets it. The address bar is cleaned up, and the visit that sets the flag is not recorded. `/admin/analytics` shows whether the browser you are using is excluded, with a link to switch it.
- **Fallback:** if Turso is not configured or a write fails, the batch is written to the runtime logs at warning level (search for `collect`), so nothing is lost silently.

**Setup** (once). The database lives in Turso's Ireland location (`aws-eu-west-1`), the same AWS region as the Vercel functions (`dub1`, see `vercel.json`), so writes stay short and visitor data stays in the EU. If you move one, move the other.

```bash
turso group create default --location aws-eu-west-1   # the free plan has one group
turso db create <database-name> --group default
turso db shell <database-name> < db/schema.sql
turso db show --url <database-name>                   # → TURSO_DATABASE_URL
turso db tokens create <database-name>                # → TURSO_AUTH_TOKEN
```

Add both values in Vercel for the **Production** environment only, then redeploy. Run the schema again after changing it: every statement is idempotent.

**Querying** (`turso db shell <database-name>`), for example:

```sql
-- Engaged-time buckets, last 30 days
SELECT json_extract(props, '$.bucket') AS bucket, count(*) FROM events
WHERE name = 'engaged_time' AND ts > (unixepoch() - 30 * 86400) * 1000 GROUP BY bucket;

-- How far visitors get: page views that saw each section
SELECT json_extract(props, '$.section') AS section, count(DISTINCT visit) FROM events
WHERE name = 'section_view' GROUP BY section;

-- Page views by country and city, last 30 days
SELECT country, city, count(*) FROM visits
WHERE ts > (unixepoch() - 30 * 86400) * 1000 GROUP BY country, city ORDER BY 3 DESC;

-- Web Vitals by browser and OS: share of LCP rated good, last 30 days
SELECT v.browser, v.os, count(*) AS views, round(avg(m.rating = 'good') * 100) AS pct_good
FROM vitals m JOIN visits v USING (visit)
WHERE m.metric = 'LCP' AND m.ts > (unixepoch() - 30 * 86400) * 1000
GROUP BY v.browser, v.os ORDER BY views DESC;

-- Where visits come from, and how many reach the contact section, last 30 days
SELECT coalesce(v.ref, v.utm_source, v.referrer, '(direct)') AS source, count(*) AS views,
       count(DISTINCT s.visit) AS reached_contact
FROM visits v LEFT JOIN events s
  ON s.visit = v.visit AND s.name = 'section_view' AND json_extract(s.props, '$.section') = 'contact'
WHERE v.ts > (unixepoch() - 30 * 86400) * 1000
GROUP BY source ORDER BY views DESC;

-- Which jobs get opened
SELECT json_extract(props, '$.job') AS job, count(*) FROM events
WHERE name = 'job_expand' GROUP BY job ORDER BY 2 DESC;

-- Visitors this month, and how many came back on another day
SELECT count(*) AS visitors, sum(days > 1) AS came_back FROM (
  SELECT visitor, count(DISTINCT date(ts / 1000, 'unixepoch')) AS days FROM visits
  WHERE visitor IS NOT NULL AND ts >= unixepoch('now', 'start of month') * 1000
  GROUP BY visitor
);

-- LCP per day: page views and share rated good
SELECT date(ts / 1000, 'unixepoch') AS day, count(*) AS views,
       round(avg(rating = 'good') * 100) AS pct_good
FROM vitals WHERE metric = 'LCP' GROUP BY day ORDER BY day DESC;
```

### Dashboard

[`/admin/analytics`](src/pages/admin/analytics.astro) shows the same data without a shell: key figures (page views, visitors, returning visitors, median engaged time, share reaching the contact section), page views per day, engaged-time buckets, how far visitors read, the contact funnel with form results and profile clicks, jobs opened, in-page navigation and language switches, sources, countries and cities, browsers, operating systems, devices, page vs browser language, Web Vitals (p75 and share rated good, and LCP, INP and CLS per day against their thresholds) and the top JavaScript errors. A Recent visits panel lists the newest page views; each links to [`/admin/analytics/visit/<id>`](src/pages/admin/analytics/visit/%5Bid%5D.astro), which shows that one page view in full: where it came from and everything it reported as a timeline (events and errors with the time since the first event, then its Web Vitals, which have no time of their own). That page reads the four tables for the visit straight from Turso, so a visit that just happened is there at once, while the dashboard's lists follow the 5-minute cache (use Refresh). The visit page also has a **Delete this visit** button: it opens a confirm dialog, then sends a form POST to `/admin/analytics/visit/<id>/delete`. The admin guard checks it, Astro's same-origin check applies, and one transaction deletes the visit's rows from `events`, `vitals`, `errors` and `visits`. The dashboard's cache is dropped, and the browser lands on the dashboard with a notice of what was removed. A visit that looks automated (see the rules below) gets a traffic light in the first column of the Recent visits panel: red when it is likely a bot, orange when it possibly is, green otherwise, with the reasons on hover, and a note on its detail page. It is only a flag: nothing is excluded from any figure. The rules are a list in [`src/lib/botSignal/`](src/lib/botSignal/index.ts), one file each under `rules/`: to add one, write a `BotRule` (an `id`, a `reason` and a `test` over the visit) there, keep anything pure it needs in `utils.ts` (tested in `utils.test.ts`, run `pnpm test`) and add it to `botRules`. A rule is `strong` or `weak`: one strong match, or two weak ones, makes the visit red (likely a bot); a single weak match makes it orange (possible); no match is green. Pick 7, 30 or 90 days at the top (`?range=`). Days are UTC days.

**Filters:** click a country, city, browser, OS, device, language or source to narrow the whole page to those page views. Filters add up, show as chips at the top (× removes one, "Clear all" removes all) and live in the address, so a filtered view can be bookmarked: `country`, `city`, `browser`, `os`, `device` (mobile, tablet, desktop), `lang` (page language: en, es), `blang` (browser language, e.g. `es`) and `source` (as the Sources table shows it, e.g. `linkedin.com`, `acme` for `?ref=acme`, `newsletter / winter` for utm, `(direct)`). `?` stands for unknown, e.g. `country=?`. The site has only two pages, `/` and `/es/`, so the page-language filter is also the page filter. With few matching page views (under 20), the page says so: percentages then swing a lot, and with a city and a source combined, a result can come down to one person.

- **Access:** HTTP Basic Auth. The browser asks for a password, which is checked against `ADMIN_PASSWORD` (any username). If `ADMIN_PASSWORD` is not set, the page answers 401 to everyone, except in `pnpm dev`. Use a long random password (e.g. `openssl rand -base64 24`). Basic Auth sends it with every request, so only open the page over HTTPS.
- **Never cached or indexed:** the route is excluded from ISR in `astro.config.mjs` (a cached copy would be served without the password) and answers with `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`. Only the rows read from the database are cached, on the server (see **Cost**).
- **Read-only:** the dashboard and the visit page read with `TURSO_READ_TOKEN`, a read-only token. The one write on the admin pages is the **Delete this visit** button on a visit page. It uses the collector's `TURSO_AUTH_TOKEN` and is shown in Production only, so Preview and sample mode show no button.
- **Cost:** four statements read the last 90 days of `visits`, `events`, `vitals` and `errors` as plain rows ([`src/lib/dashboardRows.ts`](src/lib/dashboardRows.ts)), and the page computes every number from them in TypeScript, including percentiles and the median (nearest rank). The rows are kept for 5 minutes in Vercel's Runtime Cache ([`src/lib/dashboardCache.ts`](src/lib/dashboardCache.ts)), so page loads, range changes and filter clicks within that time don't reach Turso, and a cache miss costs one request with those four statements. A miss reads every row of the last 90 days once, which is far below the free plan's monthly allowance when the cache absorbs the repeat loads. Refresh in the page (`?refresh=1`) skips the cache and reads the database again. The cache is per region and server side only: it is never a CDN cache, because the page sits behind a password.
- **No JavaScript:** charts are inline SVG rendered on the server, in the site's colours from `tokens.css`. Hover a bar or a day for its value. Each daily chart has a table view.
- **Locally:** `pnpm dev` and open http://localhost:4321/admin/analytics. Without a database it shows made-up sample data (with a banner saying so; filters change only its links, not its numbers) and `?sample=0` shows the empty state. To see real numbers, put `TURSO_DATABASE_URL` and `TURSO_READ_TOKEN` in `.env.local`; with `ADMIN_PASSWORD` there too, the dev server asks for it like production does.

Setup (once):

```bash
turso db tokens create <database-name> --read-only    # → TURSO_READ_TOKEN
openssl rand -base64 24                              # → ADMIN_PASSWORD
```

Add both in Vercel for the **Production** environment only (as Sensitive variables), then redeploy.

Visitor counts follow the monthly hash: over 30 or 90 days, someone who visits in two calendar months counts as two visitors, and "returning" means seen on more than one day within a month.

## Deploying to Vercel

1. Import the repository in Vercel (framework preset: Astro).
2. Add `RESEND_API_KEY` and `CONTACT_TO_EMAIL` under Project → Settings → Environment Variables. Add `CONTACT_FROM_EMAIL` only if you use a verified domain. For analytics, add `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, and for the dashboard `TURSO_READ_TOKEN` and `ADMIN_PASSWORD` (all Production only, see [Analytics and Real User Monitoring](#analytics-and-real-user-monitoring) and [Dashboard](#dashboard)).
3. Enable **Web Analytics** and **Speed Insights** in the project dashboard. The components are already in `Layout.astro`.
4. Optional: add a Firewall rate-limit rule for `/api/contact`.

The page is server-rendered with ISR, so the CDN caches it and it refreshes on every deploy or every 24 hours. The function region is set in `vercel.json` (`dub1`, Dublin): close to a mostly European audience and in the same AWS region as the Turso database. Keep the two together if you change it.

## Scripts

| Command             | What it does                                     |
| ------------------- | ------------------------------------------------ |
| `pnpm dev`          | Starts the dev server on http://localhost:4321   |
| `pnpm build`        | Builds the production site into `.vercel/output` |
| `pnpm check`        | Type-checks the Astro and TypeScript code        |
| `pnpm format`       | Formats the project with Biome (writes files)    |
| `pnpm format:check` | Reports formatting differences without writing   |

## Project layout

```
├── astro.config.mjs          # SSR, i18n, Vercel adapter (ISR), env schema, site URL
├── vercel.json               # region, cache + security headers
├── biome.json                # formatter (pnpm format / pnpm format:check)
├── pnpm-workspace.yaml       # pnpm settings, incl. the 3-day minimum release age
├── .nvmrc                    # Node 24
├── .env.example              # Resend, Turso and dashboard variables
├── .vscode/                  # Biome as formatter, format on save
├── public/
│   ├── favicon.ico, favicon.svg, apple-touch-icon.png   # made from the GitHub avatar
│   └── fonts/                # self-hosted Inter Tight (inter-tight-latin.woff2) + its OFL licence
└── src/
    ├── data/resume.{en,es}.json  # ← edit me (one per locale)
    ├── i18n/ui.ts            # UI strings per locale + helpers
    ├── lib/
    │   ├── resume.ts         # JSON Resume types, date helpers, company and industry lists
    │   ├── icons.ts          # name → Simple Icons inline SVG (server-side)
    │   ├── contactErrors.ts  # contact form error codes, shared by the page and the endpoint
    │   ├── analytics.ts      # event names and values shared by the tracker and /api/collect
    │   ├── turso.ts          # minimal Turso HTTP client (fetch, no driver)
    │   ├── dashboard.ts      # /admin/analytics ranges, filters and the shape of its data
    │   ├── dashboardRows.ts  # the four row statements, and the dashboard's numbers computed from them
    │   ├── dashboardCache.ts # keeps those rows for 5 minutes in Vercel's Runtime Cache
    │   ├── dashboardSample.ts # made-up tables for `pnpm dev` without a database
    │   ├── sampleDb.ts       # runs the real statements on them in an in-memory SQLite (dev only)
    │   ├── adminAuth.ts      # HTTP Basic Auth check for the admin pages
    │   ├── visitDetail.ts    # one page view's rows, merged into a timeline
    │   ├── userAgent.ts      # browser and OS families for analytics
    │   └── resend.ts         # minimal Resend API client (fetch, no SDK)
    ├── styles/
    │   ├── tokens.css        # custom properties, light-dark() palette
    │   └── global.css        # native nesting, tiles + 12-column bento grid, scroll-driven animations, view transition
    ├── layouts/
    │   ├── Layout.astro      # <head>, SEO/JSON-LD, theme script, Vercel Analytics + Speed Insights
    │   └── AdminLayout.astro # admin pages: document, head, shared styles, page width
    ├── components/           # ResumePage (body shared by / and /es/), Header, Hero (bento tiles),
    │                         # Section, Work, Skills, Contact, Footer, BackToTop, Tracker
    │   └── admin/            # BarList, DailyChart, ThemeToggle for the admin pages
    └── pages/
        ├── index.astro       # English  →  /
        ├── es/index.astro    # Spanish  →  /es/
        ├── admin/analytics.astro  # password-protected analytics dashboard (never cached)
        ├── admin/analytics/visit/[id].astro  # one page view in full
        └── api/
            ├── contact.ts    # Resend endpoint (Vercel Function)
            └── collect.ts    # analytics events, Web Vitals + errors → Turso (production only)
```

## Internationalisation

- Astro i18n routing: English is the default at `/`, Spanish at `/es/`. There is no automatic redirect based on browser language.
- Both pages render `components/ResumePage.astro`. Components read the locale from `Astro.currentLocale`.
- Resume content is per locale (`resume.<lang>.json`), and interface copy lives in `src/i18n/ui.ts`. The Spanish dictionary is type-checked against the English keys.
- To add a locale, add it to `i18n.locales` in `astro.config.mjs`, then add `languages`/`localeTags`/`ui` entries, a `resume.<lang>.json`, and `src/pages/<lang>/index.astro`.

## Site URL

`site` in `astro.config.mjs` (used for canonical, `og:url` and the `hreflang` language alternates) is built from `VERCEL_PROJECT_PRODUCTION_URL`. **Vercel sets that variable itself on every build**: it is your shortest production domain, so it follows a custom domain once you attach one.

- **Do not add it to `.env.local` or `.env.example`.** Astro evaluates `astro.config.mjs` before it loads `.env` files, so a value placed there is ignored. Only a variable set in the shell, or by Vercel, is visible to the config.
- **Locally it is unset.** The canonical URL then falls back to the address of the request, and the `hreflang` alternates are relative (`/`, `/es/`). That is harmless in development.
- **To check absolute URLs locally**, set it for one command:

  ```bash
  VERCEL_PROJECT_PRODUCTION_URL=personal-website.vercel.app pnpm build
  ```

- **`vercel deploy --prebuilt`** builds without Vercel's system variables, so the alternates are relative there too. Normal Git deploys are not affected.
