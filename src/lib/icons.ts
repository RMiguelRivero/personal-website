/**
 * Server-side icon resolution: maps free-form names from resume.json
 * (skills keywords, project keywords, profile networks) to Simple Icons
 * via @iconify-json/simple-icons. Rendered as inline SVG at request time —
 * zero client JS, zero extra network requests.
 */
import { icons as simpleIcons } from '@iconify-json/simple-icons';
import { getIconData, iconToSVG, iconToHTML, replaceIDs } from '@iconify/utils';

/** Human names → Simple Icons slugs where a naive slug wouldn't match. */
const ALIASES: Record<string, string> = {
  javascript: 'javascript',
  js: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
  html: 'html5',
  html5: 'html5',
  css: 'css',
  css3: 'css',
  node: 'nodedotjs',
  nodejs: 'nodedotjs',
  'node.js': 'nodedotjs',
  vue: 'vuedotjs',
  vuejs: 'vuedotjs',
  'vue.js': 'vuedotjs',
  next: 'nextdotjs',
  nextjs: 'nextdotjs',
  'next.js': 'nextdotjs',
  nuxt: 'nuxt',
  nuxtjs: 'nuxt',
  'nuxt.js': 'nuxt',
  'react native': 'react',
  aws: 'amazonwebservices',
  'amazon web services': 'amazonwebservices',
  gcp: 'googlecloud',
  'google cloud': 'googlecloud',
  azure: 'microsoftazure',
  postgres: 'postgresql',
  postgresql: 'postgresql',
  mongo: 'mongodb',
  'c#': 'csharp',
  'c++': 'cplusplus',
  '.net': 'dotnet',
  golang: 'go',
  tailwind: 'tailwindcss',
  'tailwind css': 'tailwindcss',
  sass: 'sass',
  scss: 'sass',
  x: 'x',
  twitter: 'x',
  linkedin: 'linkedin',
  k8s: 'kubernetes',
  'github actions': 'githubactions',
  rxjs: 'reactivex',
  vuex: 'vuedotjs', // Simple Icons has no Vuex glyph; Vuex is part of the Vue ecosystem
  svelte: 'svelte',
  sveltekit: 'svelte',
  'svelte / sveltekit': 'svelte',
  'sass/scss': 'sass',
  jenkins: 'jenkins',
  'ci/cd (jenkins)': 'jenkins',
};

/** Keywords that share a name with an unrelated brand but mean a practice or concept. */
const NO_ICON = new Set([
  'solid', // SOLID principles, not SolidJS
  'code review', // Simple Icons' generic "codereview" glyph is unclear; use initials instead
]);

const slugify = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/\+/g, 'plus')
    .replace(/\./g, 'dot')
    .replace(/#/g, 'sharp')
    .replace(/[^a-z0-9]/g, '');

/**
 * Short label for a keyword without an icon: an acronym in parentheses if present
 * (e.g. "Server-side rendering (SSR)" → SSR), otherwise the initials of its words
 * ("Design systems" → DS, "WebSockets" → WS), otherwise the first two letters ("SOLID" → SO).
 */
export function fallbackLabel(name: string): string {
  const acronym = name.match(/\(([A-Z]{2,})\)/);
  if (acronym) return acronym[1];

  const words = name
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\s\-\/&]+/)
    .flatMap((w) => w.split(/(?<=[a-z])(?=[A-Z])/))
    .filter(Boolean);

  if (words.length >= 2)
    return words
      .map((w) => w[0])
      .join('')
      .slice(0, 4)
      .toUpperCase();
  return (words[0] ?? name).slice(0, 2).toUpperCase();
}

const cache = new Map<string, string | null>();

/** Returns inline SVG markup for a technology/network name, or null if unknown. */
export function iconSvg(name: string | undefined, size = '1em'): string | null {
  if (!name) return null;
  const key = `${name}|${size}`;
  if (cache.has(key)) return cache.get(key)!;

  const lower = name.toLowerCase().trim();
  if (NO_ICON.has(lower)) {
    cache.set(key, null);
    return null;
  }
  const candidates = [ALIASES[lower], slugify(name), lower.replace(/\s+/g, '')].filter(
    Boolean,
  ) as string[];

  let svg: string | null = null;
  for (const slug of candidates) {
    console.log(`Looking for icon for "${name}" → slug "${slug}"`);
    const data = getIconData(simpleIcons, slug);
    if (!data) continue;
    const { attributes, body } = iconToSVG(data, { height: size });
    svg = iconToHTML(replaceIDs(body), {
      ...attributes,
      'aria-hidden': 'true',
      focusable: 'false',
      class: 'icon',
    });
    break;
  }
  cache.set(key, svg);
  return svg;
}
