import type { BotRule } from '../types.ts';
import { hasEvent } from '../utils.ts';

export const formSubmitWithoutStart: BotRule = {
  id: 'form-submit-without-start',
  strength: 'strong',
  reason:
    'It submitted the contact form without ever focusing a field. A person has to click or tab into the form first; a script can submit it directly.',
  test: (visit) => hasEvent(visit, 'contact_form_submit') && !hasEvent(visit, 'contact_form_start'),
};
