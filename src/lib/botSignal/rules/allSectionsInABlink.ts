import type { BotRule } from '../types.ts';
import { firstViewTimes, spanOf } from '../utils.ts';

const MIN_SECTIONS = 4;
const MAX_SPAN_MS = 1500;

export const allSectionsInABlink: BotRule = {
  id: 'all-sections-in-a-blink',
  strength: 'strong',
  reason:
    'Every section registered as viewed within about a second and a half. That is what a full-page screenshot or a scripted scroll looks like; a person needs time to scroll.',
  test: (visit) => {
    const times = [...firstViewTimes(visit).values()];
    return times.length >= MIN_SECTIONS && spanOf(times) <= MAX_SPAN_MS;
  },
};
