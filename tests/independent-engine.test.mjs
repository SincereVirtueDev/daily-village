import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,solve,evaluate} from '../public/engine.mjs';
import {starTargets} from '../public/progression.mjs';
import {inspectVillage} from './fixtures/independent-rules.mjs';

test('independent rules oracle validates every solver and rating witness across 365 dates',()=>{
  for(let i=0;i<365;i++){
    const day=new Date(Date.UTC(2026,11,2+i)).toISOString().slice(0,10),puzzle=challenge(day),snapshot=structuredClone(puzzle);
    const boards=[solve(puzzle),...Object.values(starTargets(puzzle,2).witnesses)];
    for(const board of boards){
      const actual=inspectVillage(puzzle,board),implementation=evaluate(puzzle,board);
      assert.equal(actual.complete,true,day);assert.equal(implementation.score,actual.points,day);
      assert.equal(implementation.cost,actual.spent);assert.equal(implementation.remaining,actual.left);assert.deepEqual(implementation.ready,actual.ready);
    }
    const target=starTargets(puzzle,2),ratings=Object.values(target.witnesses).map(b=>{const v=inspectVillage(puzzle,b);return v.points*64+v.links});
    assert.ok(ratings[0]<target.two);assert.equal(ratings[1],target.two);assert.equal(ratings[2],target.three);
    assert.deepEqual(puzzle,snapshot);assert.deepEqual(challenge(day),snapshot);
  }
});
test('independent oracle rejects broken fixed terrain, overspending and unready villages',()=>{
  const puzzle=challenge('2026-12-02'),board=solve(puzzle),fixed=puzzle.base.findIndex(t=>t!=='empty');
  assert.equal(inspectVillage(puzzle,puzzle.base).complete,false);
  const changed=[...board];changed[fixed]='empty';assert.throws(()=>inspectVillage(puzzle,changed),/Terrain changed/);
  assert.throws(()=>inspectVillage({...puzzle,budget:0},board),/Budget exceeded/);
});
