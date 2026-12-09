import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { challenge, evaluate, solve, utcDay } from '../public/engine.mjs';
import { createMemoryRedis } from '../scripts/memory-redis.mjs';

const {redis,hashes,expiries,values}=createMemoryRedis();
const context = {userId:'t2_test',subredditName:'example_test'};
globalThis.__dailyVillageTest = {context,redis};
const bundle = await build({entryPoints:['src/server/index.ts'],bundle:true,platform:'node',format:'esm',write:false,
  alias:{'@devvit/web/server':resolve('tests/fixtures/devvit-server.mjs')}});
await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

function request(method, url, body) {
  const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);
  req.method=method;req.url=url;
  return new Promise(resolve=>{
    const res={writeHead(status){this.status=status;},end(data){resolve({status:this.status,body:JSON.parse(data)});}};
    globalThis.__dailyVillageTest.handler(req,res);
  });
}

test('server rejects anonymous, stale and invalid official results',async()=>{
  const day=utcDay();
  context.userId=undefined;
  assert.equal((await request('POST','/api/finish',{day,board:[]})).status,401);
  context.userId='t2_test';
  assert.equal((await request('POST','/api/finish',{day:'2020-01-01',board:[]})).status,409);
  assert.equal((await request('POST','/api/finish',{day,board:[]})).status,400);
});

test('server derives score and keeps the first simultaneous result',async t=>{
  // This fixture needs two distinct legal boards; today's puzzle need not have
  // a second witness reachable by one swap (December 1 exposed that assumption).
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-11-30T12:00:00Z')});
  hashes.clear();values.clear();const day=utcDay(),c=challenge(day),board=solve(c);
  let other;
  for(let i=0;i<25&&!other;i++) for(let j=i+1;j<25&&!other;j++) {
    if(c.base[i]!=='empty'||c.base[j]!=='empty'||board[i]===board[j]) continue;
    const candidate=[...board];[candidate[i],candidate[j]]=[candidate[j],candidate[i]];
    if(evaluate(c,candidate).complete) other=candidate;
  }
  assert.ok(other,'expected a second valid board for the concurrency test');
  const [first,second]=await Promise.all([
    request('POST','/api/finish',{day,board,score:999999}),
    request('POST','/api/finish',{day,board:other,score:-1})
  ]);
  assert.equal(first.status,200);assert.deepEqual(first.body,second.body);
  assert.ok([JSON.stringify(board),JSON.stringify(other)].includes(JSON.stringify(first.body.board)));
  assert.equal(first.body.score,evaluate(c,first.body.board).score);
  assert.deepEqual((await request('GET','/api/daily')).body.result,first.body);
  assert.deepEqual(redis.lastGuards,[`dv:v1:claim:${day}:${context.userId}`,`dv:v3:deletion-revision:${context.userId}`,'dv:v1:deletion-revision']);
  assert.equal(expiries.get(`dv:result:${day}`),60*60*48);
});

test('deletion removes recent result fields, including three days ago',async()=>{
  hashes.clear();values.clear();
  const date=new Date();date.setUTCDate(date.getUTCDate()-3);
  hashes.set(`dv:result:${utcDay(date)}`,new Map([[context.userId,'saved']]));
  assert.equal((await request('POST','/api/delete-result')).status,200);
  assert.equal(hashes.get(`dv:result:${utcDay(date)}`).has(context.userId),false);
});


test('moderator menu creates a custom post for the current subreddit and entrypoint',async()=>{
  context.subredditName='example_test';
  const result=await request('POST','/internal/menu/post-create');
  assert.equal(result.status,200);
  assert.equal(result.body.navigateTo,'https://reddit.com/r/example_test/comments/t3_abc123');
  assert.equal(result.body.showToast.text,'Daily Village post created');
  assert.equal(globalThis.__dailyVillageTest.postOptions.subredditName,'example_test');
  assert.equal(globalThis.__dailyVillageTest.postOptions.entry,'default');
  assert.equal(globalThis.__dailyVillageTest.postOptions.title,'Daily Village — build today’s village!');
});

test('moderator menu does not create a post without subreddit context',async()=>{
  context.subredditName=undefined;
  delete globalThis.__dailyVillageTest.postOptions;
  const result=await request('POST','/internal/menu/post-create');
  assert.equal(result.status,403);
  assert.match(result.body.showToast,/Moderator access required/);
  assert.equal(globalThis.__dailyVillageTest.postOptions,undefined);
  context.subredditName='example_test';
});


test('moderator menu reports a post creation failure without claiming success',async()=>{
  globalThis.__dailyVillageTest.postFails=true;
  try {
    const result=await request('POST','/internal/menu/post-create');
    assert.equal(result.status,200);
    assert.match(result.body.showToast,/Unable to create the post/);
    assert.equal(result.body.navigateTo,undefined);
  } finally {delete globalThis.__dailyVillageTest.postFails;}
});

