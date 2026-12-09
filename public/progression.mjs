import {challenge,evaluate,solve,utcDay} from './engine.mjs';
import {villageHighlights} from './highlights.mjs';
import {ratingVersionFor,ratingValue,ratingWitnesses} from './rating.mjs';
export {ratingVersionFor,ratingValue,neighborLinks} from './rating.mjs';

export const shiftDay=(day,offset)=>utcDay(new Date(Date.parse(`${day}T00:00:00Z`)+offset*86400000));
export function weekStart(day){return shiftDay(day,-((new Date(`${day}T00:00:00Z`).getUTCDay()+6)%7))}
const targets=new Map();
function freezeTargets(value){
  for(const child of Object.values(value))if(child&&typeof child==='object')freezeTargets(child);
  return Object.freeze(value);
}
// A reproducible, reachable benchmark, not a claim about the optimal score.
export function starTargets(c,version=ratingVersionFor(c.day)){
  if(![1,2].includes(version))throw Error('Invalid rating version');
  const key=JSON.stringify([c.day,version,c.base,c.goals,c.budget]);
  if(targets.has(key))return targets.get(key);
  if(version===2){
    const witnesses=ratingWitnesses(c);
    if(!witnesses)throw Error('No three-tier rating witnesses');
    const result={version:2,two:witnesses[1].rating,three:witnesses[2].rating,
      witness:witnesses[2].board,witnesses:{one:witnesses[0].board,two:witnesses[1].board,three:witnesses[2].board}};
    if(targets.size>=64)targets.delete(targets.keys().next().value);
    targets.set(key,freezeTargets(result));return result;
  }
  let board=solve(c);
  if(!board)throw Error('No rating witness');
  const two=evaluate(c,board).score;
  let best=two;
  for(let round=0;round<2;round++){
    let improved=false;
    for(let i=0;i<25;i++)for(let j=i+1;j<25;j++){
      if(c.base[i]!=='empty'||c.base[j]!=='empty'||board[i]===board[j])continue;
      const next=[...board];[next[i],next[j]]=[next[j],next[i]];
      const v=evaluate(c,next);
      if(v.complete&&v.score>best){board=next;best=v.score;improved=true}
    }
    if(!improved)break;
  }
  const result={version:1,two,three:best,witness:[...board]};
  if(targets.size>=64)targets.delete(targets.keys().next().value);
  targets.set(key,freezeTargets(result));return result;
}
export function starsFor(c,board,version=ratingVersionFor(c.day)){
  const v=evaluate(c,board);if(!v.valid||!v.complete)return 0;
  const target=starTargets(c,version),value=ratingValue(c,board,version);return value>=target.three?3:value>=target.two?2:1;
}
// Read old and new completed results through the same board/score rules.
// Missing versions are historical v1; callers may specify a known API version.
export function validateSavedResult(c,result,fallbackVersion=1){
  if(!result||typeof result!=='object'||Array.isArray(result))return null;
  const version=result.ratingVersion??fallbackVersion;
  if(![1,2].includes(version))return null;
  const value=evaluate(c,result.board);
  if(!value.valid||!value.complete||!Number.isSafeInteger(result.score)||result.score!==value.score)return null;
  return {board:[...result.board],score:value.score,ratingVersion:version};
}
export function progressSummary(records,today){
  const dates=Object.keys(records).filter(day=>day<=today&&day>=shiftDay(today,-29)).sort();
  let streak=0,cursor=records[today]?today:shiftDay(today,-1);
  while(records[cursor]&&streak<30){streak++;cursor=shiftDay(cursor,-1)}
  return {days:dates.length,streak,best:dates.length?Math.max(...dates.map(day=>records[day].score)):null,
    awards:[...new Set(dates.flatMap(day=>records[day].awards||[]))],
    calendar:dates.map(day=>({day,score:records[day].score,stars:records[day].stars}))};
}
export function resultSummary(day,board,version=ratingVersionFor(day)){
  const c=challenge(day),v=evaluate(c,board);
  if(!v.valid||!v.complete)throw Error('Invalid saved board');
  return {schema:1,score:v.score,stars:starsFor(c,board,version),ratingVersion:version,awards:villageHighlights(c,board)};
}
