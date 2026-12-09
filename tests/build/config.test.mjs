import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { join } from 'node:path';
import { parseAppConfig } from '@devvit/shared-types/schemas/config-file.v1.js';

test('Devvit SDK accepts configuration and all configured built entrypoints exist', async () => {
  const text = await readFile('devvit.json', 'utf8');
  const raw = JSON.parse(text);
  const config = parseAppConfig(text);
  assert.equal(config.schema, 'v1');
  assert.equal(config.name, 'daily-village');
  assert.equal(config.dev.subreddit, 'daily_village_dev');
  assert.equal(raw.permissions.redis, true);
  assert.equal(raw.permissions.reddit, true);
  assert.ok(raw.menu.items.some(item => item.label === 'Create Daily Village' &&
    item.location === 'subreddit' && item.forUserType === 'moderator' &&
    item.endpoint === '/internal/menu/post-create'));
  assert.equal(raw.post.entrypoints.default.entry, 'index.html');
  assert.equal(raw.post.entrypoints.game.entry, 'game.html');
  assert.equal(raw.post.entrypoints.policy.entry, 'policy.html');
  assert.equal(raw.triggers.onAppInstall,'/internal/triggers/install');
  assert.equal(raw.triggers.onAppUpgrade,raw.triggers.onAppInstall);
  assert.equal(raw.forms.villageMaintenance,'/internal/form/data-tools');
  assert.ok(raw.menu.items.some(item=>item.endpoint==='/internal/menu/data-tools'&&item.forUserType==='moderator'));
  await access(join(raw.server.dir, raw.server.entry));
  for (const entrypoint of Object.values(raw.post.entrypoints)) {
    if (!entrypoint.entry.startsWith('/api/')) await access(join(raw.post.dir, entrypoint.entry));
  }
});

test('both Devvit build outputs include license text for their bundled packages', async () => {
  const raw = JSON.parse(await readFile('devvit.json', 'utf8'));
  for (const dir of [raw.post.dir, raw.server.dir]) {
    const files = (await readdir(dir)).filter(name => name.endsWith('.map'));
    assert.ok(files.length > 0, `${dir} needs source maps for the package check`);
    const bundlePackages = new Set();
    for (const file of files) {
      const map = JSON.parse(await readFile(join(dir, file), 'utf8'));
      for (const source of map.sources) {
        const pkg = source.split('/node_modules/').at(-1);
        if (pkg !== source) bundlePackages.add(pkg.match(/^(?:@[^/]+\/)?[^/]+/)[0]);
      }
    }
    const notice = await readFile(join(dir, 'third-party-notices.md'), 'utf8');
    const sections = new Map([...notice.matchAll(/^## (\S+) - (\S+)[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)]
      .map(([,name,version,content]) => [name,{version,content:content.trim()}]));
    assert.ok(bundlePackages.size > 0);
    for (const name of bundlePackages) assert.ok(sections.has(name), `${dir} notice lacks ${name}`);
    for (const [name,{version,content}] of sections) {
      const manifest = JSON.parse(await readFile(join('node_modules', name, 'package.json'), 'utf8'));
      assert.equal(version, manifest.version);
      const license = await readFile(join('node_modules', name, 'LICENSE'), 'utf8');
      assert.equal(content, license.trim(), `${dir} notice has incomplete text for ${name}`);
    }
  }
});
