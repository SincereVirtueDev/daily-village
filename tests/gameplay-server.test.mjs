import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable,PassThrough} from 'node:stream';
import {challenge,evaluate,solve} from '../public/engine.mjs';
import {starTargets,validateSavedResult} from '../public/progression.mjs';
import {createHandler} from '../src/server/handler.mjs';
import {legacyKey,summaryKey} from '../src/server/progress.mjs';
import {createMemoryRedis} from '../scripts/memory-redis.mjs';

function fixture(day='2026-12-02'){
  const memory=createMemoryRedis();let now=new Date(`${day}T23:59:59.000Z`);
  const as=user=>createHandler({redis:memory.redis,getUser:()=>user,getNow:()=>now});
  const request=(user,method,url,body)=>{
    const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);req.method=method;req.url=url;
    return new Promise(resolve=>as(user)(req,{writeHead(status){this.status=status},end(body){resolve({status:this.status,body:JSON.parse(body)})}}));
  };
  return {...memory,as,request,setNow:value=>{now=new Date(value)}};
}
test('the daily response always pairs the UTC day with its exact server clock sample',async()=>{
  const f=fixture('2026-12-31');
  for(const iso of ['2026-12-31T23:59:59.999Z','2027-01-01T00:00:00.000Z']){
    f.setNow(iso);
    const response=await f.request('alice','GET','/api/daily');
    assert.equal(response.status,200);
    assert.equal(response.body.day,iso.slice(0,10));
    assert.equal(response.body.serverTime,Date.parse(iso));
  }
  assert.equal(f.hashes.size,0);
  assert.equal(f.values.size,0);
});
test('saved-result validator uses canonical score and supports historical missing versions safely',()=>{
  const c=challenge('2026-12-02'),board=solve(c),score=evaluate(c,board).score;
  const valid=validateSavedResult(c,{board,score,userId:'never-return'});
  assert.deepEqual(valid,{board,score,ratingVersion:1});assert.notEqual(valid.board,board);
  assert.equal(validateSavedResult(c,{board,score},2).ratingVersion,2);
  for(const result of [null,[],{},'bad',{board,score:String(score)},{board,score:score+1},{board,score,ratingVersion:0},{board:c.base,score:0}])
    assert.equal(validateSavedResult(c,result),null);
});
test('corrupt official records lock official mode without returning fake scores or overwriting retained bytes',async()=>{
  const day='2026-12-02',c=challenge(day),board=solve(c),score=evaluate(c,board).score;
  for(const raw of ['{broken','null','',JSON.stringify({board,score:score+1000}),JSON.stringify({board,score,ratingVersion:99}),JSON.stringify({board:c.base,score:0})]){
    const f=fixture();f.hashes.set(legacyKey(day),new Map([['alice',raw]]));
    const daily=await f.request('alice','GET','/api/daily');
    assert.equal(daily.status,200);assert.equal(daily.body.official,true);assert.equal(daily.body.result,null);
    assert.equal(daily.body.submissionLocked,true);assert.match(daily.body.resultError,/different puzzle/);
    assert.equal((await f.request('alice','POST','/api/finish',{day,board})).status,409);
    assert.equal(f.hashes.get(legacyKey(day)).get('alice'),raw);
    assert.equal((await f.request('bob','GET','/api/daily')).body.submissionLocked,false);
    assert.equal((await f.request('alice','POST','/api/delete-result')).body.submissionLocked,true);
    assert.equal((await f.request('alice','POST','/api/finish',{day,board})).status,409);
  }
});
test('twenty competing first submissions return one immutable canonical result and one private progress field',async()=>{
  const f=fixture(),day='2026-12-02',c=challenge(day),targets=starTargets(c);
  const replies=await Promise.all(Array.from({length:20},(_,i)=>f.request('alice','POST','/api/finish',{
    day,board:targets.witnesses[i%2?'one':'three'],score:99999,stars:3,ratingVersion:1,userId:'bob',budget:99999,
  })));
  // The implementation bounds contention retries; identical retries after the
  // first success must return that result, never a second official score.
  const success=replies.find(r=>r.status===200);assert.ok(success);
  for(const r of replies){assert.ok([200,409].includes(r.status));if(r.status===200)assert.deepEqual(r.body,success.body)}
  assert.equal(success.body.score,evaluate(c,success.body.board).score);assert.equal(success.body.ratingVersion,2);
  assert.equal(f.hashes.get(legacyKey(day)).size,1);assert.equal(f.hashes.get(summaryKey(day)).size,1);
  assert.equal(JSON.parse(f.hashes.get(summaryKey(day)).get('alice')).public,false);
  assert.deepEqual((await f.request('alice','POST','/api/finish',{day,board:targets.witnesses.two})).body,success.body);
});
test('finish validated before UTC midnight may commit afterwards only to its original day',async()=>{
  const day='2026-12-31',next='2027-01-01',f=fixture(day),board=solve(challenge(day));
  f.redis.beforeCommit=async()=>f.setNow(`${next}T00:00:00.100Z`);
  const old=await f.request('alice','POST','/api/finish',{day,board});assert.equal(old.status,200);
  assert.equal(f.hashes.get(legacyKey(next))?.has('alice')??false,false);
  const daily=await f.request('alice','GET','/api/daily');assert.equal(daily.body.day,next);assert.equal(daily.body.result,null);
  assert.equal(daily.body.submissionLocked,false);
  delete f.redis.beforeCommit;
  assert.equal((await f.request('alice','POST','/api/finish',{day,board})).status,409);
  const newResult=await f.request('alice','POST','/api/finish',{day:next,board:solve(challenge(next))});
  assert.equal(newResult.status,200);assert.equal(f.hashes.get(legacyKey(day)).size,1);assert.equal(f.hashes.get(legacyKey(next)).size,1);
});
test('visibility validated before midnight affects only the consented day if execution crosses midnight',async()=>{
  const day='2026-12-31',next='2027-01-01',f=fixture(day);
  await f.request('alice','POST','/api/finish',{day,board:solve(challenge(day))});
  f.redis.beforeVisibilityCommit=async()=>f.setNow(`${next}T00:00:00.100Z`);
  assert.equal((await f.request('alice','POST','/api/visibility',{day,visible:true})).status,200);
  assert.equal(JSON.parse(f.hashes.get(summaryKey(day)).get('alice')).public,true);
  assert.equal(f.hashes.get(summaryKey(next))?.has('alice')??false,false);
  assert.equal((await f.request('alice','POST','/api/visibility',{day,visible:false})).status,409);
});
test('unknown routes and wrong methods return 404 without writes',async()=>{
  const f=fixture();
  for(const [method,url] of [['GET','/api/finish'],['POST','/api/daily'],['PUT','/api/finish'],['GET','/api/unknown']])
    assert.equal((await f.request('alice',method,url)).status,404);
  assert.equal(f.hashes.size,0);assert.equal(f.values.size,0);
});
test('an aborted submission body receives 400 and makes no writes',async()=>{
  const f=fixture(),req=new PassThrough();req.method='POST';req.url='/api/finish';
  const response=new Promise(resolve=>f.as('alice')(req,{writeHead(status){this.status=status},end(body){resolve({status:this.status,body:JSON.parse(body)})}}));
  setImmediate(()=>req.emit('aborted'));
  assert.equal((await response).status,400);assert.equal(f.hashes.size,0);assert.equal(f.values.size,0);
  req.destroy();
});
