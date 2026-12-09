import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const require=createRequire(import.meta.url);
const exec=promisify(execFile);

test('fixed glob preserves the Devvit dependency CLI and Twirp data conversion',async()=>{
  const twirpRequire = createRequire(require.resolve('twirp-ts/package.json'));
  const manifest = twirpRequire.resolve('dot-object/package.json');
  const dotRequire = createRequire(manifest);
  assert.equal(dotRequire('glob/package.json').version,'14.0.6');
  const dot = twirpRequire('dot-object');
  assert.deepEqual(dot.object({'village.score':42}),{village:{score:42}});
  assert.deepEqual(dot.dot({village:{score:42}}),{'village.score':42});

  const directory = await mkdtemp(join(tmpdir(),'daily-village-dot-cli-'));
  const file = join(directory,'board.json');
  const source = '{"village":{"score":42},"keep":true}';
  const bin = resolve(dirname(manifest),twirpRequire('dot-object/package.json').bin);
  try {
    await writeFile(file,source);
    const dry = await exec(process.execPath,[bin,'--pattern','*.json','--remove','village.score','--dry'],{cwd:directory});
    assert.match(dry.stdout,/keep: true/);
    assert.doesNotMatch(dry.stdout,/score: 42/);
    assert.equal(await readFile(file,'utf8'),source);
    const show = await exec(process.execPath,[bin,'--pattern','*.json','--show'],{cwd:directory});
    assert.equal(show.stdout.trim(),'village.score\nkeep');
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
});
test('patched temporary-file dependency remains compatible with the CLI editor',()=>{
  const editorRequire=createRequire(require.resolve('external-editor'));
  const tmp=editorRequire('tmp');
  assert.throws(()=>tmp.tmpNameSync({prefix:'../escape'})); // no file is created
  assert.throws(()=>tmp.tmpNameSync({prefix:['../escape']})); // type-confusion bypass
  const {ExternalEditor}=require('external-editor'),editor=new ExternalEditor('local compatibility check');
  try{assert.equal(fs.readFileSync(editor.tempFile,'utf8'),'local compatibility check')}
  finally{editor.cleanup()}
  assert.equal(fs.existsSync(editor.tempFile),false);
});

test('patched git dependency supports local repository operations used by Devvit tooling',async()=>{
  const cliRequire=createRequire(resolve('node_modules/@devvit/cli/dist/commands/init.js'));
  const git=cliRequire('isomorphic-git'),dir=await mkdtemp(join(tmpdir(),'daily-village-git-test-'));
  try{
    await git.init({fs,dir,defaultBranch:'main'});await writeFile(join(dir,'village.txt'),'local fixture');
    await git.add({fs,dir,filepath:'village.txt'});
    const commit=await git.commit({fs,dir,message:'fixture',author:{name:'Local test',email:'test@example.invalid'}});
    assert.match(commit,/^[a-f0-9]{40}$/);
    assert.equal(await git.status({fs,dir,filepath:'village.txt'}),'unmodified');
  }finally{await rm(dir,{recursive:true,force:true})}
});

test('patched CLI WebSocket dependency preserves text, binary, ping/pong and close behavior',{timeout:5000},async()=>{
  const cliRequire=createRequire(resolve('node_modules/@devvit/cli/dist/commands/init.js'));
  const {WebSocket,WebSocketServer}=cliRequire('ws');
  assert.equal(cliRequire('ws/package.json').version,'8.23.0');
  const server=new WebSocketServer({host:'127.0.0.1',port:0});
  await once(server,'listening');
  const connection=once(server,'connection'),client=new WebSocket(`ws://127.0.0.1:${server.address().port}`);
  const opened=once(client,'open');
  let peer;
  try{
    [[peer]]=await Promise.all([connection,opened]);
    peer.on('message',(data,binary)=>peer.send(data,{binary}));
    const text=once(client,'message');client.send('local Devvit compatibility');
    const [message,binary]=await text;assert.equal(message.toString(),'local Devvit compatibility');assert.equal(binary,false);
    const bytes=once(client,'message');client.send(Buffer.from([0,255,17]));
    const [payload,isBinary]=await bytes;assert.deepEqual(payload,Buffer.from([0,255,17]));assert.equal(isBinary,true);
    const pong=once(client,'pong');client.ping('bounded-test');assert.equal((await pong)[0].toString(),'bounded-test');
    const closed=once(client,'close');client.close(1000,'done');
    const [code,reason]=await closed;assert.equal(code,1000);assert.equal(reason.toString(),'done');
  }finally{
    client.terminate();peer?.terminate();await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
