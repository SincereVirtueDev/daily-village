import {randomUUID} from 'node:crypto';
import {shiftDay,weekStart,progressSummary,resultSummary,ratingVersionFor,validateSavedResult} from '../../public/progression.mjs';
import {challenge,utcDay} from '../../public/engine.mjs';
import {acknowledged,acknowledgeFinish,ok,bit,count,expiry} from './transaction.mjs';

export const summaryKey=day=>`dv:v1:progress:${day}`;
export const legacyKey=day=>`dv:result:${day}`;
const claimKey=(day,user)=>`dv:v1:claim:${day}:${user}`;
export const participationKey=day=>`dv:v2:participation:${day}`;
export const participationTtl=(day,now)=>Math.max(1,Math.ceil((Date.parse(`${shiftDay(day,1)}T00:00:00Z`)-now.getTime())/1000));
export async function hasParticipation(redis,day,user){
  if(await redis.hGet(participationKey(day),user)||await redis.get(claimKey(day,user)))return true;
  const summary=await redis.hGet(summaryKey(day),user);return summary!==null&&summary!==undefined;
}
// Read/watch the old installation revision during a rolling upgrade, but never
// change it for a new erasure: another account must not cancel this request.
export const revisionKey='dv:v1:deletion-revision';
export const accountRevisionKey=user=>`dv:v3:deletion-revision:${user}`;
export async function observeRevision(redis,user){
  const [legacy,account]=await Promise.all([redis.get(revisionKey),redis.get(accountRevisionKey(user))]);
  return {legacy:legacy??null,account:account??null};
}
const changed=()=>Object.assign(Error('Your saved results changed. Reload before submitting.'),{status:409});
async function requireRevision(redis,user,revision){
  const current=await observeRevision(redis,user);
  if(current.legacy!==revision.legacy||current.account!==revision.account)throw changed();
}
function requireDay(day,getNow){
  // An aborted transaction may retry only on its captured day. This also
  // prevents an expiring midnight revision from becoming an ABA reset.
  if(utcDay(getNow())!==day)throw Object.assign(Error('The daily challenge changed. Reload to play today.'),{status:409});
}
export function readOfficialResult(raw,day){
  if(raw===null||raw===undefined)return null;
  try{
    const stored=JSON.parse(raw),result=validateSavedResult(challenge(day),stored);
    if(result){
      // Keep the historical API shape as well as the retained Redis bytes.
      if(!Object.hasOwn(stored,'ratingVersion'))delete result.ratingVersion;
      return result;
    }
  }catch{}
  throw Object.assign(Error('Your saved village is from a different puzzle. You can delete your saved result.'),{status:409,code:'INVALID_SAVED_RESULT'});
}
// The SDK exposes relative expiry for hashes. Leave a minute for transaction
// queueing/clock granularity instead of claiming an exact absolute expiry.
export const summaryTtl=(day,now)=>Math.max(1,Math.floor((Date.parse(`${shiftDay(day,30)}T00:00:00Z`)-now.getTime())/1000)-60);
const epochSeconds=date=>Math.floor(date.getTime()/1000);
const dayDeadline=(day,days)=>Date.parse(`${shiftDay(day,days)}T00:00:00Z`)/1000;
function withinExpiry(value,now,deadline){
  if(!count(value))return false;
  const seconds=Number(value);
  if(seconds<=0)return false;
  // The SDK describes Unix seconds; the Devvit guide also shows remaining seconds.
  return seconds<=deadline-now||(seconds>now&&seconds<=deadline);
}
export async function saveOfficial(redis,day,user,board,revision,now,getNow=()=>now){
  for(let attempt=0;attempt<4;attempt++){
    requireDay(day,getNow);
    const tx=await redis.watch(claimKey(day,user),accountRevisionKey(user),revisionKey);
    let multi=false,closed=false;
    try{
      await requireRevision(redis,user,revision);
      const previous=await redis.hGet(legacyKey(day),user);
      if(!previous&&await hasParticipation(redis,day,user))throw Object.assign(Error('Today’s result was deleted. Official play returns at 00:00 UTC; practice is available.'),{status:409});
      const existing=readOfficialResult(previous,day);
      const version=existing?(existing.ratingVersion??1):ratingVersionFor(day);
      const saved=existing||{board,score:resultSummary(day,board,version).score,ratingVersion:version};
      const summary={...resultSummary(day,saved.board,version),public:false,village:randomUUID().replaceAll('-','').slice(0,12)};
      // Legacy results remain authoritative and private; never rewrite their fields.
      if(summary.score!==saved.score)throw Object.assign(Error('Your saved village is from a different puzzle. You can delete your saved result.'),{status:409});
      const storedSummary=parseSummary(await redis.hGet(summaryKey(day),user));
      if(previous&&storedSummary){
        const canonical=resultSummary(day,saved.board,version);
        if(storedSummary.score!==canonical.score||storedSummary.stars!==canonical.stars||(storedSummary.ratingVersion??1)!==version||JSON.stringify([...storedSummary.awards].sort())!==JSON.stringify([...canonical.awards].sort()))throw unavailable();
        await tx.unwatch();closed=true;return {...saved,ratingVersion:version};
      }
      requireDay(day,getNow);
      const claim=claimKey(day,user),legacy=legacyKey(day),progress=summaryKey(day),participation=participationKey(day);
      const legacyValue=JSON.stringify(saved),summaryValue=JSON.stringify(summary);
      const participationSeconds=participationTtl(day,now);
      await tx.multi();multi=true;
      await tx.set(claim,'1',{expiration:new Date(`${shiftDay(day,1)}T00:00:00Z`)});
      await tx.hSetNX(legacy,user,legacyValue);
      await tx.expire(legacy,48*3600);
      await tx.hSetNX(progress,user,summaryValue);
      await tx.expire(progress,summaryTtl(day,now));
      await tx.hSetNX(participation,user,'1');
      await tx.expire(participation,participationSeconds);
      const result=await tx.exec();closed=true;
      const confirmed=await acknowledgeFinish(result,[ok,bit,expiry,bit,expiry,bit,expiry],'result',async()=>{
        const [claimValue,boardValue,progressValue,playedValue,...expires]=await Promise.all([
          redis.get(claim),redis.hGet(legacy,user),redis.hGet(progress,user),redis.hGet(participation,user),
          ...[claim,legacy,progress,participation].map(key=>redis.expireTime(key)),
        ]);
        await requireRevision(redis,user,revision);
        const current=epochSeconds(getNow()),reset=dayDeadline(day,1);
        // The participation hash has a relative TTL starting when Redis
        // executes the transaction. The claim itself has an absolute cutoff.
        const deadlines=[reset,current+48*3600,dayDeadline(day,30),current+participationSeconds];
        return claimValue==='1'&&boardValue===(previous??legacyValue)&&progressValue===summaryValue&&playedValue==='1'&&
          expires.every((value,i)=>withinExpiry(value,current,deadlines[i]));
      });
      if(confirmed)return {...saved,ratingVersion:version};
    }finally{if(!closed){try{if(multi)await tx.discard();else await tx.unwatch()}catch{}}}
  }
  throw Object.assign(Error('Results are busy. Please try again.'),{status:409});
}
export async function eraseProgress(redis,user,getNow=()=>new Date()){
 for(let attempt=0;attempt<4;attempt++){
  const now=getNow(),day=utcDay(now);
  const tx=await redis.watch(claimKey(day,user),accountRevisionKey(user),revisionKey);
  let multi=false,closed=false;
  try{
    const legacy=await redis.hGet(legacyKey(day),user),summary=await redis.hGet(summaryKey(day),user);
    // Existence, not truthiness: even an empty/corrupt retained field must not
    // become a route around the first-result lock when its content is erased.
    const participated=(legacy!==null&&legacy!==undefined)||(summary!==null&&summary!==undefined)||await hasParticipation(redis,day,user);
    if(utcDay(getNow())!==day)continue;
    await tx.multi();multi=true;
    await tx.set(accountRevisionKey(user),randomUUID(),{expiration:new Date(`${shiftDay(day,1)}T00:00:00Z`)});
    for(let i=0;i<30;i++)await tx.hDel(summaryKey(shiftDay(day,-i)),[user]);
    for(let i=0;i<4;i++){
      await tx.hDel(legacyKey(shiftDay(day,-i)),[user]);
    }
    await tx.del(...Array.from({length:4},(_,i)=>claimKey(shiftDay(day,-i),user)),`dv:v1:privacy-rate:${user}`,...finishRateKeys(user,now));
    if(participated){
      await tx.hSetNX(participationKey(day),user,'1');
      await tx.expire(participationKey(day),participationTtl(day,now));
    }
    const response=await tx.exec();closed=true;
    // A transaction committed for yesterday may have missed a new-day result.
    // Confirm success only after covering the date current at acknowledgement.
    if(acknowledged(response,[ok,...Array(34).fill(bit),count,...(participated?[bit,expiry]:[])])&&utcDay(getNow())===day)return participated;
  }finally{if(!closed){try{if(multi)await tx.discard();else await tx.unwatch()}catch{}}}
 }
 throw Object.assign(Error('Results are busy. Please try again.'),{status:409});
}
const unavailable=()=>Object.assign(Error('Saved progress is temporarily unavailable. Please try again or contact the moderators.'),{status:503});
const awardNames=new Set(['Village builder','Bamboo neighbors','Careful builder']);
function parseSummary(raw){
  if(raw===null||raw===undefined)return null;
  try{
    const r=JSON.parse(raw);
    if(!r||typeof r!=='object'||Array.isArray(r)||r.schema!==1||!Number.isSafeInteger(r.score)||r.score<0||r.score>1000||![1,2,3].includes(r.stars)||
      ![1,2].includes(r.ratingVersion??1)||!Array.isArray(r.awards)||r.awards.length>3||new Set(r.awards).size!==r.awards.length||
      !r.awards.every(a=>typeof a==='string'&&awardNames.has(a))||!r.awards.includes('Village builder')||typeof r.public!=='boolean'||typeof r.village!=='string'||!/^[a-f0-9]{12}$/.test(r.village))throw unavailable();
    // Project known versioned fields. Corrupt extra properties must never
    // override the internal identity used to compute a player's rank.
    return {schema:1,score:r.score,stars:r.stars,...(r.ratingVersion===undefined?{}:{ratingVersion:r.ratingVersion}),awards:[...r.awards],public:r.public,village:r.village};
  }catch{throw unavailable()}
}
export async function personalProgress(redis,day,user){
  if(!user)return {authenticated:false,records:{},...progressSummary({},day)};
  const days=Array.from({length:30},(_,i)=>shiftDay(day,-i));
  const rows=await Promise.all(days.map(d=>redis.hGet(summaryKey(d),user)));
  const records={};rows.forEach((raw,i)=>{const record=parseSummary(raw);if(record)records[days[i]]=record});
  return {authenticated:true,records,...progressSummary(records,day)};
}
export async function setVisibility(redis,day,user,visible,now=new Date(),revision,getNow=()=>now){
  revision??=await observeRevision(redis,user);
  const rateKey=`dv:v1:privacy-rate:${user}`;
  for(let attempt=0;attempt<4;attempt++){
    requireDay(day,getNow);
    const tx=await redis.watch(summaryKey(day),accountRevisionKey(user),revisionKey,rateKey);let multi=false,closed=false;
    try{
      await requireRevision(redis,user,revision);
      const raw=await redis.hGet(summaryKey(day),user),record=parseSummary(raw);
      if(!record)throw Object.assign(Error('Complete the official daily village first.'),{status:409});
      if(visible&&await redis.get(rateKey))throw Object.assign(Error('Please wait a moment before trying again.'),{status:429});
      requireDay(day,getNow);
      await tx.multi();multi=true;
      // Readers project the known schema, but an explicit visibility change
      // must preserve any retained extension fields rather than migrating data.
      await tx.hSet(summaryKey(day),{[user]:JSON.stringify({...JSON.parse(raw),public:visible})});
      if(visible)await tx.set(rateKey,'1',{expiration:new Date(now.getTime()+2000)});
      const result=await tx.exec();closed=true;
      if(acknowledged(result,visible?[bit,ok]:[bit]))return;
    }finally{if(!closed){try{if(multi)await tx.discard();else await tx.unwatch()}catch{}}}
  }
  throw Object.assign(Error('Results are busy. Please try again.'),{status:409});
}
// Bounded for the current controlled test community. Fail closed above the cap.
async function dailyRows(redis,day){
  if(await redis.hLen(summaryKey(day))>1000)throw Object.assign(Error('Rankings are temporarily unavailable.'),{status:503});
  const all=await redis.hGetAll(summaryKey(day));
  if(Object.keys(all).length>1000)throw Object.assign(Error('Rankings are temporarily unavailable.'),{status:503});
  return Object.entries(all).flatMap(([user,raw])=>{const r=parseSummary(raw);return r?.public?[{user,...r}]:[]});
}
function rank(rows,user){
  rows.sort((a,b)=>b.score-a.score||a.village.localeCompare(b.village));
  let position=0,previous;
  const ranked=rows.map((r,i)=>{if(r.score!==previous)position=i+1;previous=r.score;return {rank:position,village:r.village,score:r.score}});
  const mine=rows.findIndex(r=>r.user===user);
  return {entries:ranked.slice(0,20),players:rows.length,myRank:mine<0?null:ranked[mine].rank};
}
export async function communityProgress(redis,day,user){
  const start=weekStart(day),days=Array.from({length:(Date.parse(day)-Date.parse(start))/86400000+1},(_,i)=>shiftDay(start,i));
  const rows=await Promise.all(days.map(d=>dailyRows(redis,d))),today=rows.at(-1),weekly=new Map();
  for(const list of rows)for(const r of list){const previous=weekly.get(r.user);weekly.set(r.user,{user:r.user,village:previous?.village||r.village,score:(previous?.score||0)+r.score})}
  const count=today.length,target=[5,10,25,50,100,250,500,1000].find(n=>n>count)||Math.ceil((count+1)/1000)*1000;
  return {day,week:start,daily:rank(today,user),weekly:rank([...weekly.values()],user),community:{completions:count,points:today.reduce((n,r)=>n+r.score,0),target}};
}