test('moderator menu reports failure if the created post has no ID',async()=>{
  globalThis.__dailyVillageTest.postWithoutId=true;
  try {
    const result=await request('POST','/internal/menu/post-create');
    assert.equal(result.status,200);
    assert.match(result.body.showToast,/Unable to create the post/);
    assert.equal(result.body.navigateTo,undefined);
  } finally {delete globalThis.__dailyVillageTest.postWithoutId;}
});

test('moderator menu endpoint returns a JSON navigation effect over HTTP',async()=>{
  const server=createServer(globalThis.__dailyVillageTest.handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const response=await fetch(`http://127.0.0.1:${server.address().port}/internal/menu/post-create`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({}),
    });
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/application\/json/);
    assert.equal((await response.json()).navigateTo,'https://reddit.com/r/example_test/comments/t3_abc123');
    assert.equal(globalThis.__dailyVillageTest.postOptions.entry,'default');
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('the server uses platform identity and isolates daily results between players',async()=>{
  hashes.clear();values.clear();const day=utcDay(),board=solve(challenge(day));
  context.userId='t2_alice';
  const alice=await request('POST','/api/finish',{day,board,userId:'t2_bob',score:999999});
  assert.equal(alice.status,200);
  context.userId='t2_bob';
  assert.equal((await request('GET','/api/daily')).body.result,null);
  context.userId='t2_alice';
  assert.deepEqual((await request('GET','/api/daily')).body.result,alice.body);
  context.userId='t2_test';
});

test('a transaction queue failure is discarded without writing a result',async()=>{
  hashes.clear();values.clear();
  const day=utcDay(), board=solve(challenge(day));
  redis.failQueue=true;redis.discarded=false;
  try {
    const result=await request('POST','/api/finish',{day,board});
    assert.equal(result.status,500);
    assert.equal(hashes.get(`dv:result:${day}`)?.has(context.userId),undefined);
    assert.equal(redis.discarded,true);
  } finally {delete redis.failQueue;hashes.clear();values.clear();}
});

test('a simulated failed transaction returns an error without writing',async()=>{
  hashes.clear();values.clear();const day=utcDay(),board=solve(challenge(day));
  redis.failCommit=true;redis.discarded=false;
  try {
    assert.equal((await request('POST','/api/finish',{day,board})).status,500);
    assert.equal(hashes.get(`dv:result:${day}`)?.has(context.userId),undefined);
    assert.equal(redis.discarded,true);
  } finally {delete redis.failCommit;hashes.clear();values.clear();}
});

test('deleting official progress prevents another submission today',async()=>{
  hashes.clear();values.clear();const day=utcDay(),board=solve(challenge(day));
  assert.equal((await request('POST','/api/finish',{day,board})).status,200);
  assert.equal((await request('POST','/api/delete-result')).status,200);
  assert.equal((await request('POST','/api/finish',{day,board})).status,409);
  assert.equal((await request('GET','/api/daily')).body.submissionLocked,true);
  hashes.clear();values.clear();
});

test('a deletion prevents an already watched finish from recreating the result',async()=>{
  hashes.clear();values.clear();
  const day=utcDay(), board=solve(challenge(day));
  let release, entered;
  const paused=new Promise(resolve=>{release=resolve});
  const reached=new Promise(resolve=>{entered=resolve});
  redis.beforeCommit=async()=>{entered();await paused};
  try {
    const finish=request('POST','/api/finish',{day,board});
    await reached;
    assert.equal((await request('POST','/api/delete-result')).status,200);
    release();
    assert.equal((await finish).status,409);
    assert.equal(hashes.get(`dv:result:${day}`)?.has(context.userId),undefined);
  } finally {release();delete redis.beforeCommit;hashes.clear();values.clear();}
});

test('a deletion during request body delivery invalidates that submission',async()=>{
  hashes.clear();values.clear();const day=utcDay(),board=solve(challenge(day));
  let release,entered;
  const paused=new Promise(resolve=>{release=resolve});
  const reached=new Promise(resolve=>{entered=resolve});
  const req=Readable.from((async function*(){entered();await paused;yield JSON.stringify({day,board})})());
  req.method='POST';req.url='/api/finish';
  const finish=new Promise(resolve=>globalThis.__dailyVillageTest.handler(req,{
    writeHead(status){this.status=status},end(body){resolve({status:this.status,body:JSON.parse(body)})},
  }));
  try {
    await reached;
    assert.equal((await request('POST','/api/delete-result')).status,200);
    release();
    assert.equal((await finish).status,409);
    assert.equal(hashes.get(`dv:result:${day}`)?.has(context.userId),undefined);
  } finally {release();hashes.clear();values.clear();}
});

test('a failed deletion transaction reports failure and retains the result',async()=>{
  hashes.clear();values.clear();const day=utcDay(),key=`dv:result:${day}`;
  hashes.set(key,new Map([[context.userId,'saved']]));redis.failCommit=true;
  try {
    assert.equal((await request('POST','/api/delete-result')).status,500);
    assert.equal(hashes.get(key).get(context.userId),'saved');
  } finally {delete redis.failCommit;hashes.clear();values.clear();}
});
