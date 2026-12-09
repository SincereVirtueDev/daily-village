export const SIZE=5;
export const TILES={home:{name:'House',icon:'🏠',cost:2},farm:{name:'Rice field',icon:'🌾',cost:2},tree:{name:'Bamboo',icon:'🌳',cost:1},well:{name:'Well',icon:'💧',cost:2},road:{name:'Path',icon:'🟫',cost:1}};
export const ICONS={empty:'',pond:'🌊',rock:'🪨',...Object.fromEntries(Object.entries(TILES).map(([k,v])=>[k,v.icon]))};
export const utcDay=(date=new Date())=>date.toISOString().slice(0,10);
export function neighbors(i){if(!Number.isInteger(i)||i<0||i>=SIZE*SIZE)return [];const x=i%5,y=Math.floor(i/5);return [x>0?i-1:-1,x<4?i+1:-1,y>0?i-5:-1,y<4?i+5:-1].filter(n=>n>=0)}
function transform(i,n){let x=i%5,y=Math.floor(i/5);if(n>=4)x=4-x;for(let k=0;k<n%4;k++)[x,y]=[4-y,x];return y*5+x}
const MAPS = [
  {road:[10,11,12,13,14], pond:[0,24], rock:[2,21]},
  {road:[6,7,8,13,18], pond:[0,24], rock:[3,21]},
  {road:[10,11,12,7,2], pond:[4,20], rock:[8,16]},
  {road:[1,6,11,16,21], pond:[4,24], rock:[2,18]},
  {road:[10,11,12,13,14], pond:[0,24], rock:[3,20]},
  {road:[5,6,7,8,9], pond:[15,24], rock:[0,22]},
  {road:[11,12,13,8,3], pond:[0,24], rock:[1,18]},
  {road:[5,6,7,12,17], pond:[0,24], rock:[4,21]},
];
const GOALS = [{home:3,farm:3,tree:2}, {home:3,farm:2,tree:3}, {home:2,farm:3,tree:3}];
export function challenge(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || utcDay(new Date(day)) !== day) throw Error('Invalid day');
  const serial = Math.floor(Date.parse(day) / 86400000);
  let seed = Math.imul(serial, 2654435761) >>> 0;
  const rng = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed >>> 16; };
  const rotation = rng() % 8, map = MAPS[rng() % MAPS.length], goals = GOALS[rng() % GOALS.length];
  // More breathing room early in the UTC week, tighter resources at the weekend.
  rng();
  const tier = [0,2,2,1,1,1,0][new Date(`${day}T00:00:00Z`).getUTCDay()];
  const base = Array(25).fill('empty');
  for (const [tile, positions] of Object.entries(map)) for (const i of positions) base[transform(i, rotation)] = tile;
  const minimum = goals.home * TILES.home.cost + goals.farm * TILES.farm.cost + goals.tree * TILES.tree.cost;
  return {day, base, budget:minimum + tier, goals:{...goals}, season:['Morning harvest','Bamboo breeze','Golden afternoon'][rng() % 3], difficulty:['Tight','Balanced','Generous'][tier], transform:rotation};
}
export function evaluate(c,board){if(!Array.isArray(board)||board.length!==25)return {valid:false,reason:'Board must contain 25 tiles'};let cost=0;const count={home:0,farm:0,tree:0,well:0,road:0};for(let i=0;i<25;i++){const t=board[i];if(c.base[i]!=='empty'){if(t!==c.base[i])return {valid:false,reason:'Fixed terrain cannot change'};continue}if(t==='empty')continue;if(typeof t!=='string'||!Object.hasOwn(TILES,t))return {valid:false,reason:'Unknown tile'};cost+=TILES[t].cost;count[t]++}if(cost>c.budget)return {valid:false,reason:'Not enough resources'};const connected=new Set(c.base.flatMap((t,i)=>t==='road'?[i]:[]));for(const i of connected)for(const j of neighbors(i))if(board[j]==='road')connected.add(j);let score=0;const issues=[];let ready={home:0,farm:0,tree:0};for(let i=0;i<25;i++){const t=board[i],adj=neighbors(i);if(t==='home'){if(adj.some(j=>connected.has(j))){ready.home++;score+=6+adj.filter(j=>board[j]==='tree').length*2}else issues.push({i,message:'House needs a connected path'})}if(t==='farm'){if(adj.some(j=>['pond','well'].includes(board[j]))){ready.farm++;score+=5}else issues.push({i,message:'Rice needs adjacent water'})}if(t==='tree'){if(adj.some(j=>board[j]==='home')){ready.tree++;score+=3}else issues.push({i,message:'Bamboo needs an adjacent house'})}}const complete=Object.entries(c.goals).every(([k,v])=>ready[k]>=v)&&issues.length===0;return {valid:true,complete,score,cost,remaining:c.budget-cost,count,ready,issues}}
// Canonical edit operation: readiness issues are repairable, structural/budget
// violations are rejected, and identical placements never consume an undo step.
// Neither the challenge nor the supplied board is mutated.
export function applyMove(c,board,index,tile){
  const current=evaluate(c,board);
  if(!current.valid)return current;
  if(!Number.isInteger(index)||index<0||index>=SIZE*SIZE)return {valid:false,reason:'Invalid plot'};
  if(c.base[index]!=='empty')return {valid:false,reason:'Fixed terrain cannot change'};
  const nextTile=tile==='erase'?'empty':tile;
  if(nextTile!=='empty'&&(typeof nextTile!=='string'||!Object.hasOwn(TILES,nextTile)))return {valid:false,reason:'Unknown tile'};
  const next=[...board];next[index]=nextTile;
  const value=evaluate(c,next);
  return value.valid?{...value,changed:nextTile!==board[index],board:next}:value;
}
export function sampleSolution(c){return solve(c)}
export function shareText(day,board,score,mode='daily'){return `Daily Village • ${day}${mode==='practice'?' · Practice':mode==='mock'?' · Local mock':''}\n${score} village points\n🌾 Village complete!\nOne village. One puzzle. Every day.`}

