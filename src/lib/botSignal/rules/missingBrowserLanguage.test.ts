import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitWith } from '../testing.ts';
import { missingBrowserLanguage as rule } from './missingBrowserLanguage.ts';

test('flags a visit with no browser language', () => {
  assert.equal(rule.test(visitWith({ browserLang: null })), true);
});

test('does not flag a visit with a browser language', () => {
  assert.equal(rule.test(visitWith({ browserLang: 'es-ES' })), false);
});

test('does not flag when the visit row is missing, since we cannot tell', () => {
  assert.equal(rule.test(visitWith(null)), false);
});
