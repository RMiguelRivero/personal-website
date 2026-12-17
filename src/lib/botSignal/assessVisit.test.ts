import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessVisit } from './assessVisit.ts';
import type { BotRule, RuleStrength } from './types.ts';

const visit = { events: [], facts: null };
const rule = (strength: RuleStrength, matches: boolean, reason: string = strength): BotRule => ({
  id: reason,
  strength,
  reason,
  test: () => matches,
});

test('a visit matching nothing is unlikely and has no reasons', () => {
  assert.deepEqual(assessVisit(visit, [rule('strong', false), rule('weak', false)]), {
    likelihood: 'unlikely',
    reasons: [],
  });
});

test('one strong match makes the visit likely', () => {
  assert.deepEqual(assessVisit(visit, [rule('strong', true, 'a')]), {
    likelihood: 'likely',
    reasons: ['a'],
  });
});

test('one weak match makes the visit possible and is reported', () => {
  assert.deepEqual(assessVisit(visit, [rule('weak', true, 'a')]), {
    likelihood: 'possible',
    reasons: ['a'],
  });
});

test('two weak matches make the visit likely', () => {
  assert.deepEqual(assessVisit(visit, [rule('weak', true, 'a'), rule('weak', true, 'b')]), {
    likelihood: 'likely',
    reasons: ['a', 'b'],
  });
});

test('strong reasons come before weak ones', () => {
  const rules = [rule('weak', true, 'w'), rule('strong', true, 's')];
  assert.deepEqual(assessVisit(visit, rules).reasons, ['s', 'w']);
});
