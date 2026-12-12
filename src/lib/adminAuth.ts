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
