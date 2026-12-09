import test from 'node:test';
import assert from 'node:assert/strict';
import {recordStreak} from '../public/streak.mjs';

test('device streak increments once per consecutive UTC day',()=>{
  const first=recordStreak(null,'2026-12-31');
  assert.deepEqual(first,{lastDay:'2026-12-31',count:1});
  assert.deepEqual(recordStreak(first,'2026-12-31'),first);
  assert.deepEqual(recordStreak(first,'2027-01-01'),{lastDay:'2027-01-01',count:2});
});
test('device streak resets after a missed day and ignores older results',()=>{
  const current={lastDay:'2026-11-29',count:3};
  assert.deepEqual(recordStreak(current,'2026-12-01'),{lastDay:'2026-12-01',count:1});
  assert.deepEqual(recordStreak(current,'2026-11-28'),current);
});
test('device streak rejects invalid dates and recovers from corrupt storage',()=>{
  assert.throws(()=>recordStreak(null,'2026-02-31'));
  assert.deepEqual(recordStreak({lastDay:'broken',count:20},'2026-12-01'),{lastDay:'2026-12-01',count:1});
});
