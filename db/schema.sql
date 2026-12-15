-- Analytics and RUM tables for Turso (SQLite). Written by src/pages/api/collect.ts.
-- Apply once, and again after changes (every statement is idempotent):
--   turso db shell <database-name> < db/schema.sql
--
-- Times are Unix epoch milliseconds (UTC). `visit` is a random ID made per page load in the
-- browser and never stored there, so it groups one page view's rows. The `visits` table below
-- links page views to a visitor hash that is valid for one calendar month.
-- No cookies, IP addresses or user agents are stored. Country and city come from Vercel's
-- geolocation of the IP address (approximate: VPNs and proxies show their exit point).

-- Engagement events: engaged_time, section_view, job_expand, contact_social_click,
-- contact_form_start, contact_form_submit, nav_click, language_switch, page_print, cv_download.
CREATE TABLE IF NOT EXISTS events (
  id     INTEGER PRIMARY KEY,
  ts     INTEGER NOT NULL,
  visit  TEXT    NOT NULL,
  path   TEXT    NOT NULL,
  lang   TEXT    NOT NULL,
  device TEXT    NOT NULL,
  name   TEXT    NOT NULL,
  props  TEXT    -- JSON object, or NULL when the event has no properties
);
CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
CREATE INDEX IF NOT EXISTS events_name_ts ON events (name, ts);
-- engaged_time is sent again each time the page is hidden, with the running total: one row per
-- page view, updated in place (see src/pages/api/collect.ts).
CREATE UNIQUE INDEX IF NOT EXISTS events_engaged_visit ON events (visit) WHERE name = 'engaged_time';
-- One page view's events, for /admin/analytics/visit/<id>: without it that lookup reads every row.
CREATE INDEX IF NOT EXISTS events_visit ON events (visit);

-- Core Web Vitals, one row per metric per page view. A later report of the same metric
-- (INP and CLS can grow after the page was first hidden) replaces the earlier one.
CREATE TABLE IF NOT EXISTS vitals (
  id          INTEGER PRIMARY KEY,
  ts          INTEGER NOT NULL,
  visit       TEXT    NOT NULL,
  path        TEXT    NOT NULL,
  lang        TEXT    NOT NULL,
  device      TEXT    NOT NULL,
  conn        TEXT,
  metric      TEXT    NOT NULL, -- LCP | INP | CLS | FCP | TTFB
  value       REAL    NOT NULL, -- milliseconds, or unitless for CLS
  rating      TEXT    NOT NULL, -- good | needs-improvement | poor
  nav         TEXT,
  attribution TEXT,             -- JSON object with the metric's attribution fields
  UNIQUE (visit, metric)
);
CREATE INDEX IF NOT EXISTS vitals_metric_ts ON vitals (metric, ts);

-- JavaScript errors from our own scripts (at most 5 per page view).
CREATE TABLE IF NOT EXISTS errors (
  id      INTEGER PRIMARY KEY,
  ts      INTEGER NOT NULL,
  visit   TEXT    NOT NULL,
  path    TEXT    NOT NULL,
  lang    TEXT    NOT NULL,
  device  TEXT    NOT NULL,
  conn    TEXT,
  kind    TEXT    NOT NULL, -- error | rejection
  message TEXT    NOT NULL,
  file    TEXT,
  line    INTEGER,
  col     INTEGER
);
CREATE INDEX IF NOT EXISTS errors_ts ON errors (ts);
-- One page view's errors, for /admin/analytics/visit/<id>.
CREATE INDEX IF NOT EXISTS errors_visit ON errors (visit);

-- Returning visitors without storing anything in the browser. For each page view, /api/collect
-- stores visitor = SHA-256(monthly salt + IP address + user agent), truncated. The IP address and
-- user agent are never stored. The salt changes at the start of each UTC month and the old one is
-- deleted, so visitors can be linked across days within a month but never across months.
CREATE TABLE IF NOT EXISTS visits (
  visit   TEXT    PRIMARY KEY, -- the page view's random ID, as in the other tables
  visitor TEXT,                -- NULL when the IP address was unavailable
  country TEXT,                -- ISO 3166-1 code from Vercel's IP geolocation, e.g. "ES"
  city    TEXT,                -- city name from the same lookup, e.g. "Madrid"
  browser TEXT,                -- Chrome | Safari | Firefox | Edge | Samsung | LinkedIn | Other
  os      TEXT,                -- Windows | macOS | iOS | Android | Linux | ChromeOS | Other
  browser_lang TEXT,           -- the browser's preferred language, e.g. "es-ES"
  referrer     TEXT,           -- referring site's hostname, e.g. "linkedin.com"; NULL if none
  ref          TEXT,           -- ?ref= from the address, for links you share (e.g. "acme")
  utm_source   TEXT,           -- ?utm_source=
  utm_medium   TEXT,           -- ?utm_medium=
  utm_campaign TEXT,           -- ?utm_campaign=
  ts      INTEGER NOT NULL     -- first report of the page view
);
CREATE INDEX IF NOT EXISTS visits_visitor ON visits (visitor);
CREATE INDEX IF NOT EXISTS visits_ts ON visits (ts);

-- The current month's salt only: older rows are deleted when a new month starts.
CREATE TABLE IF NOT EXISTS salts (
  period TEXT PRIMARY KEY, -- UTC month, "YYYY-MM"
  salt   TEXT NOT NULL
);
