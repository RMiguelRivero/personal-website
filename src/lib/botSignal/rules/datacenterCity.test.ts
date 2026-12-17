import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitWith } from '../testing.ts';
import { datacenterCity as rule } from './datacenterCity.ts';

test('flags a datacenter city in the US', () => {
  assert.equal(rule.test(visitWith({ country: 'US', city: 'Ashburn' })), true);
});

test('does not flag the same name in another country', () => {
  assert.equal(rule.test(visitWith({ country: 'GB', city: 'Boardman' })), false);
});

test('does not flag an ordinary city, an unknown city or missing facts', () => {
  assert.equal(rule.test(visitWith({ country: 'ES', city: 'Sevilla' })), false);
  assert.equal(rule.test(visitWith({ country: 'US', city: null })), false);
  assert.equal(rule.test(visitWith(null)), false);
});
