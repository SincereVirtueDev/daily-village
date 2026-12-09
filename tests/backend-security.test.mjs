import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHandler} from '../src/server/handler.mjs';
import {createMemoryRedis} from '../scripts/memory-redis.mjs';
import {challenge,solve} from '../public/engine.mjs';
import {legacyKey,summaryKey,participationKey,revisionKey,accountRevisionKey} from '../src/server/progress.mjs';

const day='2026-12-02',board=solve(challenge(day));
function fixture(){
  const memory=createMemoryRedis();let now=new Date(`${day}T12:00:00Z`);
  const handler=(user,options={})=>createHandler({redis:memory.redis,getUser:()=>user,getNow:()=>now,...options});
  const request=(user,method,path,body,options={})=>{
    const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);req.method=method;req.url=path;
    return new Promise(resolve=>handler(user,options)(req,{writeHead(status){this.status=status},end(raw){resolve({status:this.status,body:JSON.parse(raw)})}}));
  };
  return {...memory,handler,request,setNow:value=>{now=new Date(value)}};
}
const finish=(f,user='t2_alice')=>f.request(user,'POST','/api/finish',{day,board});
function barrier(redis,name='beforeCommit'){
  let enter,release;const reached=new Promise(resolve=>enter=resolve),paused=new Promise(resolve=>release=resolve);
  redis[name]=async()=>{enter();await paused};return {reached,release};
}

