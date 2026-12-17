import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitWith } from '../testing.ts';
import { desktopOsOnMobileViewport as rule } from './desktopOsOnMobileViewport.ts';

test('flags a desktop system with a mobile viewport', () => {
  assert.equal(rule.test(visitWith({ os: 'Linux', device: 'mobile' })), true);
  assert.equal(rule.test(visitWith({ os: 'Windows', device: 'mobile' })), true);
});

test('does not flag a desktop system with a larger viewport', () => {
  assert.equal(rule.test(visitWith({ os: 'macOS', device: 'tablet' })), false);
  assert.equal(rule.test(visitWith({ os: 'Linux', device: 'desktop' })), false);
});

test('does not flag a phone, an unknown system or missing facts', () => {
  assert.equal(rule.test(visitWith({ os: 'iOS', device: 'mobile' })), false);
  assert.equal(rule.test(visitWith({ os: null, device: 'mobile' })), false);
  assert.equal(rule.test(visitWith(null)), false);
});
