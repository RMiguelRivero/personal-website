import type { SignalVisit, VisitFacts } from './types.ts';

export const noFacts: VisitFacts = {
  country: null,
  city: null,
  browser: null,
  os: null,
  browserLang: 'en-US',
  referrer: 'linkedin.com',
  ref: null,
  utmSource: null,
  device: 'desktop',
};

export const visitOf = (
  ...events: [name: string, ts: number, section?: string][]
): SignalVisit => ({
  events: events.map(([name, ts, section = null]) => ({ name, ts, section })),
  facts: noFacts,
});

export const visitWith = (facts: Partial<VisitFacts> | null): SignalVisit => ({
  events: [],
  facts: facts === null ? null : { ...noFacts, ...facts },
});
