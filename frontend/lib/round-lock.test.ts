// Run: node --test lib/round-lock.test.ts (Node strips the types)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ownerLockReason } from './round-lock.ts';

const now = new Date('2026-11-29T12:00:00Z');
const past = '2026-11-01T00:00:00Z';
const future = '2027-01-01T00:00:00Z';

test('an open round before its deadline takes work', () => {
  assert.equal(ownerLockReason({ is_open: true, submit_due_at: future }, 'draft', now), null);
  assert.equal(ownerLockReason({ is_open: true, submit_due_at: null }, null, now), null);
});

test('a closed round takes nothing, even a returned sheet', () => {
  assert.match(ownerLockReason({ is_open: false, submit_due_at: future }, 'returned', now) ?? '', /ปิดแล้ว/);
});

test('past the deadline no new sheet, draft or pull-back', () => {
  for (const status of [null, 'draft', 'submitted'] as const) {
    assert.match(ownerLockReason({ is_open: true, submit_due_at: past }, status, now) ?? '', /เลยกำหนดส่ง/);
  }
});

test('a returned sheet stays fixable after the deadline while the round is open', () => {
  assert.equal(ownerLockReason({ is_open: true, submit_due_at: past }, 'returned', now), null);
});
