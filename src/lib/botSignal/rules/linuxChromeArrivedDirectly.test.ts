import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitWith } from '../testing.ts';
import { linuxChromeArrivedDirectly as rule } from './linuxChromeArrivedDirectly.ts';

const direct = { os: 'Linux', browser: 'Chrome', referrer: null, ref: null, utmSource: null };

test('flags Linux Chrome with no way of arriving', () => {
  assert.equal(rule.test(visitWith(direct)), true);
});

test('does not flag when there is a referrer, ref or campaign', () => {
  assert.equal(rule.test(visitWith({ ...direct, referrer: 'google.com' })), false);
  assert.equal(rule.test(visitWith({ ...direct, ref: 'acme' })), false);
  assert.equal(rule.test(visitWith({ ...direct, utmSource: 'newsletter' })), false);
});

test('does not flag other systems or browsers, or missing facts', () => {
  assert.equal(rule.test(visitWith({ ...direct, os: 'Windows' })), false);
  assert.equal(rule.test(visitWith({ ...direct, browser: 'Firefox' })), false);
  assert.equal(rule.test(visitWith(null)), false);
});
