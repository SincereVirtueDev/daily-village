import {randomUUID} from 'node:crypto';
import {acknowledged,ok,bit,count,expiry} from './transaction.mjs';
import {shiftDay} from '../../public/progression.mjs';
import {legacyKey,summaryKey,participationKey,revisionKey,accountRevisionKey,finishRateKeys} from './progress.mjs';

export const installationKey='dv:v2:installation';
export async function initializeInstallation(redis,day){
  await redis.set(installationKey,JSON.stringify({schema:2,initializedDay:day}),{nx:true});
}
const bad=message=>Object.assign(Error(message),{status:400});
export function maintenanceScope(input,today){
  if(!input||!['audit','erase','expire'].includes(input.action))throw bad('Choose a maintenance action.');
  const {startDay}=input,days=Number(input.days);
  if(typeof startDay!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(startDay)||!Number.isFinite(Date.parse(startDay))||new Date(startDay).toISOString().slice(0,10)!==startDay||startDay<'2005-01-01'||startDay>today)throw bad('Choose a valid past or current UTC date.');
  if(!['string','number'].includes(typeof input.days)||!Number.isInteger(days)||days<1||days>7||shiftDay(startDay,days-1)>today)throw bad('Choose one to seven dates ending no later than today.');
  if(input.action==='erase'&&(!/^t2_[a-z0-9]{1,32}$/.test(input.userId||'')||input.confirmation!==`ERASE ${input.userId}`))throw bad('Verify the account request and type ERASE followed by its t2_ ID.');
  if(input.action==='expire'&&input.confirmation!==`EXPIRE ${startDay} ${days}`)throw bad('Type EXPIRE followed by the start date and number of dates. Expired records may be removed.');
  return {...input,days,dates:Array.from({length:days},(_,i)=>shiftDay(startDay,i))};
}
function keysFor(day){
  return [[legacyKey(day),shiftDay(day,3)],[summaryKey(day),shiftDay(day,30)],[participationKey(day),shiftDay(day,1)]];
}
export async function auditRetention(redis,scope,now){
  const rows=await Promise.all(scope.dates.flatMap(day=>keysFor(day).map(async([key,cutoff])=>{
    const [fields,expires]=await Promise.all([redis.hLen(key),redis.expireTime(key)]);
    const expected=Date.parse(`${cutoff}T00:00:00Z`)/1000;
    return {key,fields,expires,expected,needsRepair:fields>0&&(expires<0||expires>expected)};
  })));
  return {rows,nonempty:rows.filter(r=>r.fields>0).length,needsRepair:rows.filter(r=>r.needsRepair).length,
    overdue:rows.filter(r=>r.fields>0&&r.expected<=now.getTime()/1000).length};
}
export async function repairRetention(redis,report,now){
  let changed=0;
  for(const row of report.rows)if(row.needsRepair){
    // Recheck under WATCH so a stale audit cannot extend a shorter deadline.
    const tx=await redis.watch(row.key);let multi=false,closed=false;
    try{
      const [fields,expires]=await Promise.all([redis.hLen(row.key),redis.expireTime(row.key)]);
      if(!fields||(expires>=0&&expires<=row.expected)){await tx.unwatch();closed=true;continue}
      await tx.multi();multi=true;
      const remaining=row.expected-now.getTime()/1000;
      const seconds=row.key.startsWith('dv:v2:participation:')?Math.ceil(remaining):Math.floor(remaining)-60;
      await tx.expire(row.key,Math.max(1,seconds));
      const result=await tx.exec();closed=true;
      if(!acknowledged(result,[expiry]))throw Object.assign(Error('Expiry changed during review. Some earlier rows may be repaired; audit again.'),{status:409});
      changed++;
    }finally{if(!closed){try{if(multi)await tx.discard();else await tx.unwatch()}catch{}}}
  }
  return changed;
}
export async function purgeAccountRange(redis,scope,today,now){
  // This is explicit full privacy erasure, including participation, not the
  // normal progress button. Process at most seven dates per transaction.
  const tx=await redis.watch(`dv:v1:claim:${today}:${scope.userId}`,accountRevisionKey(scope.userId),revisionKey);
  let multi=false,closed=false;
  try{
    await tx.multi();multi=true;
    await tx.set(accountRevisionKey(scope.userId),randomUUID(),{expiration:new Date(`${shiftDay(today,1)}T00:00:00Z`)});
    for(const day of scope.dates){
      for(const [key] of keysFor(day))await tx.hDel(key,[scope.userId]);
    }
    await tx.del(...scope.dates.map(day=>`dv:v1:claim:${day}:${scope.userId}`),`dv:v1:privacy-rate:${scope.userId}`,...finishRateKeys(scope.userId,now));
    const result=await tx.exec();closed=true;
    if(!acknowledged(result,[ok,...Array(scope.days*3).fill(bit),count]))throw Object.assign(Error('Account data changed. Review and retry the same range.'),{status:409});
  }finally{if(!closed){try{if(multi)await tx.discard();else await tx.unwatch()}catch{}}}
}
export function maintenanceForm(today){
  return {showForm:{name:'villageMaintenance',form:{title:'Daily Village privacy and retention',description:'Audit is read-only. Verify a privacy request before erasure. Expiry repair may remove old records. Repeat date ranges to cover all retained/historical dates.',fields:[
    {type:'select',name:'action',label:'Action',options:[{label:'Audit only',value:'audit'},{label:'Erase one verified account',value:'erase'},{label:'Repair absent/excessive expiry',value:'expire'}],defaultValue:['audit'],required:true},
    {type:'string',name:'startDay',label:'First UTC date (YYYY-MM-DD)',defaultValue:shiftDay(today,-6),required:true},
    {type:'string',name:'days',label:'Number of dates (1–7, no future dates)',defaultValue:'7',required:true},
    {type:'string',name:'userId',label:'Verified account t2_ ID (erase only)'},
    {type:'string',name:'confirmation',label:'For erase: ERASE t2_id. For expiry: EXPIRE YYYY-MM-DD N. Leave empty for audit.'},
  ]}}};
}
