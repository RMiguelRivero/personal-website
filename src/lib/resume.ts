/**
 * Types for the JSON Resume schema v1.0.0
 * https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json
 */
import en from '../data/resume.en.json';
import es from '../data/resume.es.json';
import { type Lang, defaultLang, localeTags, ui } from '../i18n/ui';

export interface Location {
  address?: string;
  postalCode?: string;
  city?: string;
  countryCode?: string;
  region?: string;
}
export interface Profile {
  network?: string;
  username?: string;
  url?: string;
}
/** A figure with a label, e.g. { value: "-50%", label: "Initial page load time" } */
export interface Stat {
  value?: string;
  label?: string;
}

export interface Basics {
  name?: string;
  label?: string;
  image?: string;
  email?: string;
  phone?: string;
  url?: string;
  summary?: string;
  location?: Location;
  profiles?: Profile[];
}
export interface Work {
  name?: string;
  location?: string;
  description?: string;
  position?: string;
  url?: string;
  startDate?: string;
  endDate?: string;
  summary?: string;
  highlights?: string[];
  // Extensions beyond JSON Resume v1.0.0
  id?: string;
  industry?: string;
  products?: string[];
  workMode?: 'remote' | 'onsite' | 'hybrid' | (string & {});
  current?: boolean;
  metrics?: Stat[];
  techStack?: string[];
}
export interface Education {
  institution?: string;
  url?: string;
  area?: string;
  studyType?: string;
  startDate?: string;
  endDate?: string;
  score?: string;
  courses?: string[];
}
export interface Skill {
  name?: string;
  level?: string;
  keywords?: string[];
}
export interface Language {
  language?: string;
  fluency?: string;
}
/** Site-only copy for the home tiles (`x-site` in the resume JSON). */
export interface SiteCopy {
  headline?: string;
  tagline?: string;
  now?: string;
  focus?: { title: string; detail: string }[];
  ai?: string;
  location?: string;
  stack?: string[];
  /** The resume as a PDF: a path under public/, e.g. "/cv-en.pdf". Unset: no download links. */
  cv?: string;
}
export interface Resume {
  basics?: Basics;
  'x-site'?: SiteCopy;
  work?: Work[];
  volunteer?: unknown[];
  education?: Education[];
  awards?: unknown[];
  publications?: unknown[];
  skills?: Skill[];
  languages?: Language[];
  interests?: unknown[];
  references?: unknown[];
  meta?: { canonical?: string; version?: string; lastModified?: string };
}

const resumes: Record<Lang, Resume> = { en: en as Resume, es: es as Resume };

export const getResume = (lang: Lang): Resume => resumes[lang] ?? resumes[defaultLang];

export const getSiteCopy = (resume: Resume): SiteCopy | undefined => resume['x-site'];

export interface CvLink {
  href: string;
  filename: string;
}

export const getCvLink = (resume: Resume, lang: Lang): CvLink | undefined => {
  const href = resume['x-site']?.cv;
  if (!href) return undefined;
  const name = (resume.basics?.name ?? '').trim().replace(/\s+/g, '-');
  return { href, filename: `${name ? `${name}-` : ''}CV-${lang.toUpperCase()}.pdf` };
};

const formatters = new Map<Lang, Intl.DateTimeFormat>();
const formatterFor = (lang: Lang) => {
  let f = formatters.get(lang);
  if (!f) {
    f = new Intl.DateTimeFormat(localeTags[lang].bcp47, {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    formatters.set(lang, f);
  }
  return f;
};

/** ISO 8601 (YYYY, YYYY-MM, YYYY-MM-DD) → "Mar 2022" / "mar 2022" */
export function formatDate(iso: string | undefined, lang: Lang = defaultLang): string {
  if (!iso) return '';
  const [y, m = '01', d = '01'] = iso.split('-');
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return Number.isNaN(date.getTime()) ? iso : formatterFor(lang).format(date);
}

export function dateRange(
  start: string | undefined,
  end: string | undefined,
  lang: Lang = defaultLang,
): string {
  if (!start && !end) return '';
  return `${formatDate(start, lang)} — ${end ? formatDate(end, lang) : ui[lang]['date.present']}`;
}

export const hasItems = <T>(list?: T[]): list is T[] => Array.isArray(list) && list.length > 0;

/** "GiG - Gaming Innovation Group" → "GiG", "Sign-up Technologies Ltd" → "Sign-up Technologies" */
export const shortCompanyName = (name = '') => name.split(' - ')[0].replace(/ Ltd$/, '').trim();

/**
 * Distinct companies, oldest first, as counted in the Experience caption. Casumo has two roles; it
 * appears once, at its first start date.
 */
export const distinctCompanies = (work: Work[]): string[] => {
  const chronological = work
    .filter((w) => w.name && w.startDate)
    .sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''));
  const names: string[] = [];
  for (const w of chronological) {
    const name = shortCompanyName(w.name);
    if (!names.includes(name)) names.push(name);
  }
  return names;
};

/**
 * Distinct industries, oldest first, as shown in the "Industries" tile. An industry appears once,
 * at its first start date (iGaming covers Casumo and GiG). Roles without an industry are skipped.
 */
export const distinctIndustries = (work: Work[]): string[] => {
  const chronological = work
    .filter((w) => w.industry && w.startDate)
    .sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''));
  const industries: string[] = [];
  for (const w of chronological) {
    const industry = (w.industry ?? '').trim();
    if (industry && !industries.includes(industry)) industries.push(industry);
  }
  return industries;
};
