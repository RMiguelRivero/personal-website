/**
 * Deletes one page view: POST /admin/analytics/visit/<id>/delete, sent by the button on that page.
 *
 * - Access: the admin guard runs first, as on every admin page (there is no middleware). Astro
 *   refuses cross-site POSTs (`security.checkOrigin` in astro.config.mjs).
 * - Data: TURSO_AUTH_TOKEN, the collector's write token, deletes the visit's rows in one
 *   transaction (src/lib/visitDelete.ts). The dashboard's cached rows are dropped after it.
 * - Result: a redirect to the dashboard with a notice of what was removed, or back to the visit
 *   page with `?delete=failed`. Errors are logged without the SQL arguments.
 */
import type { APIRoute } from 'astro';
import { ADMIN_PASSWORD, TURSO_AUTH_TOKEN, TURSO_DATABASE_URL } from 'astro:env/server';
import { denyUnlessAdmin, privateHeaders } from '../../../../../lib/adminAuth';
import { invalidateDashboardRows } from '../../../../../lib/dashboardCache';
import { VISIT_ID } from '../../../../../lib/visitDetail';
import { countsParam, deleteVisit } from '../../../../../lib/visitDelete';

export const prerender = false;

export const POST: APIRoute = async ({ request, params }) => {
  const denied = await denyUnlessAdmin(request, ADMIN_PASSWORD, import.meta.env.DEV);
  if (denied) return denied;

  const id = params.id ?? '';
  if (!VISIT_ID.test(id)) {
    return new Response('Not a visit ID.\n', {
      status: 400,
      headers: { ...privateHeaders, 'Content-Type': 'text/plain' },
    });
  }

  const see = (location: string) =>
    new Response(null, { status: 303, headers: { ...privateHeaders, Location: location } });
  const failed = `/admin/analytics/visit/${id}?delete=failed`;

  if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) {
    console.error('admin/analytics/visit delete', 'database not configured for writes');
    return see(failed);
  }

  try {
    const counts = await deleteVisit({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN }, id);
    await invalidateDashboardRows();
    return see(`/admin/analytics?deleted=${countsParam(counts)}`);
  } catch (error) {
    console.error('admin/analytics/visit delete', error instanceof Error ? error.message : error);
    return see(failed);
  }
};
