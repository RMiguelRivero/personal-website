/**
 * HTTP Basic Auth for the admin pages. Only the password is checked: any username works. The
 * browser shows its own login prompt and resends the header on every request of the session.
 */

export const AUTH_CHALLENGE = 'Basic realm="Analytics", charset="UTF-8"';

const sha256 = async (text: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/** The password from an `Authorization: Basic …` header, or null. Credentials are UTF-8. */
const passwordOf = (header: string | null): string | null => {
  const match = header?.match(/^Basic\s+([A-Za-z0-9+/=]+)\s*$/i);
  if (!match?.[1]) return null;
  let decoded: string;
  try {
    const binary = atob(match[1]);
    decoded = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
  const colon = decoded.indexOf(':');
  return colon === -1 ? null : decoded.slice(colon + 1);
};

/**
 * True when the header carries `password`. Both sides are hashed first, so the comparison
 * always runs over 32 bytes and takes the same time whatever the input.
 */
export async function isAuthorized(header: string | null, password: string): Promise<boolean> {
  const given = passwordOf(header);
  if (given === null || !password) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(password)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

/** Headers for every admin response: never cached, never indexed. */
export const privateHeaders = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

/**
 * The 401 response for a request that may not see the admin pages, or undefined when it may.
 * Locked when no password is set, except on the local dev server (`dev`).
 */
export async function denyUnlessAdmin(
  request: Request,
  password: string | undefined,
  dev: boolean,
): Promise<Response | undefined> {
  const allowed = password
    ? await isAuthorized(request.headers.get('authorization'), password)
    : dev;
  if (allowed) return undefined;
  return new Response('Authentication required.\n', {
    status: 401,
    headers: {
      ...privateHeaders,
      'WWW-Authenticate': AUTH_CHALLENGE,
      'Content-Type': 'text/plain',
    },
  });
}