const minute=now=>Math.floor(now.getTime()/60000);
export const finishRateKeys=(user,now)=>[minute(now),minute(now)-1].map(window=>`dv:v3:finish-rate:${window}:${user}`);
export async function limitFinish(redis,day,user,revision,now,getNow=()=>now){
  // Completed retries remain idempotent even after the unfinished-attempt quota.
  const previous=await redis.hGet(legacyKey(day),user);if(previous!==undefined&&previous!==null)return;
  const key=finishRateKeys(user,now)[0],remaining=Math.max(1,60-Math.floor(now.getTime()/1000)%60);
  for(let attempt=0;attempt<4;attempt++){
    requireDay(day,getNow);
    const tx=await redis.watch(accountRevisionKey(user),revisionKey);let multi=false,closed=false;
    try{
      await requireRevision(redis,user,revision);requireDay(day,getNow);
      await tx.multi();multi=true;await tx.incrBy(key,1);await tx.expire(key,remaining);
      const result=await tx.exec();closed=true;
      const positiveCount=value=>count(value)&&Number(value)>0;
      const confirmed=await acknowledgeFinish(result,[positiveCount,expiry],'quota',async()=>{
        // A single 1 could be EXPIRE with the INCR reply omitted. Require the
        // count to have a fixed position or to exceed EXPIRE's possible result.
        if(!positiveCount(result[0])||(result.length===1&&Number(result[0])===1))return false;
        const expires=await redis.expireTime(key),current=epochSeconds(getNow());
        return withinExpiry(expires,current,current+remaining);
      });
      if(confirmed){
        if(Number(result[0])>60)throw Object.assign(Error('Too many submissions. Wait a minute and try again.'),{status:429,retryAfter:remaining});
        return;
      }
    }finally{if(!closed){try{if(multi)await tx.discard();else await tx.unwatch()}catch{}}}
  }
  throw Object.assign(Error('Results are busy. Please try again.'),{status:409});
}
