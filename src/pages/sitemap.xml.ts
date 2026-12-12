import type { APIRoute } from 'astro';
import { getRelativeLocaleUrl } from 'astro:i18n';
import { defaultLang, languages, localeTags, type Lang } from '../i18n/ui';

// One entry per language version of the resume, each listing all versions as hreflang
// alternates (plus x-default), matching the <link rel="alternate"> tags in Layout.astro.
export const GET: APIRoute = ({ site, url }) => {
  const origin = site ?? url;
  const locales = Object.keys(languages) as Lang[];
  const abs = (lang: Lang) => new URL(getRelativeLocaleUrl(lang), origin).href;

  const alternates = [
    ...locales.map(
      (lang) =>
        `    <xhtml:link rel="alternate" hreflang="${localeTags[lang].bcp47}" href="${abs(lang)}"/>`,
    ),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(defaultLang)}"/>`,
  ].join('\n');

  const entries = locales
    .map((lang) => `  <url>\n    <loc>${abs(lang)}</loc>\n${alternates}\n  </url>`)
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
</urlset>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
