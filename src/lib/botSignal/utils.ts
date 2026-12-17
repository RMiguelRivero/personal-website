import type { SignalEvent, SignalVisit, VisitFacts } from './types.ts';

const NON_INTERACTION_EVENTS = ['engaged_time', 'section_view'];

export function hasEvent(visit: SignalVisit, name: string): boolean {
  return visit.events.some((e) => e.name === name);
}

// A section_view with no section stored (null or '') might have been that section, so it counts.
export function mayHaveReached(visit: SignalVisit, section: string): boolean {
  return visit.events.some(
    (e) =>
      e.name === 'section_view' &&
      (e.section === null || e.section === '' || e.section === section),
  );
}

export function mayHaveViewedBeyond(visit: SignalVisit, section: string): boolean {
  return visit.events.some((e) => e.name === 'section_view' && e.section !== section);
}

export function interactionsOf(visit: SignalVisit): SignalEvent[] {
  return visit.events.filter((e) => !NON_INTERACTION_EVENTS.includes(e.name));
}

export function firstViewTimes(visit: SignalVisit): Map<string, number> {
  const times = new Map<string, number>();
  for (const e of visit.events) {
    if (e.name !== 'section_view' || !e.section) continue;
    times.set(e.section, Math.min(times.get(e.section) ?? e.ts, e.ts));
  }
  return times;
}

export function spanOf(times: readonly number[]): number {
  return times.length === 0 ? 0 : Math.max(...times) - Math.min(...times);
}

export function mostWithin(times: readonly number[], windowMs: number): number {
  const sorted = [...times].sort((a, b) => a - b);
  let most = 0;
  let start = 0;
  for (let end = 0; end < sorted.length; end++) {
    while (sorted[end] - sorted[start] > windowMs) start++;
    most = Math.max(most, end - start + 1);
  }
  return most;
}

export function arrivedDirectly(facts: VisitFacts): boolean {
  return facts.referrer === null && facts.ref === null && facts.utmSource === null;
}
