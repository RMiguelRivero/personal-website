import type { APIRoute } from 'astro';
import { RESEND_API_KEY, CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL } from 'astro:env/server';
import { getRelativeLocaleUrl } from 'astro:i18n';
import { isLang, defaultLang, useTranslations } from '../../i18n/ui';
import { sendEmail } from '../../lib/resend';
import type { ErrorCode } from '../../lib/contactErrors';

export const prerender = false;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LIMITS = { name: 100, email: 200, message: 5000 } as const;

/**
 * Best-effort, per-instance rate limit. Fluid Compute reuses warm instances,
 * so this blocks bursts cheaply without an external store. For stricter limits
 * add a Vercel Firewall rate-limit rule on /api/contact (available on Hobby).
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** 303 back to the page: how a plain form post (no JavaScript) is answered. */
const redirect = (location: string) =>
  new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store' } });

export const POST: APIRoute = async ({ request, clientAddress, url }) => {
  // The form posts to /api/contact?lang=xx, so even early errors can use the visitor's language.
  const requested = url.searchParams.get('lang');
  const lang = isLang(requested) ? requested : defaultLang;
  const t = useTranslations(lang);
  // The form's script asks for JSON. A plain form post is sent back to the page instead.
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  const fail = (code: ErrorCode, status: number) =>
    wantsJson
      ? json({ message: t(`contact.error.${code}`) }, status)
      : redirect(`${getRelativeLocaleUrl(lang)}#error-${code}`);

  if (!RESEND_API_KEY || !CONTACT_TO_EMAIL) {
    console.error('[contact] Missing RESEND_API_KEY or CONTACT_TO_EMAIL');
    return fail('not_configured', 500);
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || clientAddress || 'unknown';
  if (rateLimited(ip)) {
    return fail('rate_limited', 429);
  }

  // Accept JSON (fetch) and regular form posts (no-JS fallback).
  let payload: Record<string, unknown> | null;
  try {
    const type = request.headers.get('content-type') ?? '';
    payload = type.includes('application/json')
      ? await request.json()
      : Object.fromEntries(await request.formData());
  } catch {
    return fail('invalid_body', 400);
  }
  // A JSON body such as `null` parses fine but has no fields to read.
  if (typeof payload !== 'object' || payload === null) return fail('invalid_body', 400);

  const name = String(payload.name ?? '').trim();
  const email = String(payload.email ?? '').trim();
  const message = String(payload.message ?? '').trim();
  const honeypot = String(payload.contact_extra ?? '').trim();

  // Silently accept bot submissions so they don't retry.
  if (honeypot) return json({ ok: true, message: t('contact.success') });

  if (!name || name.length > LIMITS.name) return fail('invalid_name', 422);
  if (!EMAIL_RE.test(email) || email.length > LIMITS.email) return fail('invalid_email', 422);
  if (message.length < 10 || message.length > LIMITS.message) {
    return fail('invalid_message', 422);
  }

  const safeName = name.replace(/[\r\n]+/g, ' ');

  const result = await sendEmail(RESEND_API_KEY, {
    from: CONTACT_FROM_EMAIL,
    to: [CONTACT_TO_EMAIL],
    replyTo: email,
    subject: `Personal email from ${safeName} [${lang.toUpperCase()}]`,
    text: `Name: ${name}\nEmail: ${email}\nLanguage: ${lang}\n\n${message}`,
    html: `
      <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;line-height:1.6;color:#0b0b0f">
        <p style="margin:0 0 8px"><strong>Name:</strong> ${escapeHtml(name)}</p>
        <p style="margin:0 0 16px"><strong>Email:</strong> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
        <p style="margin:0;white-space:pre-wrap">${escapeHtml(message)}</p>
      </div>`,
  });

  if (!result.ok) {
    console.error('[contact] Resend error:', result.status, result.error);
    return fail('send_failed', 502);
  }

  if (!wantsJson) return redirect(`${getRelativeLocaleUrl(lang)}#sent`);

  return json({ ok: true, message: t('contact.success') });
};

export const ALL: APIRoute = () => json({ message: 'Method not allowed' }, 405);
