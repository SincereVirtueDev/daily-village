import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable,PassThrough} from 'node:stream';
import {createHandler} from '../src/server/handler.mjs';
import {createMemoryRedis} from '../scripts/memory-redis.mjs';
import {challenge,solve,evaluate} from '../public/engine.mjs';
import {starTargets,starsFor,weekStart,shiftDay,progressSummary,ratingValue} from '../public/progression.mjs';
import {summaryKey,summaryTtl,participationKey,participationTtl,accountRevisionKey} from '../src/server/progress.mjs';

function api(redis,user,day='2026-11-30'){
  const handler=createHandler({redis,getUser:()=>user,getNow:()=>new Date(`${day}T12:00:00Z`)});
  return (path,body)=>new Promise(resolve=>{
    // Normal clients bind visibility consent to their displayed official date.
    if(path==='/api/visibility'&&body&&!Object.hasOwn(body,'day'))body={day,...body};
    const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);req.method=body===undefined?'GET':'POST';req.url=path;
    handler(req,{writeHead(status){this.status=status},end(raw){resolve({status:this.status,body:JSON.parse(raw)})}});
  });
}
test('365 daily star benchmarks have legal three-star witnesses and ordered targets',()=>{
  for(let i=0;i<365;i++){
    const c=challenge(shiftDay('2026-01-01',i)),target=starTargets(c),v=evaluate(c,target.witness);
    assert.ok(v.complete);assert.ok(target.three>=target.two);
    assert.equal(ratingValue(c,target.witness),target.three);assert.equal(starsFor(c,target.witness),3);
  }
});
test('rolling progress handles UTC leap days, gaps, week and retention boundaries',()=>{
  assert.equal(weekStart('2028-01-02'),'2027-12-27');assert.equal(weekStart('2028-01-03'),'2028-01-03');
  const rows={'2028-02-28':{score:40,stars:2,awards:[]},'2028-02-29':{score:42,stars:3,awards:['Village builder']}};
  assert.equal(progressSummary(rows,'2028-03-01').streak,2);
  assert.equal(progressSummary(rows,'2028-03-02').streak,0);
  assert.equal(progressSummary(rows,'2028-04-01').days,0);
  assert.equal(summaryTtl('2026-11-30',new Date('2026-11-30T12:00:00Z')),29.5*86400-60);
});
test('concurrent players and retries store one server score and no duplicate community count',async()=>{
  const {redis}=createMemoryRedis(),day='2026-11-30',board=solve(challenge(day));
  const calls=Array.from({length:40},(_,i)=>api(redis,`t2_${i}`));
  const outcomes=await Promise.all(calls.map(call=>call('/api/finish',{day,board,score:99999,stars:99,public:true})));
  assert.ok(outcomes.every(r=>r.status===200));
  const same=await Promise.all(Array.from({length:8},()=>calls[0]('/api/finish',{day,board,score:-1})));
  assert.ok(same.every(r=>r.status===200&&r.body.score===evaluate(challenge(day),board).score));
  let community=await calls[0]('/api/community');assert.equal(community.body.daily.players,0);
  await calls[0]('/api/visibility',{visible:true});
  community=await calls[0]('/api/community');assert.equal(community.body.daily.players,1);assert.equal(community.body.daily.myRank,1);
  assert.equal(JSON.stringify(community.body).includes('t2_'),false);assert.equal(JSON.stringify(community.body).includes('board'),false);
});
test('daily/weekly ranking uses server totals, ties and explicit opt-in; opt-out removes totals',async()=>{
  const {redis,values}=createMemoryRedis(),days=['2026-11-30','2026-12-01'];
  const scores=days.map(day=>evaluate(challenge(day),solve(challenge(day))).score);
  for(const day of days)for(const user of ['t2_alice','t2_bob']){
    const call=api(redis,user,day);await call('/api/finish',{day,board:solve(challenge(day))});
    if(user==='t2_alice'||day===days[1]){
      // The double does not expire keys; advancing to another UTC day exceeds the real 2s cooldown.
      values.delete(`dv:v1:privacy-rate:${user}`);
      assert.equal((await call('/api/visibility',{visible:true})).status,200);
    }
  }
  const call=api(redis,'t2_alice',days[1]),community=(await call('/api/community')).body;
  assert.equal(community.daily.players,2);assert.deepEqual(community.daily.entries.map(r=>r.rank),[1,1]);
  assert.equal(community.weekly.entries[0].score,scores[0]+scores[1]);
  assert.equal(community.weekly.myRank,1);
  assert.equal((await api(redis,'t2_bob',days[1])('/api/community')).body.weekly.myRank,2);
  assert.equal((await call('/api/visibility',{visible:false})).status,200);
  const after=(await call('/api/community')).body;
  assert.equal(after.daily.players,1);assert.equal(after.daily.myRank,null);assert.equal(after.community.points,scores[1]);
  assert.equal((await api(redis,undefined)('/api/visibility',{visible:true})).status,401);
});
test('private history persists across handlers and deletion removes progress and public scores',async()=>{
  const {redis,hashes,values}=createMemoryRedis(),day='2026-11-30',call=api(redis,'t2_alice',day);
  await call('/api/finish',{day,board:solve(challenge(day))});
  assert.equal((await call('/api/visibility',{visible:true})).status,200);
  assert.equal((await call('/api/visibility',{visible:true})).status,429);
  const profile=await api(redis,'t2_alice',day)('/api/progress');
  assert.equal(profile.body.days,1);assert.equal(profile.body.streak,1);assert.ok(profile.body.best>0);
  assert.equal((await api(redis,'t2_bob',day)('/api/progress')).body.days,0);
  assert.equal((await call('/api/delete-result',{})).status,200);
  assert.equal((await call('/api/community')).body.daily.players,0);
  assert.equal((await call('/api/progress')).body.days,0);
  assert.ok([...hashes.entries()].filter(([key])=>key!==participationKey(day)).every(([,hash])=>!hash.has('t2_alice')));
  assert.equal(hashes.get(participationKey(day)).get('t2_alice'),'1');
  assert.ok([...values.keys()].every(key=>!key.includes('t2_alice')||key===accountRevisionKey('t2_alice')));
});
test('legacy saved results remain private and are not replaced by a new board',async()=>{
  const {redis,hashes}=createMemoryRedis(),day='2026-11-30',board=solve(challenge(day)),saved={board,score:evaluate(challenge(day),board).score};
  hashes.set(`dv:result:${day}`,new Map([['t2_old',JSON.stringify(saved)]]));
  const call=api(redis,'t2_old',day);assert.deepEqual((await call('/api/daily')).body.result,saved);
  assert.equal((await call('/api/community')).body.daily.players,0);
  await call('/api/finish',{day,board});
  assert.deepEqual(JSON.parse(hashes.get(`dv:result:${day}`).get('t2_old')),saved);
  assert.equal(JSON.parse(hashes.get(summaryKey(day)).get('t2_old')).public,false);
});

