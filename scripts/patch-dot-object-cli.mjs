// Compatibility for dot-object 2.1.5's CLI after pinning the fixed glob.
// Its data conversion module, used by Devvit's Twirp gateway, is unchanged.
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';

const require = createRequire(import.meta.url);
const manifest = require.resolve('dot-object/package.json');
const pkg = require(manifest);
const installedGlob = createRequire(manifest)('glob/package.json').version;
if (pkg.version !== '2.1.5' || installedGlob !== '14.0.6') {
  throw new Error('Review the dot-object CLI compatibility patch for the installed versions.');
}

const entry = resolve(dirname(manifest), pkg.bin);
const source = readFileSync(entry, 'utf8');
const changes = [
  ["var glob = require('glob');", "var globStream = require('glob').globStream;"],
  ['var g = glob(program.pattern);', 'var g = globStream(program.pattern);'],
  ["g.on('match', processFile);", "g.on('data', processFile);\ng.on('error', function(err) {\n  console.error(err.message);\n  process.exitCode = 1;\n});"],
];

let patched = source;
for (const [before, after] of changes) {
  if (patched.includes(after) && !patched.includes(before)) continue;
  if (patched.split(before).length !== 2) {
    throw new Error('Unexpected dot-object CLI source. Review the compatibility patch.');
  }
  patched = patched.replace(before, after);
}
if (patched !== source) writeFileSync(entry, patched);
