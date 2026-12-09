import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { challenge, evaluate, solve, utcDay } from '../public/engine.mjs';
import { recordStreak } from '../public/streak.mjs';
import { createHandler } from '../src/server/handler.mjs';

test('UTC challenge dates do not depend on the supplied timezone offset', () => {
  const instant = new Date('2028-03-01T00:30:00+07:00');
  assert.equal(utcDay(instant), '2028-02-29');
  assert.deepEqual(challenge(utcDay(instant)), challenge('2028-02-29'));
  assert.equal(utcDay(new Date('2028-03-01T00:00:00Z')), '2028-03-01');
  for (const day of ['2028-02-28', '2028-02-29', '2028-03-01', '2028-12-31', '2029-01-01']) {
    const puzzle = challenge(day), board = solve(puzzle);
    assert.ok(board, `no witness for ${day}`);
    assert.equal(evaluate(puzzle, board).complete, true);
  }
});

test('device streak counts consecutive UTC dates across leap day', () => {
  let streak = recordStreak(null, '2028-02-28');
  streak = recordStreak(streak, '2028-02-29');
  assert.deepEqual(recordStreak(streak, '2028-03-01'), { lastDay: '2028-03-01', count: 3 });
});

test('a submission whose body arrives after UTC midnight is rejected as stale', async () => {
  const start = new Date(), day = utcDay(start);
  const afterMidnight = new Date(`${day}T00:00:00.000Z`);
  afterMidnight.setUTCDate(afterMidnight.getUTCDate() + 1);
  let now = start, writes = 0;
  const handler = createHandler({
    redis: { async get() {}, async hSetNX() { writes++; }, async expire() {}, async hGet() { return '{}'; } },
    getUser: () => 't2_test', getNow: () => now,
  });
  const req = Readable.from((async function* () {
    now = afterMidnight;
    yield JSON.stringify({ day, board: solve(challenge(day)) });
  })());
  req.method = 'POST'; req.url = '/api/finish';
  const result = await new Promise(resolve => handler(req, {
    writeHead(status) { this.status = status; },
    end(body) { resolve({ status: this.status, body: JSON.parse(body) }); },
  }));
  assert.equal(result.status, 409);
  assert.equal(writes, 0);
});
