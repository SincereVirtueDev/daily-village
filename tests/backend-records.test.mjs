import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHandler} from '../src/server/handler.mjs';
import {createMemoryRedis} from '../scripts/memory-redis.mjs';
import {challenge,solve} from '../public/engine.mjs';
import {starTargets,resultSummary} from '../public/progression.mjs';
import {legacyKey,summaryKey,participationKey} from '../src/server/progress.mjs';
import {TxClientImplementation} from '@devvit/redis';
import {runWithContext} from '@devvit/server';

const day='2026-12-02',c=challenge(day),board=solve(c);
function fixture(){
  const memory=createMemoryRedis();let now=new Date(`${day}T12:00:00Z`);
  const request=(user,method,path,body,raw=false)=>{
    const req=Readable.from(body===undefined?[]:raw?body:[JSON.stringify(body)]);req.method=method;req.url=path;
    const run=createHandler({redis:memory.redis,getUser:()=>user,getNow:()=>now});
    return new Promise(resolve=>run(req,{writeHead(status,headers){this.status=status;this.headers=headers},end(text){resolve({status:this.status,headers:this.headers,body:JSON.parse(text)})}}));
  };
  return {...memory,request,setNow:value=>now=new Date(value)};
}
const finish=(f,proposed=board,user='t2_alice')=>f.request(user,'POST','/api/finish',{day,board:proposed,score:999999,stars:99,userId:'t2_victim',complete:true});
function transformExec(redis,commandCount,transform){
  const watch=redis.watch;
  redis.watch=async(...keys)=>{
    const tx=await watch(...keys);return {...tx,exec:async()=>{const result=await tx.exec();return result?.length===commandCount?transform(result):result}};
  };
  return ()=>redis.watch=watch;
}

