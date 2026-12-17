import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitOf } from '../testing.ts';
import { formSubmitWithoutStart as rule } from './formSubmitWithoutStart.ts';

test('flags a submit with no start', () => {
  assert.equal(rule.test(visitOf(['contact_form_submit', 0])), true);
});

test('does not flag a submit after a start', () => {
  assert.equal(rule.test(visitOf(['contact_form_start', 0], ['contact_form_submit', 5000])), false);
});

test('does not flag a visit without a submit', () => {
  assert.equal(rule.test(visitOf(['contact_form_start', 0])), false);
});
