import type { APIRoute } from 'astro';
import { VERCEL_ENV } from 'astro:env/server';

// Only production is crawlable. Preview deployments and local builds ask crawlers to stay out
// (Vercel also marks preview URLs noindex, this covers anything it doesn't).
export const GET: APIRoute = ({ site, url }) => {
  const origin = site ?? url;
  const body =
    VERCEL_ENV === 'production'
      ? [
          'User-agent: *',
          'Allow: /',
          'Disallow: /admin/',
          'Disallow: /api/',
          '',
          `Sitemap: ${new URL('/sitemap.xml', origin)}`,
        ]
      : ['User-agent: *', 'Disallow: /'];

  return new Response(`${body.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