test('official requests reject primitive/array/null bodies as malformed objects without official writes',async()=>{
  const f=fixture();
  for(const body of [null,[],true,42,'hello'])assert.equal((await f.request('t2_alice','POST','/api/finish',body)).status,400);
  assert.equal(f.hashes.size,0);assert.equal(f.values.size,0);
});
test('invalid UTF-8 JSON is rejected instead of being silently replaced',async()=>{
  const f=fixture(),raw=Buffer.concat([Buffer.from('{"day":"2026-12-02","note":"'),Buffer.from([0xc3,0x28]),Buffer.from('","board":[] }')]);
  const result=await f.request('t2_alice','POST','/api/finish',[raw],true);
  assert.equal(result.status,400);assert.equal(result.body.error,'Invalid JSON');
});
test('malformed stored summaries fail closed with a safe availability error and never mutate retained bytes',async()=>{
  for(const raw of ['{broken','', 'null','[]',JSON.stringify({...resultSummary(day,board),public:true,village:'abcdef123456',ratingVersion:99}),JSON.stringify({...resultSummary(day,board),public:true,village:'abcdef123456',awards:[{userId:'secret'}]})]){
    const f=fixture();f.hashes.set(summaryKey(day),new Map([['t2_alice',raw]]));
    for(const path of ['/api/progress','/api/community']){
      const reply=await f.request('t2_alice','GET',path);assert.equal(reply.status,503);assert.match(reply.body.error,/temporarily unavailable/);
      if(raw)assert.equal(JSON.stringify(reply.body).includes(raw),false);
    }
    assert.equal((await f.request('t2_bob','GET','/api/progress')).body.days,0);
    assert.equal(await f.redis.hGet(summaryKey(day),'t2_alice'),raw);
  }
});
test('summary reads expose only versioned fields, never extra retained identity or board properties',async()=>{
  const f=fixture();await finish(f);
  const raw=JSON.parse(await f.redis.hGet(summaryKey(day),'t2_alice'));
  f.hashes.get(summaryKey(day)).set('t2_alice',JSON.stringify({...raw,public:true,user:'t2_bob',userId:'t2_private',board,unexpected:'private-token'}));
  const personal=(await f.request('t2_alice','GET','/api/progress')).body;
  assert.deepEqual(Object.keys(personal.records[day]).sort(),['schema','score','stars','ratingVersion','awards','public','village'].sort());
  const community=(await f.request('t2_alice','GET','/api/community')).body;
  assert.equal(community.daily.myRank,1);assert.equal(JSON.stringify(community).includes('t2_'),false);assert.equal(JSON.stringify(community).includes('private-token'),false);
  assert.equal((await f.request('t2_alice','POST','/api/visibility',{day,visible:false})).status,200);
  const retained=JSON.parse(await f.redis.hGet(summaryKey(day),'t2_alice'));
  assert.equal(retained.unexpected,'private-token');assert.deepEqual(retained.board,board);assert.equal(retained.public,false);
});
test('retained progress without its board still locks an official entry instead of awarding a second result',async()=>{
  const f=fixture();f.hashes.set(summaryKey(day),new Map([['t2_alice',JSON.stringify({...resultSummary(day,board),public:false,village:'abcdef123456'})]]));
  assert.equal((await f.request('t2_alice','GET','/api/daily')).body.submissionLocked,true);
  assert.equal((await finish(f)).status,409);assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),undefined);
});
test('an idempotent finish rejects a summary inconsistent with the canonical retained board',async()=>{
  const f=fixture();await finish(f);
  const saved=await f.redis.hGet(legacyKey(day),'t2_alice'),original=JSON.parse(await f.redis.hGet(summaryKey(day),'t2_alice'));
  for(const patch of [{score:original.score+1},{stars:original.stars===3?2:3},{ratingVersion:1},{awards:[]}]){
    const raw=JSON.stringify({...original,...patch});f.hashes.get(summaryKey(day)).set('t2_alice',raw);
    assert.equal((await finish(f)).status,503);assert.equal(await f.redis.hGet(summaryKey(day),'t2_alice'),raw);
    assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),saved);
  }
});
test('same-length EXEC command failures never masquerade as successful finish, sharing or erasure',async()=>{
  for(const operation of ['finish','visibility','delete']){
    const f=fixture();if(operation!=='finish')await finish(f);
    const count={finish:7,visibility:2,delete:38}[operation];
    const restore=transformExec(f.redis,count,result=>result.map((v,i)=>i===1?{error:'WRONGTYPE private internal detail'}:v));
    const reply=operation==='finish'?await finish(f):await f.request('t2_alice','POST',operation==='visibility'?'/api/visibility':'/api/delete-result',operation==='visibility'?{day,visible:true}:{});
    assert.equal(reply.status,503);assert.equal(JSON.stringify(reply.body).includes('WRONGTYPE'),false);restore();
    // This fixture executed all commands then corrupted the reply; it does not
    // model Redis rollback or actual runtime command-error semantics.
    if(operation==='delete')assert.equal((await finish(f)).status,409);
    else{assert.equal((await finish(f)).status,200);assert.equal((await f.request('t2_alice','GET','/api/progress')).body.records[day].public,operation==='visibility')}
  }
});
test('SDK OK expiry replies and numeric command replies remain supported',async()=>{
  const f=fixture(),restore=transformExec(f.redis,7,result=>result.map((v,i)=>[2,4,6].includes(i)?'OK':v));
  assert.equal((await finish(f)).status,200);restore();
});
const sampleTime=Date.parse(`${day}T12:00:00Z`)/1000;
function simulateExpiryReads(f,{relative=false}={}){
  f.redis.expireTime=async key=>{
    const seconds=f.expiries.get(key);
    const offset=relative?0:sampleTime;
    if(seconds!==undefined)return offset+seconds;
    if(key.startsWith('dv:v1:claim:')&&f.values.has(key))return offset+12*3600;
    return -1;
  };
}
async function sdkExec(values){
  const response=values.map(value=>value===null?{nil:{}}:typeof value==='string'?{str:value}:{num:value});
  const metadata={};
  const tx=new TxClientImplementation({Exec:async()=>({response})},{id:'test'},metadata);
  return runWithContext({metadata},()=>tx.exec());
}
test('finish confirms a short quota acknowledgement only with a retained expiry',async()=>{
  const f=fixture();simulateExpiryReads(f);
  const restore=transformExec(f.redis,2,([count])=>sdkExec(count===1?[String(count),null]:[String(count)]));
  assert.equal((await finish(f,c.base)).status,400);
  for(let i=0;i<59;i++)await finish(f,c.base);
  assert.equal((await finish(f)).status,429);
  restore();
  const withoutExpiry=fixture();
  transformExec(withoutExpiry.redis,2,([count])=>{
    withoutExpiry.expiries.clear();
    return sdkExec([count,null]);
  });
  assert.equal((await finish(withoutExpiry)).status,503);
  assert.equal(await withoutExpiry.redis.hGet(legacyKey(day),'t2_alice'),undefined);
  const ambiguousCount=fixture();simulateExpiryReads(ambiguousCount);
  transformExec(ambiguousCount.redis,2,()=>sdkExec([1]));
  assert.equal((await finish(ambiguousCount)).status,503);
  assert.equal(await ambiguousCount.redis.hGet(legacyKey(day),'t2_alice'),undefined);
});
test('finish reads back its exact official result and retention after an incomplete acknowledgement',async()=>{
  const f=fixture();simulateExpiryReads(f);
  const expireTime=f.redis.expireTime;
  f.redis.expireTime=async key=>(await expireTime(key))+(key===participationKey(day)?2:0);
  transformExec(f.redis,7,([setClaim,boardAdded,,summaryAdded,,participationAdded])=>{
    f.setNow(`${day}T12:00:02Z`);
    return sdkExec([setClaim,String(boardAdded),null,summaryAdded,null,participationAdded]);
  });
  const first=await finish(f);
  assert.equal(first.status,200);
  assert.deepEqual(first.body,(await f.request('t2_alice','GET','/api/daily')).body.result);
  assert.equal((await f.request('t2_alice','GET','/api/progress')).body.records[day].public,false);
  assert.deepEqual((await finish(f,starTargets(c).witnesses.one)).body,first.body);
  assert.equal(await f.redis.hGet(participationKey(day),'t2_alice'),'1');
});
test('finish keeps an uncertain result unconfirmed when readback lacks a record or expiration',async()=>{
  for(const missing of ['summary','participationExpiry','claim']){
    const f=fixture();simulateExpiryReads(f);
    transformExec(f.redis,7,result=>{
      if(missing==='summary')f.hashes.get(summaryKey(day)).delete('t2_alice');
      if(missing==='participationExpiry')f.expiries.delete(participationKey(day));
      if(missing==='claim')f.values.delete(`dv:v1:claim:${day}:t2_alice`);
      return sdkExec(result.map((value,i)=>i===2?null:value));
    });
    assert.equal((await finish(f)).status,503,missing);
  }
});
test('observed quota reply and remaining-seconds expiry allow an official finish and reload',async()=>{
  const f=fixture();simulateExpiryReads(f,{relative:true});
  transformExec(f.redis,2,([count])=>sdkExec([count,null]));
  transformExec(f.redis,7,result=>sdkExec(result.map((value,i)=>[2,4,6].includes(i)?null:value)));
  const first=await finish(f);
  assert.equal(first.status,200,first.body.error);
  assert.deepEqual(first.body,(await f.request('t2_alice','GET','/api/daily')).body.result);
  assert.deepEqual((await finish(f,starTargets(c).witnesses.one)).body,first.body);
  assert.equal((await f.request('t2_alice','GET','/api/progress')).body.records[day].public,false);

  for(let i=0;i<60;i++)assert.equal((await finish(f,c.base,'t2_bob')).status,400);
  assert.equal((await finish(f,board,'t2_bob')).status,429);
  assert.equal(await f.redis.hGet(legacyKey(day),'t2_bob'),undefined);
});
test('quota confirmation rejects missing, excessive and past expiry reports',async()=>{
  for(const expires of [-2,-1,0,61,sampleTime-1,sampleTime+61]){
    const f=fixture();
    f.redis.expireTime=async()=>expires;
    transformExec(f.redis,2,([count])=>sdkExec([count,null]));
    assert.equal((await finish(f)).status,503,`expiry ${expires}`);
    assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),undefined);
  }
});
test('lost EXEC response recovers the exact first canonical result without resetting consent',async()=>{
  const f=fixture();let once=true;
  const restore=transformExec(f.redis,7,result=>{if(once){once=false;throw Error('Simulated response lost after commit')}return result});
  assert.equal((await finish(f)).status,500);restore();
  const stored=(await f.request('t2_alice','GET','/api/daily')).body.result;
  assert.deepEqual((await finish(f,starTargets(c).witnesses.three)).body,stored);
  await f.request('t2_alice','POST','/api/visibility',{day,visible:true});
  assert.deepEqual((await finish(f,starTargets(c).witnesses.one)).body,stored);
  assert.equal((await f.request('t2_alice','GET','/api/progress')).body.records[day].public,true);
  assert.equal((await f.request('t2_alice','GET','/api/community')).body.community.completions,1);
});
test('unfinished official attempts have an account-scoped fixed-minute quota with retry guidance',async()=>{
  const f=fixture();
  for(let i=0;i<60;i++)assert.equal((await finish(f,c.base)).status,400);
  const limited=await finish(f);assert.equal(limited.status,429);assert.ok(Number(limited.headers['Retry-After'])>0);
  assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),undefined);
  assert.equal((await finish(f,board,'t2_bob')).status,200);
  assert.equal((await f.request('t2_alice','POST','/api/visibility',{day,visible:false})).status,409);
  assert.equal((await f.request('t2_alice','POST','/api/delete-result')).status,200);
  assert.ok([...f.values.keys()].every(key=>!key.startsWith('dv:v3:finish-rate:')||!key.endsWith(':t2_alice')));
  f.setNow(`${day}T12:01:00Z`);assert.equal((await finish(f)).status,200);
});
test('concurrent malformed boards consume an atomic quota and never write an official record',async()=>{
  const f=fixture(),replies=await Promise.all(Array.from({length:80},()=>finish(f,c.base)));
  assert.equal(replies.filter(r=>r.status===400).length,60);assert.equal(replies.filter(r=>r.status===429).length,20);
  assert.equal(f.hashes.size,0);
  const keys=[...f.values.keys()].filter(k=>k.startsWith('dv:v3:finish-rate:'));assert.equal(keys.length,1);assert.equal(f.values.get(keys[0]),'80');
  assert.ok(f.expiries.get(keys[0])<=60);
});
test('completed result retries remain idempotent beyond the unfinished-attempt quota',async()=>{
  const f=fixture(),first=await finish(f);assert.equal(first.status,200);
  for(let i=0;i<65;i++)assert.deepEqual((await finish(f)).body,first.body);
  assert.equal(f.hashes.get(legacyKey(day)).size,1);assert.equal(f.hashes.get(summaryKey(day)).size,1);
});

