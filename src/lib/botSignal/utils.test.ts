import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noFacts } from './testing.ts';
import type { SignalVisit } from './types.ts';
import {
  arrivedDirectly,
  firstViewTimes,
  hasEvent,
  interactionsOf,
  mayHaveReached,
  mayHaveViewedBeyond,
  mostWithin,
  spanOf,
} from './utils.ts';

const visit = (...events: [name: string, section?: string | null][]): SignalVisit => ({
  events: events.map(([name, section = null], i) => ({ name, ts: i, section })),
  facts: null,
});

test('hasEvent finds an event by name', () => {
  assert.equal(hasEvent(visit(['a'], ['b']), 'b'), true);
  assert.equal(hasEvent(visit(['a']), 'b'), false);
  assert.equal(hasEvent(visit(), 'a'), false);
});

test('mayHaveReached is true for a view of that section', () => {
  assert.equal(mayHaveReached(visit(['section_view', 'contact']), 'contact'), true);
});

test('mayHaveReached is false when only other sections were seen', () => {
  assert.equal(
    mayHaveReached(visit(['section_view', 'top'], ['section_view', 'jobs']), 'contact'),
    false,
  );
  assert.equal(mayHaveReached(visit(), 'contact'), false);
});

test('mayHaveReached cannot tell for a view with no section, so it says true', () => {
  assert.equal(mayHaveReached(visit(['section_view', null]), 'contact'), true);
  assert.equal(mayHaveReached(visit(['section_view', '']), 'contact'), true);
});

test('mayHaveReached ignores the section of other events', () => {
  assert.equal(mayHaveReached(visit(['contact_social_click', 'contact']), 'contact'), false);
});

test('mayHaveViewedBeyond is true for another section or an unknown one', () => {
  assert.equal(mayHaveViewedBeyond(visit(['section_view', 'skills']), 'top'), true);
  assert.equal(mayHaveViewedBeyond(visit(['section_view', null]), 'top'), true);
});

test('mayHaveViewedBeyond is false when only that section was seen', () => {
  assert.equal(mayHaveViewedBeyond(visit(['section_view', 'top']), 'top'), false);
  assert.equal(mayHaveViewedBeyond(visit(['nav_click']), 'top'), false);
});

test('interactionsOf leaves out section views and engaged time', () => {
  const names = interactionsOf(visit(['section_view', 'top'], ['engaged_time'], ['nav_click'])).map(
    (e) => e.name,
  );
  assert.deepEqual(names, ['nav_click']);
});

test('firstViewTimes keeps the earliest time of each known section', () => {
  const times = firstViewTimes({
    events: [
      { name: 'section_view', ts: 500, section: 'top' },
      { name: 'section_view', ts: 100, section: 'top' },
      { name: 'section_view', ts: 300, section: 'skills' },
      { name: 'section_view', ts: 50, section: null },
      { name: 'nav_click', ts: 10, section: null },
    ],
    facts: null,
  });
  assert.deepEqual(
    [...times],
    [
      ['top', 100],
      ['skills', 300],
    ],
  );
});

test('spanOf is the distance between the first and last time', () => {
  assert.equal(spanOf([30, 10, 20]), 20);
  assert.equal(spanOf([]), 0);
});

test('mostWithin counts the most times inside one window, in any order', () => {
  assert.equal(mostWithin([500, 0, 100, 150, 2000], 200), 3);
  assert.equal(mostWithin([0, 1000, 2000], 200), 1);
  assert.equal(mostWithin([], 200), 0);
});

test('arrivedDirectly needs no referrer, ref or campaign source', () => {
  const direct = { ...noFacts, referrer: null };
  assert.equal(arrivedDirectly(direct), true);
  assert.equal(arrivedDirectly({ ...direct, referrer: 'google.com' }), false);
  assert.equal(arrivedDirectly({ ...direct, ref: 'acme' }), false);
  assert.equal(arrivedDirectly({ ...direct, utmSource: 'x' }), false);
});
