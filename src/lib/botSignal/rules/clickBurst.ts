import type { BotRule } from '../types.ts';
import { interactionsOf, mostWithin } from '../utils.ts';

const BURST_SIZE = 3;
const WINDOW_MS = 200;

export const clickBurst: BotRule = {
  id: 'click-burst',
  strength: 'strong',
  reason:
    'It made three or more interactions within a fifth of a second. A person cannot click that fast; a script clicking through the page can.',
  test: (visit) =>
    mostWithin(
      interactionsOf(visit).map((e) => e.ts),
      WINDOW_MS,
    ) >= BURST_SIZE,
};
