/**
 * Builds the hero word cloud from the skills section.
 *
 * Every word comes from `skills[].keywords`. Its size is data-driven:
 *  - Each resume entry (a job, a project, the basics summary) counts **at most once**
 *    per skill, however many times it's mentioned there. "Angular" and "AngularJS"
 *    in the same job is one mention, not two.
 *  - Each mention is weighted by **recency**: current roles count 1, older entries
 *    halve every `HALF_LIFE_YEARS` since they ended.
 */
import type { Resume } from './resume';

export type CloudTier = 1 | 2 | 3 | 4;
export interface CloudWord {
  text: string;
  score: number;
  /** score / top score, 0–1: drives font size */
  size: number;
  /** score band, 1–4: drives font weight and muted colour */
  tier: CloudTier;
  group: number;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const squash = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Server-side rendering (SSR)" → ["Server-side rendering (SSR)", "Server-side rendering", "SSR"] */
function aliases(keyword: string): string[] {
  const out = new Set<string>([keyword]);
  const paren = keyword.match(/^(.*?)\s*\((.+)\)\s*$/);
  const base = paren ? paren[1] : keyword;
  if (paren) {
    out.add(base);
    paren[2].split(',').forEach((p) => out.add(p.trim()));
  }
  // "Svelte / SvelteKit", "Sass/SCSS" — but keep short pairs like "CI/CD" whole
  const parts = base.split(/\s*\/\s*/);
  if (parts.length > 1 && parts.every((p) => p.length >= 3)) parts.forEach((p) => out.add(p));
  return [...out].filter((a) => a.length >= 2);
}

/** Does the text mention any alias of the skill? */
function mentions(text: string, terms: string[]): boolean {
  const lower = norm(text);
  const flat = squash(text);
  return terms.some((term) => {
    const sq = squash(term);
    // Short terms need word boundaries ("Git" must not match "digital")
    if (sq.length <= 4)
      return new RegExp(`(^|[^a-z0-9])${escapeRe(norm(term))}(?![a-z0-9])`).test(lower);
    // Long terms: ignore spacing/hyphens and a trailing plural ("micro-frontends" ≈ "microfrontend")
    return flat.includes(sq.replace(/s$/, ''));
  });
}

/** Mentions lose half their weight every this many years after an entry ended. */
const HALF_LIFE_YEARS = 2;
const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

/** 1 for ongoing entries, decaying with years since `endDate` (ISO, YYYY[-MM[-DD]]). */
function recencyWeight(endDate: string | undefined, now: number): number {
  if (!endDate) return 1;
  const [y, m = '12', d = '28'] = endDate.split('-');
  const end = Date.UTC(Number(y), Number(m) - 1, Number(d));
  if (Number.isNaN(end)) return 1;
  const years = Math.max(0, (now - end) / YEAR_MS);
  return 0.5 ** (years / HALF_LIFE_YEARS);
}

interface Entry {
  text: string;
  weight: number;
}

export function buildSkillCloud(resume: Resume, limit = 40, now = Date.now()): CloudWord[] {
  // One text blob per entry, so a skill counts once per entry
  const entries: Entry[] = [
    { text: resume.basics?.summary ?? '', weight: 1 },
    ...(resume.work ?? []).map((w) => ({
      text: [w.summary, w.description, ...(w.highlights ?? []), ...(w.techStack ?? [])]
        .filter(Boolean)
        .join('\n'),
      weight: w.current ? 1 : recencyWeight(w.endDate, now),
    })),
    ...(resume.projects ?? []).map((p) => ({
      text: [p.description, ...(p.highlights ?? []), ...(p.keywords ?? [])]
        .filter(Boolean)
        .join('\n'),
      weight: recencyWeight(p.endDate, now),
    })),
  ].filter((e) => e.text);

  const seen = new Set<string>();
  const words = (resume.skills ?? []).flatMap((skill, group) =>
    (skill.keywords ?? []).flatMap((text) => {
      const key = squash(text);
      if (seen.has(key)) return [];
      seen.add(key);
      const terms = aliases(text);
      // Small base so skills listed but never mentioned elsewhere still appear
      const score =
        0.1 + entries.reduce((sum, e) => sum + (mentions(e.text, terms) ? e.weight : 0), 0);
      return [{ text, score, group, size: 0, tier: 1 as CloudTier }];
    }),
  );

  // Keep the strongest words. Size is proportional to score (relative to the top
  // score), so equal scores always render at equal sizes. Tiers are score bands
  // (not rank buckets) and only drive font weight / muted colour.
  const ranked = words
    .sort((a, b) => b.score - a.score || a.text.localeCompare(b.text))
    .slice(0, limit);
  const max = ranked[0]?.score || 1;
  ranked.forEach((w) => {
    w.size = w.score / max;
    w.tier = (w.size >= 0.75 ? 4 : w.size >= 0.45 ? 3 : w.size >= 0.2 ? 2 : 1) as CloudTier;
  });

  // Center-out layout: biggest words in the middle, alternating outwards,
  // so a centred flex-wrap reads as a cloud rather than a sorted list.
  const arranged: CloudWord[] = [];
  ranked.forEach((w, i) => (i % 2 ? arranged.push(w) : arranged.unshift(w)));
  return arranged;
}
