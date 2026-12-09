import test from 'node:test';import assert from 'node:assert/strict';import {challenge,evaluate,sampleSolution,neighbors,shareText,solve} from '../public/engine.mjs';
const c=challenge('2026-11-30');
test('same day identical',()=>assert.deepEqual(c,challenge(c.day)));
test('different day changes terrain',()=>assert.notDeepEqual(c.base,challenge('2026-12-01').base));
test('empty board incomplete',()=>assert.equal(evaluate(c,c.base).complete,false));
test('fixed terrain tampering rejected',()=>{const b=[...c.base];b[b.indexOf('pond')]='home';assert.equal(evaluate(c,b).valid,false)});
test('budget enforced',()=>assert.equal(evaluate(c,c.base.map(t=>t==='empty'?'home':t)).valid,false));
test('unknown tile rejected',()=>{const b=[...c.base];b[b.indexOf('empty')]='constructor';assert.equal(evaluate(c,b).valid,false)});
test('invalid shape rejected',()=>assert.equal(evaluate(c,[]).valid,false));
test('grid has no wraparound',()=>assert.deepEqual(neighbors(4),[3,9]));
test('share text includes score without the solution',()=>{const b=sampleSolution(c);const s=shareText(c.day,b,evaluate(c,b).score);assert.equal(s.split('\n').length,4);assert.match(s,/village points/);assert.doesNotMatch(s,/🏠|🟫|🌊/)});
test('invalid calendar date rejected',()=>assert.throws(()=>challenge('2026-02-31')));
test('unconnected home flagged',()=>{const b=[...c.base];const i=b.findIndex((t,i)=>t==='empty'&&!neighbors(i).some(j=>b[j]==='road'));b[i]='home';assert.ok(evaluate(c,b).issues.some(x=>x.i===i))});

test('solver finds legal boards for 365 days',()=>{for(let n=0;n<365;n++){const d=new Date(Date.UTC(2026,0,1+n));const c=challenge(d.toISOString().slice(0,10));const board=solve(c);assert.ok(board,c.day);assert.equal(evaluate(c,board).complete,true,c.day)}});
test('solver does not claim a solution when the budget is impossible',()=>{assert.equal(solve({...c,budget:0}),null)});

test('daily generation includes varied goals and map shapes',()=>{const maps=new Set(), goals=new Set(), tiers=new Set();for(let n=0;n<365;n++){const c=challenge(new Date(Date.UTC(2026,0,1+n)).toISOString().slice(0,10));maps.add(c.base.join(','));goals.add(JSON.stringify(c.goals));tiers.add(c.difficulty)}assert.ok(maps.size>=16);assert.equal(goals.size,3);assert.equal(tiers.size,3)});

test('score reflects valid buildings and house-tree adjacency',()=>{
  const base=Array(25).fill('empty');base[0]='pond';base[10]='road';
  const c={base,budget:5,goals:{home:1,farm:1,tree:1}};
  const board=[...base];board[1]='farm';board[5]='home';board[6]='tree';
  assert.deepEqual((({complete,score,cost,remaining})=>({complete,score,cost,remaining}))(evaluate(c,board)),{complete:true,score:16,cost:5,remaining:0});
});

test('weekly resource pressure follows a predictable UTC progression',()=>{
  assert.equal(challenge('2026-11-30').difficulty,'Generous'); // Monday
  assert.equal(challenge('2026-12-02').difficulty,'Balanced'); // Wednesday
  assert.equal(challenge('2026-12-05').difficulty,'Tight'); // Saturday
});
test('the sampled ten-year set of distinct challenges has solver witnesses',()=>{
  const seen=new Set();
  for(let n=0;n<3653;n++){
    const c=challenge(new Date(Date.UTC(2026,0,1+n)).toISOString().slice(0,10));
    const key=JSON.stringify([c.base,c.goals,c.budget]);if(seen.has(key))continue;seen.add(key);
    const board=solve(c);assert.ok(board,c.day);assert.equal(evaluate(c,board).complete,true,c.day);
  }
  assert.ok(seen.size>=400);
});
test('practice and local mock shares identify their mode without exposing a layout',()=>{
  const board=sampleSolution(c),score=evaluate(c,board).score;
  assert.match(shareText(c.day,board,score,'practice'),/Practice/);
  assert.match(shareText(c.day,board,score,'mock'),/Local mock/);
  assert.doesNotMatch(shareText(c.day,board,score,'practice'),/🏠|🟫|🌊/);
});
