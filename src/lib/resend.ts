/**
 * Minimal Resend client: one function, one request.
 *
 * We call the REST API directly instead of installing the `resend` SDK, which would add five
 * packages (an email parser, webhook helpers, ...) for features this site never uses.
 * Docs: https://resend.com/docs/api-reference/emails/send-email
 */

export interface Email {
  /** "Name <address@domain>" or a bare address. `onboarding@resend.dev` only reaches your own account. */
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

export type SendResult = { ok: true; id: string } | { ok: false; status: number; error: string };

/** The API must answer inside the function's time limit (10 s, see `maxDuration`). */
const TIMEOUT_MS = 8000;

export async function sendEmail(apiKey: string, { replyTo, ...email }: Email): Promise<SendResult> {
  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        // Resend can answer 403 (error code 1010) to direct HTTP calls that send no User-Agent.
        'User-Agent': 'personal-website',
      },
      // The API field is snake_case. JSON.stringify leaves out `reply_to` when it is undefined.
      body: JSON.stringify({ ...email, reply_to: replyTo }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    // Network failure or timeout
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }

  // Success: { id }. Failure: { statusCode, name, message }. Anything else is not JSON.
  const body: { id?: string; name?: string; message?: string } | null = await response
    .json()
    .catch(() => null);

  if (response.ok && body?.id) {
    return {
      ok: true,
      id: body.id,
    };
  }

  return {
    ok: false,
    status: response.status,
    error: `${body?.name ?? 'unknown_error'}: ${body?.message ?? response.statusText}`,
  };
}
