import {evaluate,neighbors,TILES} from './engine.mjs';

// Historical days and saved version-1 results retain their original rating.
export const RATING_V2_DAY='2026-12-02';
export const ratingVersionFor=day=>day>=RATING_V2_DAY?2:1;
const buildings=new Set(['home','farm','tree']);
export function neighborLinks(board){
  let links=0;
  for(let i=0;i<25;i++)if(buildings.has(board[i]))
    for(const j of neighbors(i))if(j>i&&buildings.has(board[j]))links++;
  return links;
}
// A 5x5 grid has only 40 edges, so a point always outweighs all link ties.
export function ratingValue(c,board,version=ratingVersionFor(c.day)){
  const value=evaluate(c,board);
  return version===2?value.score*64+neighborLinks(board):value.score;
}
function* choose(items,count,start=0,picked=[]){
  if(!count){yield picked;return}
  for(let i=start;i<=items.length-count;i++)yield*choose(items,count-1,i+1,[...picked,items[i]]);
}
// Find three attainable rating levels; these are benchmarks, not optimal scores.
// Like the original solver, search only original-road homes and at most one well.
export function ratingWitnesses(c){
  const open=c.base.flatMap((tile,i)=>tile==='empty'?[i]:[]);
  const homes=open.filter(i=>neighbors(i).some(j=>c.base[j]==='road'));
  const minimum=Object.entries(c.goals).reduce((sum,[tile,count])=>sum+TILES[tile].cost*count,0);
  const found=new Map();let visited=0;
  if(minimum>c.budget)return null;
  for(const hs of choose(homes,c.goals.home)){
    const available=open.filter(i=>!hs.includes(i));
    const trees=available.filter(i=>neighbors(i).some(j=>hs.includes(j)));
    for(const ts of choose(trees,c.goals.tree)){
      const remaining=available.filter(i=>!ts.includes(i));
      for(const well of minimum+2<=c.budget?[null,...remaining]:[null]){
        const fields=remaining.filter(i=>i!==well&&neighbors(i).some(j=>c.base[j]==='pond'||j===well));
        for(const fs of choose(fields,c.goals.farm)){
          if(++visited>20000)return null;
          const board=[...c.base];
          for(const i of hs)board[i]='home';for(const i of ts)board[i]='tree';for(const i of fs)board[i]='farm';
          if(well!==null)board[well]='well';
          const value=evaluate(c,board);if(!value.complete)continue;
          const rating=ratingValue(c,board,2);
          if(!found.has(rating))found.set(rating,{rating,board});
          if(found.size===3)return [...found.values()].sort((a,b)=>a.rating-b.rating);
        }
      }
    }
  }
  return null;
}