test('unrelated self-service erasures never invalidate an in-flight official result',async()=>{
  for(const withHistory of [false,true]){
    const f=fixture();if(withHistory)assert.equal((await finish(f,'t2_bob')).status,200);
    f.values.set(revisionKey,'preserved-legacy-global');
    const b=barrier(f.redis),pending=finish(f);
    try{
      await b.reached;
      for(let i=0;i<6;i++)assert.equal((await f.request('t2_bob','POST','/api/delete-result')).status,200);
      b.release();assert.equal((await pending).status,200);
      assert.equal(f.hashes.get(legacyKey(day)).has('t2_alice'),true);
      assert.equal(f.values.get(revisionKey),'preserved-legacy-global');
    }finally{b.release()}
  }
});
test('unrelated verified moderator erasure does not cancel another player finish',async()=>{
  const f=fixture(),b=barrier(f.redis),pending=finish(f);
  try{
    await b.reached;
    const erased=await f.request('t2_mod','POST','/internal/form/data-tools',{action:'erase',startDay:day,days:1,userId:'t2_bob',confirmation:'ERASE t2_bob'},{isModerator:async()=>true});
    assert.equal(erased.status,200);b.release();assert.equal((await pending).status,200);
  }finally{b.release()}
});
test('same-account deletion after result commit removes the result and retains daily eligibility lock',async()=>{
  const f=fixture();assert.equal((await finish(f)).status,200);
  assert.equal((await f.request('t2_alice','POST','/api/delete-result')).body.submissionLocked,true);
  assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),undefined);
  assert.equal(await f.redis.hGet(participationKey(day),'t2_alice'),'1');
  assert.equal((await finish(f)).status,409);
  assert.equal((await f.request('t2_bob','GET','/api/daily')).body.submissionLocked,false);
});
for(const boundary of ['before queueing','after queueing'])test(`progress erasure crossing midnight ${boundary} also clears the new UTC day`,async()=>{
  const f=fixture(),user='t2_alice',other='t2_bob',next='2026-12-03';
  assert.equal((await finish(f,user)).status,200);
  const watch=f.redis.watch;
  let observed=false;
  const crossMidnight=async()=>{
    f.setNow(`${next}T00:00:03.000Z`);
    const board=solve(challenge(next));
    for(const identity of [user,other]){
      assert.equal((await f.request(identity,'POST','/api/finish',{day:next,board})).status,200);
      assert.equal((await f.request(identity,'POST','/api/visibility',{day:next,visible:true})).status,200);
    }
  };
  f.redis.watch=async(...keys)=>{
    const tx=await watch(...keys);
    if(observed)return tx;
    observed=true;
    if(boundary==='before queueing'){await crossMidnight();return tx}
    return {...tx,exec:async()=>{await crossMidnight();return tx.exec()}};
  };
  const erased=await f.request(user,'POST','/api/delete-result');
  assert.equal(erased.status,200);
  assert.deepEqual(erased.body,{ok:true,submissionLocked:true});
  assert.equal(await f.redis.hGet(legacyKey(day),user),undefined);
  assert.equal(await f.redis.hGet(legacyKey(next),user),undefined);
  assert.equal(await f.redis.hGet(summaryKey(next),user),undefined);
  assert.equal(await f.redis.hGet(participationKey(next),user),'1');
  assert.equal((await f.request(user,'GET','/api/daily')).body.submissionLocked,true);
  assert.equal((await f.request(user,'GET','/api/progress')).body.days,0);
  const community=await f.request(other,'GET','/api/community');
  assert.equal(community.body.daily.players,1);
  assert.equal(community.body.daily.myRank,1);
  assert.ok(await f.redis.hGet(legacyKey(next),other));
});
test('post-create requires platform-authenticated moderator and ignores browser privilege claims',async()=>{
  const f=fixture();let posts=0;
  for(const [user,moderator] of [[undefined,true],['t2_player',false]]){
    const reply=await f.request(user,'POST','/internal/menu/post-create',{userId:'t2_mod',moderator:true,subredditName:'wrong'},{isModerator:async()=>moderator,getSubreddit:()=> 'daily_village_dev',createPost:async()=>{posts++;return {id:'t3_test'}}});
    assert.equal(reply.status,403);assert.equal(reply.body.navigateTo,undefined);
  }
  assert.equal(posts,0);
  const reply=await f.request('t2_mod','POST','/internal/menu/post-create',{}, {isModerator:async()=>true,getSubreddit:()=> 'daily_village_dev',createPost:async sub=>{assert.equal(sub,'daily_village_dev');posts++;return {id:'t3_test'}}});
  assert.equal(posts,1);assert.equal(reply.body.navigateTo,'https://reddit.com/r/daily_village_dev/comments/t3_test');
});
test('all guest mutations are rejected without persisting account data',async()=>{
  const f=fixture();
  for(const [path,input] of [['/api/finish',{day,board,userId:'t2_admin'}],['/api/visibility',{day,visible:true}],['/api/delete-result',{}]])
    assert.equal((await f.request(undefined,'POST',path,input)).status,401);
  assert.equal((await f.request(undefined,'GET','/api/daily?userId=t2_admin')).body.official,false);
  assert.equal((await f.request(undefined,'GET','/api/progress')).body.authenticated,false);
  assert.equal(f.values.size,0);assert.equal(f.hashes.size,0);
});
test('account deletion coordination expires at UTC reset and does not consume an unused entry',async()=>{
  const f=fixture(),user='t2_fresh';
  assert.equal((await f.request(user,'POST','/api/delete-result')).body.submissionLocked,false);
  assert.equal(f.values.size,1);assert.ok(f.values.get(accountRevisionKey(user)));
  assert.equal(f.redis.lastGuards.includes(accountRevisionKey(user)),true);
  const watch=f.redis.watch;let expiration;
  f.redis.watch=async(...keys)=>{
    const tx=await watch(...keys);return {...tx,set:async(key,value,options)=>{if(key===accountRevisionKey(user))expiration=options.expiration;return tx.set(key,value,options)}};
  };
  await f.request(user,'POST','/api/delete-result');assert.equal(expiration.toISOString(),'2026-12-03T00:00:00.000Z');
  assert.equal((await finish(f,user)).status,200);
});
test('a finish delayed before WATCH cannot resurrect erased data after the midnight marker expires',async()=>{
  const f=fixture(),watch=f.redis.watch;let once=true;
  f.redis.watch=async(...keys)=>{
    if(once){
      once=false;
      assert.equal((await f.request('t2_alice','POST','/api/delete-result')).status,200);
      // Explicitly model expiry; the memory double does not advance TTLs.
      f.values.delete(accountRevisionKey('t2_alice'));f.setNow('2026-12-03T00:00:00.100Z');
    }
    return watch(...keys);
  };
  assert.equal((await finish(f)).status,409);
  assert.equal(await f.redis.hGet(legacyKey(day),'t2_alice'),undefined);
});
