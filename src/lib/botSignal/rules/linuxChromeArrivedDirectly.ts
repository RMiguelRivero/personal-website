import type { BotRule } from '../types.ts';
import { arrivedDirectly } from '../utils.ts';

export const linuxChromeArrivedDirectly: BotRule = {
  id: 'linux-chrome-arrived-directly',
  strength: 'weak',
  reason:
    'Chrome on Linux with no referrer, ref or campaign. That is how server-side automation usually opens a link.',
  test: ({ facts }) =>
    facts !== null && facts.os === 'Linux' && facts.browser === 'Chrome' && arrivedDirectly(facts),
};
