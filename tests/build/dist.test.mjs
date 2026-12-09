import test from 'node:test';
import assert from 'node:assert/strict';
import { builtinModules } from 'node:module';
import { readFile, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { Header } from '@devvit/shared-types/Header.js';

test('built server has no literal non-builtin runtime dependencies', async () => {
  const source = await readFile('dist/server/index.cjs', 'utf8');
  const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
  const imports = [...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match => match[1]);
  assert.ok(imports.length, 'expected Node built-ins in the server bundle');
  assert.deepEqual([...new Set(imports.filter(name => !builtins.has(name)))], []);
});

test('built server starts in isolation and handles guest HTTP without node_modules', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'daily-village-bundle-'));
  const reservation = net.createServer();
  await new Promise((resolve, reject) => reservation.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  await copyFile('dist/server/index.cjs', join(directory, 'index.cjs'));
  const env = { ...process.env, WEBBIT_PORT: String(port) };
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  const child = spawn(process.execPath, ['index.cjs'], {
    cwd: directory, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  try {
    const deadline = Date.now() + 5000;
    let connected = false;
    while (Date.now() < deadline && child.exitCode === null && child.signalCode === null && !connected) {
      connected = await new Promise(resolve => {
        const socket = net.connect(port, '127.0.0.1');
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
      });
      if (!connected) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(connected, `isolated server did not start: ${output}`);
    const origin = `http://127.0.0.1:${port}`;
    // The SDK requires subreddit metadata to construct its anonymous context.
    // This exercises the bundled adapter locally with no user or Redis RPC.
    const headers = { [Header.Subreddit]: 't5_qafix' };
    const before = Date.now();
    const daily = await fetch(`${origin}/api/daily`, { headers, signal: AbortSignal.timeout(5000) });
    const text = await daily.text();
    assert.equal(daily.status, 200, text);
    assert.equal(daily.headers.get('cache-control'), 'no-store');
    assert.equal(Number(daily.headers.get('content-length')), Buffer.byteLength(text));
    const snapshot = JSON.parse(text);
    assert.equal(snapshot.official, false);
    assert.equal(snapshot.result, null);
    assert.equal(snapshot.submissionLocked, false);
    assert.equal(Object.hasOwn(snapshot, 'mock'), false);
    assert.ok(Number.isSafeInteger(snapshot.serverTime) && snapshot.serverTime >= before && snapshot.serverTime <= Date.now());
    assert.equal(snapshot.day, new Date(snapshot.serverTime).toISOString().slice(0, 10));

    const finish = await fetch(`${origin}/api/finish`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(5000),
    });
    assert.equal(finish.status, 401);
    assert.deepEqual(await finish.json(), { error: 'Sign in to submit a daily result' });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
