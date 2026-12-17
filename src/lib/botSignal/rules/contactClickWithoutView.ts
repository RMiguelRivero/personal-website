import type { BotRule } from '../types.ts';
import { hasEvent, mayHaveReached } from '../utils.ts';

export const contactClickWithoutView: BotRule = {
  id: 'contact-click-without-view',
  strength: 'strong',
  reason:
    'It clicked a profile link in the Contact section but never reached that section on screen. Email link scanners and other automated browsers behave like this; a person has to scroll there first.',
  test: (visit) => hasEvent(visit, 'contact_social_click') && !mayHaveReached(visit, 'contact'),
};
