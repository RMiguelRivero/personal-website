import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitOf } from '../testing.ts';
import { allSectionsInABlink as rule } from './allSectionsInABlink.ts';

const views = (...times: number[]) =>
  visitOf(...times.map((ts, i): [string, number, string] => ['section_view', ts, `s${i}`]));

test('flags four sections viewed within a second and a half', () => {
  assert.equal(rule.test(views(1000, 1000, 1010, 1020)), true);
});

test('does not flag four sections viewed over several seconds', () => {
  assert.equal(rule.test(views(1000, 3000, 5000, 7000)), false);
});

test('does not flag fewer than four sections', () => {
  assert.equal(rule.test(views(1000, 1000, 1000)), false);
});

test('counts a repeated section once', () => {
  const repeated = visitOf(
    ['section_view', 1000, 'top'],
    ['section_view', 1000, 'top'],
    ['section_view', 1000, 'top'],
    ['section_view', 1000, 'top'],
  );
  assert.equal(rule.test(repeated), false);
});
