import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitOf } from '../testing.ts';
import { clickBurst as rule } from './clickBurst.ts';

test('flags three interactions within 200 ms', () => {
  assert.equal(rule.test(visitOf(['nav_click', 0], ['nav_click', 50], ['job_expand', 120])), true);
});

test('does not flag three interactions spread over seconds', () => {
  assert.equal(
    rule.test(visitOf(['nav_click', 0], ['nav_click', 2000], ['job_expand', 4000])),
    false,
  );
});

test('does not flag two quick interactions', () => {
  assert.equal(rule.test(visitOf(['nav_click', 0], ['nav_click', 50])), false);
});

test('ignores section views and engaged time, which can arrive together', () => {
  const quiet = visitOf(
    ['section_view', 0, 'top'],
    ['section_view', 0, 'experience'],
    ['engaged_time', 0],
  );
  assert.equal(rule.test(quiet), false);
});
