/**
 * Names shared by the browser tracker (src/components/Tracker.astro) and the endpoint that
 * stores its reports (src/pages/api/collect.ts). Plain constants only, so the client bundle
 * stays small: the zod schemas live in the endpoint.
 */
import { errorCodes } from './contactErrors';

/**
 * The `localStorage` key of the owner's opt-out: while it is "1" in a browser, the tracker sends
 * nothing from it. Set and cleared with `?analytics=off` and `?analytics=on` on any page of the site.
 */
export const OPT_OUT_KEY = 'analytics-off';

/** The page's top-level sections, by element id, in page order. */
export const sectionIds = ['top', 'experience', 'skills', 'contact'] as const;
export type SectionId = (typeof sectionIds)[number];

/** Where an in-page navigation link sits. */
export const navSources = ['header', 'menu', 'brand', 'back_to_top'] as const;
export type NavSource = (typeof navSources)[number];

/** Where a CV (PDF) download link sits. */
export const cvSources = ['header', 'menu', 'contact'] as const;
export type CvSource = (typeof cvSources)[number];

/** Profiles linked from the contact section. */
export const socialNetworks = ['linkedin', 'github'] as const;

/** Engaged-time buckets, shortest first. */
export const engagedBuckets = ['0-10s', '10-30s', '30-60s', '1-2m', '2-5m', '5m+'] as const;
export type EngagedBucket = (typeof engagedBuckets)[number];
/** Upper bound in seconds of each bucket but the last, which has none. */
const bucketLimits = [10, 30, 60, 120, 300];

export const bucketOf = (seconds: number): EngagedBucket => {
  const index = bucketLimits.findIndex((limit) => seconds < limit);
  return engagedBuckets[index === -1 ? engagedBuckets.length - 1 : index]!;
};

/**
 * Outcome of a contact-form submit: success, one of the endpoint's error codes, `network` when
 * the request failed or the answer was not JSON, and `unknown` for an answer without a known code.
 */
export const formResults = ['success', ...errorCodes, 'network', 'unknown'] as const;
export type FormResult = (typeof formResults)[number];

/** Name of the DOM event the contact form dispatches when its request settles. */
export const FORM_RESULT_EVENT = 'contact:result';

/* ---------- Where the visitor came from ---------- */

/**
 * Campaign parameters read from the page address. `ref` is for links you share yourself, e.g.
 * `/?ref=acme` in one application. Everything else in the query string is ignored.
 */
export const campaignKeys = ['ref', 'utm_source', 'utm_medium', 'utm_campaign'] as const;
export type CampaignKey = (typeof campaignKeys)[number];

/**
 * Rules shared by the tracker and the endpoint. The tracker drops any value that fails them
 * instead of sending it, because the endpoint rejects a whole batch over one bad field.
 */
export const CAMPAIGN_VALUE = /^[\w.~+\- ]{1,100}$/;
/** Hostname of the referring site, lower case, e.g. "linkedin.com" or "com.linkedin.android". */
export const REFERRER_HOST = /^[a-z0-9.-]{1,253}$/;
/** BCP 47 language tag as browsers report it, e.g. "es-ES" or "en". */
export const BROWSER_LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/;