test('saved rating versions survive upgrades while new ratings are server-selected',async()=>{
  const {redis,hashes}=createMemoryRedis(),day='2026-12-02',c=challenge(day),board=starTargets(c,1).witness;
  const old={board,score:evaluate(c,board).score};
  hashes.set(`dv:result:${day}`,new Map([['t2_old',JSON.stringify(old)]]));
  const oldCall=api(redis,'t2_old',day),newCall=api(redis,'t2_new',day);
  assert.equal((await oldCall('/api/daily')).body.ratingVersion,1);
  assert.equal((await oldCall('/api/finish',{day,board,ratingVersion:2,stars:99})).body.ratingVersion,1);
  assert.deepEqual(JSON.parse(await redis.hGet(`dv:result:${day}`,'t2_old')),old);
  const previous=JSON.parse(await redis.hGet(summaryKey(day),'t2_old'));
  assert.equal(previous.ratingVersion,1);assert.equal(previous.stars,starsFor(c,board,1));
  const result=await newCall('/api/finish',{day,board:starTargets(c,2).witnesses.two,ratingVersion:1,stars:99});
  assert.equal(result.body.ratingVersion,2);
  const saved=JSON.parse(await redis.hGet(summaryKey(day),'t2_new'));
  assert.equal(saved.ratingVersion,2);assert.equal(saved.stars,2);
});

test('progress erasure keeps only a day-scoped participation lock and allows the next UTC day',async()=>{
  const {redis,hashes,expiries}=createMemoryRedis(),day='2026-11-30',user='t2_withdraw',call=api(redis,user,day);
  await call('/api/finish',{day,board:solve(challenge(day))});
  await call('/api/visibility',{visible:true});
  assert.equal((await call('/api/delete-result',{})).body.submissionLocked,true);
  assert.equal((await call('/api/delete-result',{})).body.submissionLocked,true);
  assert.equal((await call('/api/daily')).body.submissionLocked,true);
  const retries=await Promise.all(Array.from({length:8},()=>call('/api/finish',{day,board:solve(challenge(day))})));
  assert.ok(retries.every(result=>result.status===409));
  assert.equal((await call('/api/progress')).body.days,0);
  assert.equal((await call('/api/community')).body.daily.players,0);
  assert.deepEqual([...hashes.entries()].flatMap(([key,hash])=>hash.has(user)?[key]:[]),[participationKey(day)]);
  assert.equal(expiries.get(participationKey(day)),12*3600);
  assert.equal(participationTtl(day,new Date('2026-11-30T23:59:59Z')),1);
  const next='2026-12-01',nextCall=api(redis,user,next);
  assert.equal((await nextCall('/api/daily')).body.submissionLocked,false);
  assert.equal((await nextCall('/api/finish',{day:next,board:solve(challenge(next))})).status,200);
});