test('deletion cancels queued quota writes without recreating request metadata',async()=>{
  const f=fixture();let enter,release;
  const reached=new Promise(resolve=>enter=resolve),paused=new Promise(resolve=>release=resolve);
  f.redis.beforeRateCommit=async()=>{enter();await paused};
  const pending=finish(f);
  try{
    await reached;assert.equal((await f.request('t2_alice','POST','/api/delete-result')).status,200);release();
    assert.equal((await pending).status,409);
    assert.ok([...f.values.keys()].every(key=>!key.startsWith('dv:v3:finish-rate:')));
    assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),undefined);
  }finally{release()}
});
test('concurrent quota increments do not touch other accounts or reset the public state',async()=>{
  const f=fixture();await finish(f);await f.request('t2_alice','POST','/api/visibility',{day,visible:true});
  await Promise.all(Array.from({length:10},()=>finish(f,c.base,'t2_bob')));
  const reply=(await f.request('t2_alice','GET','/api/community')).body;
  assert.equal(reply.daily.players,1);assert.equal(reply.daily.myRank,1);assert.equal(reply.community.completions,1);
  assert.equal((await f.request('t2_bob','GET','/api/progress')).body.days,0);
});
test('seven-day 1000-player rankings stay consistent and a 1001st private record fails closed',async t=>{
  const f=fixture(),dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06'];
  let expectedWeekly=0,todayScore;
  for(const date of dates){
    const summary=resultSummary(date,solve(challenge(date)));expectedWeekly+=summary.score;todayScore=summary.score;
    f.hashes.set(summaryKey(date),new Map(Array.from({length:1000},(_,i)=>[`t2_capacity_${i}`,JSON.stringify({...summary,public:true,village:i.toString(16).padStart(12,'0')})])));
  }
  f.setNow('2026-12-06T12:00:00Z');const start=performance.now();
  const reply=await f.request('t2_capacity_999','GET','/api/community');
  t.diagnostic(`Local memory-double seven-day 7000-summary read: ${(performance.now()-start).toFixed(2)} ms; not hosted latency.`);
  assert.equal(reply.status,200);assert.equal(reply.body.daily.players,1000);assert.equal(reply.body.weekly.players,1000);
  assert.equal(reply.body.weekly.entries.length,20);assert.ok(reply.body.weekly.entries.every(r=>r.score===expectedWeekly&&r.rank===1));
  assert.equal(reply.body.weekly.myRank,1);assert.equal(reply.body.community.completions,1000);assert.equal(reply.body.community.points,1000*todayScore);
  assert.equal(JSON.stringify(reply.body).includes('t2_'),false);
  f.hashes.get(summaryKey('2026-12-06')).set('t2_extra_private',JSON.stringify({...resultSummary(day,board),public:false,village:'abcdef123456'}));
  const limited=await f.request('t2_capacity_999','GET','/api/community');assert.equal(limited.status,503);assert.equal(limited.body.daily,undefined);
});
