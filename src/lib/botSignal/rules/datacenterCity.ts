import type { BotRule } from '../types.ts';

const DATACENTER_CITIES = ['Ashburn', 'Council Bluffs', 'The Dalles', 'Boardman', 'Quincy'];

export const datacenterCity: BotRule = {
  id: 'datacenter-city',
  strength: 'weak',
  reason:
    'It came from a city that mostly hosts cloud datacenters, where scanners and automated browsers run.',
  test: ({ facts }) =>
    facts !== null &&
    facts.country === 'US' &&
    facts.city !== null &&
    DATACENTER_CITIES.includes(facts.city),
};
