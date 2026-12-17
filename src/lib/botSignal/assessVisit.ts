import type { BotAssessment, BotLikelihood, BotRule, SignalVisit } from './types.ts';

export const WEAK_RULES_FOR_LIKELY = 2;

export function assessVisit(visit: SignalVisit, rules: readonly BotRule[]): BotAssessment {
  const matching = rules.filter((rule) => rule.test(visit));
  const strong = matching.filter((rule) => rule.strength === 'strong');
  const weak = matching.filter((rule) => rule.strength === 'weak');
  return {
    likelihood: likelihoodOf(strong.length, weak.length),
    reasons: [...strong, ...weak].map((rule) => rule.reason),
  };
}

function likelihoodOf(strong: number, weak: number): BotLikelihood {
  if (strong > 0 || weak >= WEAK_RULES_FOR_LIKELY) return 'likely';
  return weak > 0 ? 'possible' : 'unlikely';
}
