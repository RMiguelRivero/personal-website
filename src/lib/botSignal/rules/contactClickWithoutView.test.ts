import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contactClickWithoutView as rule } from './contactClickWithoutView.ts';

const click = { name: 'contact_social_click', ts: 0, section: null };
const seen = (section: string | null) => ({ name: 'section_view', ts: 0, section });

test('flags a click when the contact section was never seen', () => {
  assert.equal(rule.test({ events: [seen('top'), click], facts: null }), true);
  assert.equal(rule.test({ events: [click], facts: null }), true);
});

test('does not flag a click after the contact section was seen', () => {
  assert.equal(rule.test({ events: [seen('top'), seen('contact'), click], facts: null }), false);
});

test('does not flag when a section view has no section, since we cannot tell', () => {
  assert.equal(rule.test({ events: [seen(null), click], facts: null }), false);
});

test('does not flag a visit without a click', () => {
  assert.equal(rule.test({ events: [seen('top')], facts: null }), false);
  assert.equal(rule.test({ events: [], facts: null }), false);
});
