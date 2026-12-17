import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitOf } from '../testing.ts';
import { instantFirstInteraction as rule } from './instantFirstInteraction.ts';

test('flags an interaction right after the first view', () => {
  assert.equal(rule.test(visitOf(['section_view', 1000, 'top'], ['nav_click', 1200])), true);
});

test('flags an interaction before the first view', () => {
  assert.equal(rule.test(visitOf(['nav_click', 500], ['section_view', 1000, 'top'])), true);
});

test('does not flag an interaction a second after the first view', () => {
  assert.equal(rule.test(visitOf(['section_view', 1000, 'top'], ['nav_click', 2000])), false);
});

test('does not flag without a view or without an interaction', () => {
  assert.equal(rule.test(visitOf(['nav_click', 0])), false);
  assert.equal(rule.test(visitOf(['section_view', 0, 'top'])), false);
  assert.equal(rule.test(visitOf()), false);
});
