/**
 * Failure kinds of the contact endpoint. Each one has a message per language under
 * `contact.error.<code>` in src/i18n/ui.ts. The endpoint raises them and the page renders one
 * hidden notice per code, so a plain form post (no JavaScript) can be sent back to #error-<code>.
 */
export const errorCodes = [
  'not_configured',
  'rate_limited',
  'invalid_body',
  'invalid_name',
  'invalid_email',
  'invalid_message',
  'send_failed',
] as const;

export type ErrorCode = (typeof errorCodes)[number];
