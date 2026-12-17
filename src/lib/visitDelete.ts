import { runTransaction, type Statement } from './turso';

/** Rows removed per table. Counts only, never contents. */
export interface DeletedCounts {
  visits: number;
  events: number;
  vitals: number;
  errors: number;
}

/** One DELETE per table that holds rows for a page view (db/schema.sql). `salts` is not per visit. */
export const deleteStatements = (visit: string): Statement[] => [
  { sql: 'DELETE FROM events WHERE visit = ?', args: [visit] },
  { sql: 'DELETE FROM vitals WHERE visit = ?', args: [visit] },
  { sql: 'DELETE FROM errors WHERE visit = ?', args: [visit] },
  { sql: 'DELETE FROM visits WHERE visit = ?', args: [visit] },
];

/** Deletes everything for one page view in one transaction. Needs the WRITE token. Throws on failure. */
export async function deleteVisit(
  db: { url: string; authToken: string },
  visit: string,
): Promise<DeletedCounts> {
  const [events = 0, vitals = 0, errors = 0, visits = 0] = await runTransaction(
    db,
    deleteStatements(visit),
  );
  return { visits, events, vitals, errors };
}

/** Query value for the redirect: "visits-events-vitals-errors", e.g. "1-12-5-0". */
export const countsParam = (c: DeletedCounts) => `${c.visits}-${c.events}-${c.vitals}-${c.errors}`;

/** Notice text for a `?deleted=` value, or undefined when it is not one we wrote. */
export function deletedNotice(param: string | null): string | undefined {
  const m = param?.match(/^(\d{1,7})-(\d{1,7})-(\d{1,7})-(\d{1,7})$/);
  if (!m) return undefined;
  const [visits, events, vitals, errors] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  if (visits + events + vitals + errors === 0) {
    return 'Nothing to delete: that visit had no data left (already deleted?).';
  }
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return `Visit deleted: ${n(visits, 'visit record', 'visit records')}, ${n(events, 'event', 'events')}, ${n(vitals, 'Web Vital', 'Web Vitals')} and ${n(errors, 'error', 'errors')} removed.`;
}
