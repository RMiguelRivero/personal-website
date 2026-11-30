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
export interface Certificate {
  name?: string;
  date?: string;
  url?: string;
  issuer?: string;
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
export interface Project {
  name?: string;
  description?: string;
  highlights?: string[];
  keywords?: string[];
  startDate?: string;
  endDate?: string;
  url?: string;
  roles?: string[];
  entity?: string;
  type?: string;
}
export interface Resume {
  basics?: Basics;
  work?: Work[];
  volunteer?: unknown[];
  education?: Education[];
  awards?: unknown[];
  certificates?: Certificate[];
  publications?: unknown[];
  skills?: Skill[];
  languages?: Language[];
  interests?: unknown[];
  references?: unknown[];
  projects?: Project[];
  meta?: { canonical?: string; version?: string; lastModified?: string };
}

const resumes: Record<Lang, Resume> = { en: en as Resume, es: es as Resume };

export const getResume = (lang: Lang): Resume => resumes[lang] ?? resumes[defaultLang];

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
