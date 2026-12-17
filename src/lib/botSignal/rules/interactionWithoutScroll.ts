import type { BotRule } from '../types.ts';
import { mayHaveViewedBeyond } from '../utils.ts';

const NEEDS_SCROLLING = ['nav_click', 'job_expand', 'contact_form_start'];

export const interactionWithoutScroll: BotRule = {
  id: 'interaction-without-scroll',
  strength: 'strong',
  reason:
    'It used the navigation, expanded a job or started the contact form without ever seeing a section below the top. A person scrolls there first.',
  test: (visit) =>
    visit.events.some((e) => NEEDS_SCROLLING.includes(e.name)) &&
    !mayHaveViewedBeyond(visit, 'top'),
};
