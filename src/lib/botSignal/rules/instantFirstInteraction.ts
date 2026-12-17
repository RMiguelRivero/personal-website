import type { BotRule } from '../types.ts';
import { firstViewTimes, interactionsOf } from '../utils.ts';

const MAX_MS_AFTER_FIRST_VIEW = 300;

export const instantFirstInteraction: BotRule = {
  id: 'instant-first-interaction',
  strength: 'weak',
  reason:
    'Its first interaction came within a fraction of a second of the page registering as viewed, faster than most people act.',
  test: (visit) => {
    const viewTimes = [...firstViewTimes(visit).values()];
    const interactions = interactionsOf(visit);
    if (viewTimes.length === 0 || interactions.length === 0) return false;
    const firstInteraction = Math.min(...interactions.map((e) => e.ts));
    return firstInteraction - Math.min(...viewTimes) <= MAX_MS_AFTER_FIRST_VIEW;
  },
};
