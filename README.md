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

## Real User Monitoring

A small script in [`src/components/Rum.astro`](src/components/Rum.astro) reports Core Web Vitals (LCP, INP, CLS, FCP, TTFB, with attribution) and JavaScript errors to [`src/pages/api/rum.ts`](src/pages/api/rum.ts). The endpoint writes them to the Vercel runtime logs. There is no third-party service and no database.

- **What is logged:** the metric values and their attribution (for example the LCP element selector), the page path (`/` or `/es/`), the language, a device class (mobile, tablet or desktop), and the connection type when the browser reports it. For errors: the message (max 200 characters), the script path, and the line and column.
- **Privacy:** no cookies, IDs, IP addresses or user agents are logged. Query strings and hashes are stripped from URLs. Errors from other origins (browser extensions, third-party scripts) are ignored, and at most 5 errors are sent per page view.
- **Production only:** preview and local builds render the script as off and the endpoint never logs them. To check the script locally, open any page with `?rum=debug`. It prints each metric and error to the console and sends nothing.
- **Viewing the data:** in the Vercel dashboard, open the project → Logs and search for `rum`. From the CLI:

  ```bash
  vercel logs --environment production --query 'rum LCP' --since 1h
  vercel logs --environment production --query 'rum' --level warning --since 24h
  ```

  Errors are logged at warning level. On the Hobby plan, Vercel keeps runtime logs only for a short time, so export them if you need history.

## Deploying to Vercel

1. Import the repository in Vercel (framework preset: Astro).
2. Add `RESEND_API_KEY` and `CONTACT_TO_EMAIL` under Project → Settings → Environment Variables. Add `CONTACT_FROM_EMAIL` only if you use a verified domain.
3. Enable **Web Analytics** and **Speed Insights** in the project dashboard. The components are already in `Layout.astro`.
4. Optional: add a Firewall rate-limit rule for `/api/contact`.

The page is server-rendered with ISR, so the CDN caches it and it refreshes on every deploy or every 24 hours. The function region is set in `vercel.json` (`iad1`). Change it to the region nearest you or your audience, for example `cdg1` or `fra1` for Europe.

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
├── .env.example              # RESEND_API_KEY, CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL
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
    │   └── resend.ts         # minimal Resend API client (fetch, no SDK)
    ├── styles/
    │   ├── tokens.css        # custom properties, light-dark() palette
    │   └── global.css        # native nesting, tiles + 12-column bento grid, scroll-driven animations, view transition
    ├── layouts/Layout.astro  # <head>, SEO/JSON-LD, theme script, Vercel Analytics + Speed Insights
    ├── components/           # ResumePage (body shared by / and /es/), Header, Hero (bento tiles),
    │                         # Section, Work, Skills, Contact, Footer, BackToTop, Rum
    └── pages/
        ├── index.astro       # English  →  /
        ├── es/index.astro    # Spanish  →  /es/
        └── api/
            ├── contact.ts    # Resend endpoint (Vercel Function)
            └── rum.ts        # Web Vitals + error reports, logged for Vercel (production only)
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
