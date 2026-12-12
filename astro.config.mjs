// @ts-check
import { defineConfig, envField } from 'astro/config';
import vercel from '@astrojs/vercel';

// Node's `process` has no types in this project (no @types/node), so read it through an alias.
/** @type {Record<string, string | undefined>} */
const env = /** @type {any} */ (globalThis).process?.env ?? {};

export default defineConfig({
  // Vercel sets this on every build: the project's production domain, without "https://"
  // (your shortest custom domain, else the vercel.app one). Not set locally, so `site` is
  // undefined there and the canonical URL falls back to the request URL.
  site: env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined,
  output: 'server',
  i18n: {
    locales: ['en', 'es'],
    defaultLocale: 'en',
    // English lives at "/", Spanish at "/es/"
    routing: { prefixDefaultLocale: false },
  },
  adapter: vercel({
    // Analytics + Speed Insights are mounted as components in Layout.astro
    // (works on Hobby; enable both in the Vercel dashboard → Analytics / Speed Insights).
    webAnalytics: { enabled: false },
    // Hobby plan: keep functions short. The contact endpoint finishes in < 2s.
    maxDuration: 10,
    // Emit hashed static assets with immutable cache headers.
    staticHeaders: true,
    // Cache the SSR resume page at the CDN; revalidate on each deploy. Never cache the API or the
    // password-protected admin pages: a cached copy would be served to anyone without a password.
    isr: { expiration: 60 * 60 * 24, exclude: [/^\/api\/.+/, /^\/admin(\/.*)?$/] },
  }),
  env: {
    schema: {
      VERCEL_ENV: envField.string({ context: 'server', access: 'secret', optional: true }),
      TURSO_DATABASE_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      TURSO_AUTH_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Read-only Turso token for the /admin/analytics dashboard.
      TURSO_READ_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Password for /admin/analytics (HTTP Basic Auth). Unset: the dashboard stays locked.
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
      RESEND_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      CONTACT_TO_EMAIL: envField.string({ context: 'server', access: 'secret', optional: true }),
      CONTACT_FROM_EMAIL: envField.string({
        context: 'server',
        access: 'secret',
        default: 'Personal Website <onboarding@resend.dev>',
      }),
    },
    validateSecrets: false,
  },
  build: { inlineStylesheets: 'auto' },
  vite: {
    build: {
      // lightningcss merges animation-timeline into the `animation` shorthand, which browsers
      // reject, so the progress bar and scroll reveals were dropped in production.
      cssMinify: false,
    },
  },
  prefetch: false,
  security: { checkOrigin: true },
});
