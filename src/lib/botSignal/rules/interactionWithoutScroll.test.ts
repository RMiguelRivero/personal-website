import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitOf } from '../testing.ts';
import { interactionWithoutScroll as rule } from './interactionWithoutScroll.ts';

test('flags a nav click when only the top was seen', () => {
  assert.equal(rule.test(visitOf(['section_view', 0, 'top'], ['nav_click', 900])), true);
});

test('flags a job expand with no views at all', () => {
  assert.equal(rule.test(visitOf(['job_expand', 0])), true);
});

test('does not flag when another section was seen', () => {
  assert.equal(
    rule.test(
      visitOf(
        ['section_view', 0, 'top'],
        ['section_view', 2000, 'experience'],
        ['job_expand', 3000],
      ),
    ),
    false,
  );
});

test('does not flag a section view with no section, since we cannot tell', () => {
  assert.equal(rule.test(visitOf(['section_view', 0], ['nav_click', 900])), false);
});

test('does not flag interactions that need no scrolling', () => {
  assert.equal(rule.test(visitOf(['cv_download', 0], ['language_switch', 100])), false);
});