// Finds a legal witness in a deliberately bounded search space: houses touch the
// original road, fields touch ponds or at most one new well, and no paths are
// added. A null result means this search found no witness, not that the puzzle
// is unsolvable in the full game.
export function solve(c) {
  if (Object.entries(c.goals).reduce((sum, [tile, count]) => sum + TILES[tile].cost * count, 0) > c.budget) return null;
  const open = c.base.flatMap((tile, i) => tile === 'empty' ? [i] : []);
  const choose = function* (items, count, start = 0, picked = []) {
    if (count === 0) { yield picked; return; }
    for (let i = start; i <= items.length - count; i++) {
      yield* choose(items, count - 1, i + 1, [...picked, items[i]]);
    }
  };
  const homes = open.filter(i => neighbors(i).some(j => c.base[j] === 'road'));
  for (const hs of choose(homes, c.goals.home)) {
    const available = open.filter(i => !hs.includes(i));
    const trees = available.filter(i => neighbors(i).some(j => hs.includes(j)));
    for (const ts of choose(trees, c.goals.tree)) {
      const remaining = available.filter(i => !ts.includes(i));
      for (const well of [null, ...remaining]) {
        const fields = remaining.filter(i => i !== well && neighbors(i).some(j => c.base[j] === 'pond' || j === well));
        for (const fs of choose(fields, c.goals.farm)) {
          const board = [...c.base];
          for (const i of hs) board[i] = 'home';
          for (const i of ts) board[i] = 'tree';
          for (const i of fs) board[i] = 'farm';
          if (well !== null) board[well] = 'well';
          if (evaluate(c, board).complete) return board;
        }
      }
    }
  }
  return null;
}