test('erasing progress before participating does not consume the daily entry',async()=>{
  const {redis}=createMemoryRedis(),day='2026-11-30',call=api(redis,'t2_fresh',day);
  assert.equal((await call('/api/delete-result',{})).body.submissionLocked,false);
  assert.equal((await call('/api/finish',{day,board:solve(challenge(day))})).status,200);
});

test('deletion cancels a pending opt-in without recreating identity or contributions',async()=>{
  const {redis,hashes,values}=createMemoryRedis(),day='2026-11-30',call=api(redis,'t2_alice',day);
  await call('/api/finish',{day,board:solve(challenge(day))});
  let entered,release;const reached=new Promise(r=>{entered=r}),paused=new Promise(r=>{release=r});
  redis.beforeVisibilityCommit=async()=>{entered();await paused};
  try{
    const joining=call('/api/visibility',{visible:true});await reached;
    assert.equal((await call('/api/delete-result',{})).status,200);release();
    assert.equal((await joining).status,409);
    assert.ok([...hashes.entries()].filter(([key])=>key!==participationKey(day)).every(([,hash])=>!hash.has('t2_alice')));
  assert.equal(hashes.get(participationKey(day)).get('t2_alice'),'1');
    assert.ok([...values.keys()].every(key=>!key.includes('t2_alice')||key===accountRevisionKey('t2_alice')));
    assert.equal((await call('/api/community')).body.daily.players,0);
  }finally{release();delete redis.beforeVisibilityCommit}
});

test('rankings fail closed when the bounded daily read cap is exceeded',async()=>{
  const {redis}=createMemoryRedis();redis.hLen=async()=>1001;
  const r=await api(redis,undefined)('/api/community');assert.equal(r.status,503);assert.equal(r.body.daily,undefined);
});

test('sharing rejects stale or absent dates without publishing another day',async()=>{
  const {redis}=createMemoryRedis(),day='2026-12-01',call=api(redis,'t2_consent',day);
  await call('/api/finish',{day,board:solve(challenge(day))});
  for(const staleDay of ['2026-11-30',undefined]){
    const response=await call('/api/visibility',{day:staleDay,visible:true});
    assert.equal(response.status,409);
    assert.equal(JSON.parse(await redis.hGet(summaryKey(day),'t2_consent')).public,false);
  }
  assert.equal((await call('/api/visibility',{day,visible:true})).status,200);
  assert.equal(JSON.parse(await redis.hGet(summaryKey(day),'t2_consent')).public,true);
});

test('visibility consent whose body crosses UTC midnight makes no write',async()=>{
  const {redis}=createMemoryRedis(),day='2026-11-30',user='t2_midnight_consent';
  await api(redis,user,day)('/api/finish',{day,board:solve(challenge(day))});
  let now=new Date('2026-11-30T23:59:59Z');
  const handler=createHandler({redis,getUser:()=>user,getNow:()=>now});
  const req=new PassThrough();req.method='POST';req.url='/api/visibility';
  const response=new Promise(resolve=>handler(req,{writeHead(status){this.status=status},end(body){resolve({status:this.status,body:JSON.parse(body)})}}));
  now=new Date('2026-12-01T00:00:00Z');req.end(JSON.stringify({day,visible:true}));
  assert.equal((await response).status,409);
  assert.equal(JSON.parse(await redis.hGet(summaryKey(day),user)).public,false);
  assert.equal(await redis.hGet(summaryKey('2026-12-01'),user),undefined);
});

function streamCall(redis,req){
  req.method='POST';req.url='/api/finish';
  const handler=createHandler({redis,getUser:()=> 't2_stream'});
  return new Promise(resolve=>handler(req,{writeHead(status){this.status=status},end(body){resolve({status:this.status,body:JSON.parse(body)})}}));
}
test('oversized bodies are rejected before the stream ends',async()=>{
  const {redis}=createMemoryRedis(),req=new PassThrough(),response=streamCall(redis,req);
  req.write('x'.repeat(4097));
  try{assert.equal((await response).status,413)}finally{req.destroy()}
});
test('a stalled request times out without writing official data',async()=>{
  const {redis,hashes}=createMemoryRedis(),req=new PassThrough();
  const keepAlive=setTimeout(()=>{},5500);
  try{assert.equal((await streamCall(redis,req)).status,408);assert.equal(hashes.size,0)}
  finally{clearTimeout(keepAlive);req.destroy()}
});
