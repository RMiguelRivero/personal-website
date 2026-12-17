export interface SignalEvent {
  name: string;
  ts: number;
  section: string | null;
}

export interface VisitFacts {
  country: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  browserLang: string | null;
  referrer: string | null;
  ref: string | null;
  utmSource: string | null;
  device: string | null;
}

export interface SignalVisit {
  events: readonly SignalEvent[];
  facts: VisitFacts | null;
}

export type RuleStrength = 'strong' | 'weak';

export interface BotRule {
  id: string;
  strength: RuleStrength;
  reason: string;
  test(visit: SignalVisit): boolean;
}

export type BotLikelihood = 'likely' | 'possible' | 'unlikely';

export interface BotAssessment {
  likelihood: BotLikelihood;
  reasons: string[];
}
