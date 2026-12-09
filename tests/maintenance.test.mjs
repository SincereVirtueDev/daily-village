import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createServer} from 'node:http';
import {createHandler} from '../src/server/handler.mjs';
import {createMemoryRedis} from '../scripts/memory-redis.mjs';
import {installationKey,maintenanceScope,auditRetention,repairRetention,purgeAccountRange} from '../src/server/maintenance.mjs';
import {legacyKey,summaryKey,participationKey,accountRevisionKey} from '../src/server/progress.mjs';
import {challenge,solve} from '../public/engine.mjs';

const today='2026-12-01',now=new Date(`${today}T12:00:00Z`);
const input={action:'audit',startDay:today,days:1};
const erase={...input,action:'erase',userId:'t2_alice',confirmation:'ERASE t2_alice'};
function api(redis,options={}){
  const handler=createHandler({redis,getUser:()=> 't2_mod',getNow:()=>now,isModerator:async()=>true,...options});
  return (path,body)=>new Promise(resolve=>{
    const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);req.method='POST';req.url=path;
    handler(req,{writeHead(status){this.status=status},end(raw){resolve({status:this.status,body:JSON.parse(raw)})}});
  });
}
test('installation delivery is idempotent metadata only and errors are retriable',async()=>{
  const {redis,hashes,values,expiries}=createMemoryRedis(),call=api(redis,{createPost:()=>assert.fail('No automatic post')});
  hashes.set(legacyKey(today),new Map([['t2_alice','unchanged']]));
  assert.equal((await call('/internal/triggers/install')).status,200);
  const first=values.get(installationKey);
  await api(redis,{getNow:()=>new Date('2026-12-02T12:00:00Z')})('/internal/triggers/install');
  assert.equal(values.get(installationKey),first);
  assert.equal(hashes.get(legacyKey(today)).get('t2_alice'),'unchanged');assert.equal(expiries.size,0);
  redis.set=async()=>{throw Error('Redis unavailable')};
  assert.equal((await call('/internal/triggers/install')).status,500);
});
test('real HTTP install/menu/form responses meet Devvit bridge byte-length framing',async()=>{
  const {redis}=createMemoryRedis();
  const server=createServer(createHandler({redis,getUser:()=> 't2_mod',getNow:()=>now,isModerator:async()=>true}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    for(const [path,body] of [['/internal/triggers/install',{}],['/internal/menu/data-tools',{}],['/internal/form/data-tools',input]]){
      const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const raw=await response.text();
      assert.equal(response.status,200);assert.equal(Number(response.headers.get('content-length')),Buffer.byteLength(raw));
      assert.ok(Number(response.headers.get('content-length'))>0);
      assert.equal(response.headers.get('transfer-encoding'),null);
      assert.doesNotThrow(()=>JSON.parse(raw));
      if(path.includes('/form/'))assert.ok(raw.includes('–'),'Exercise multibyte UTF-8 content');
    }
  }finally{await new Promise(resolve=>server.close(resolve))}
});
test('maintenance scope rejects invalid dates, future ranges, IDs and unconfirmed writes',()=>{
  for(const patch of [{startDay:'2026-02-30'},{startDay:'2026-12-02'},{days:8},{days:true},{days:2},{action:'drop'},{action:'erase',userId:'t2_alice'},{action:'erase',userId:'bad',confirmation:'ERASE bad'},{action:'expire'}])
    assert.throws(()=>maintenanceScope({...input,...patch},today),{status:400});
  assert.equal(maintenanceScope(erase,today).dates.length,1);
  assert.equal(maintenanceScope({...input,action:'expire',confirmation:`EXPIRE ${today} 1`},today).action,'expire');
});
test('menu and form require authenticated moderator regardless of body claims',async()=>{
  const {redis,values}=createMemoryRedis();
  for(const options of [{getUser:()=>undefined},{isModerator:async()=>false}])for(const path of ['/internal/menu/data-tools','/internal/form/data-tools'])
    assert.equal((await api(redis,options)(path,{...erase,moderator:true})).status,403);
  assert.equal(values.size,0);
  const form=await api(redis)('/internal/menu/data-tools');
  assert.equal(form.body.showForm.name,'villageMaintenance');
  assert.deepEqual(form.body.showForm.form.fields[0].defaultValue,['audit']);
  const result=await api(redis)('/internal/form/data-tools',{...input,action:['audit','erase']});
  assert.match(result.body.showToast,/Choose a maintenance action/);
});
test('retention audit reads only aggregate metadata and never mutates or reveals account content',async()=>{
  const {redis,hashes,values,expiries}=createMemoryRedis();
  hashes.set(legacyKey(today),new Map([['t2_alice','private-board']]));
  redis.hGetAll=redis.hGet=async()=>assert.fail('Audit cannot read personal fields');
  const report=await auditRetention(redis,maintenanceScope(input,today),now);
  assert.equal(report.nonempty,1);assert.equal(report.needsRepair,1);
  const result=await api(redis)('/internal/form/data-tools',{...input,action:['audit']});
  assert.match(result.body.showToast,/No data changed/);
  assert.ok(!JSON.stringify({report,result}).includes('t2_alice'));
  assert.ok(!JSON.stringify({report,result}).includes('private-board'));
  assert.equal(values.size,0);assert.equal(expiries.size,0);
});
test('explicit expiry repair adds bounded TTLs, skips shorter expiry and rechecks stale audits',async()=>{
  const {redis,hashes,expiries}=createMemoryRedis();
  const key=participationKey(today);hashes.set(key,new Map([['t2_alice','1']]));
  redis.expireTime=async()=>-1;
  const report=await auditRetention(redis,maintenanceScope(input,today),now);
  assert.equal(await repairRetention(redis,report,now),1);assert.equal(expiries.get(key),12*3600);
  expiries.clear();redis.expireTime=async()=>Math.floor(now.getTime()/1000)+60;
  assert.equal(await repairRetention(redis,report,now),0);assert.equal(expiries.size,0);
  assert.equal(hashes.get(key).get('t2_alice'),'1','The mock does not expire data');
});
test('expiry repair transaction conflicts and failures do not apply queued TTL metadata',async()=>{
  const {redis,hashes,expiries}=createMemoryRedis(),key=summaryKey(today);
  hashes.set(key,new Map([['t2_alice','saved']]));redis.expireTime=async()=>-1;
  const report=await auditRetention(redis,maintenanceScope(input,today),now);
  const watch=redis.watch;
  redis.watch=async(...keys)=>{const tx=await watch(...keys);return {...tx,exec:async()=>[]}};
  await assert.rejects(repairRetention(redis,report,now),{status:409});assert.equal(expiries.size,0);
  redis.watch=watch;redis.failCommit=true;
  await assert.rejects(repairRetention(redis,report,now),/Simulated/);assert.equal(expiries.size,0);
  assert.equal(redis.discarded,true);
});
test('verified-account erasure removes selected identifiers only and can be repeated',async()=>{
  const {redis,hashes,values}=createMemoryRedis();
  for(const key of [legacyKey(today),summaryKey(today),participationKey(today)])hashes.set(key,new Map([['t2_alice','private'],['t2_bob','keep']]));
  hashes.set(summaryKey('2026-11-30'),new Map([['t2_alice','other-date']]));
  values.set(`dv:v1:claim:${today}:t2_alice`,'claimed');values.set('dv:v1:privacy-rate:t2_alice','cooldown');
  const scope=maintenanceScope(erase,today);
  await purgeAccountRange(redis,scope,today,now);await purgeAccountRange(redis,scope,today,now);
  for(const key of [legacyKey(today),summaryKey(today),participationKey(today)]){
    assert.equal(hashes.get(key).has('t2_alice'),false);assert.equal(hashes.get(key).get('t2_bob'),'keep');
  }
  assert.equal(hashes.get(summaryKey('2026-11-30')).get('t2_alice'),'other-date');
  assert.ok([...values.keys()].every(key=>!key.includes('t2_alice')||key===accountRevisionKey('t2_alice')));assert.ok(values.get(accountRevisionKey('t2_alice')));
});
test('failed moderator erasure reports failure and retains account data',async()=>{
  const {redis,hashes}=createMemoryRedis(),key=summaryKey(today);hashes.set(key,new Map([['t2_alice','private']]));redis.failCommit=true;
  assert.equal((await api(redis)('/internal/form/data-tools',erase)).status,500);
  assert.equal(hashes.get(key).get('t2_alice'),'private');assert.equal(redis.discarded,true);
});
test('moderator erasure invalidates a previously watched official finish',async()=>{
  const {redis,hashes}=createMemoryRedis();let release,entered;
  const paused=new Promise(resolve=>{release=resolve}),reached=new Promise(resolve=>{entered=resolve});
  redis.beforeCommit=async()=>{entered();await paused};
  const finish=api(redis,{getUser:()=> 't2_alice'})('/api/finish',{day:today,board:solve(challenge(today))});
  try{
    await reached;assert.equal((await api(redis)('/internal/form/data-tools',erase)).status,200);release();
    assert.equal((await finish).status,409);assert.equal(hashes.get(legacyKey(today))?.has('t2_alice'),undefined);
  }finally{release()}
});
