import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,evaluate} from '../public/engine.mjs';
import {starTargets,starsFor,shiftDay,ratingVersionFor,ratingValue,neighborLinks} from '../public/progression.mjs';
import {ratingWitnesses} from '../public/rating.mjs';

function verify(c){
  const target=starTargets(c,2);
  assert.ok(target.two<target.three);
  for(const [key,stars] of [['one',1],['two',2],['three',3]]){
    const board=target.witnesses[key];
    assert.ok(evaluate(c,board).complete,c.day);
    assert.equal(starsFor(c,board,2),stars,`${c.day}: ${key}`);
    assert.ok(neighborLinks(board)<=40);
  }
  assert.equal(ratingValue(c,target.witnesses.two,2),target.two);
  assert.equal(ratingValue(c,target.witnesses.three,2),target.three);
}
test('365 forthcoming days have three distinct achievable star tiers',()=>{
  for(let i=0;i<365;i++)verify(challenge(shiftDay('2026-12-02',i)));
  assert.equal(ratingVersionFor('2026-12-01'),1);assert.equal(ratingVersionFor('2026-12-02'),2);
});
test('all distinct configurations sampled over 100 years have three legal rating witnesses',()=>{
  const seen=new Set();
  for(let i=0;i<36525;i++){
    const c=challenge(shiftDay('2026-01-01',i)),key=JSON.stringify([c.base,c.goals,c.budget]);
    if(seen.has(key))continue;seen.add(key);verify(c);
  }
  assert.equal(seen.size,540);
});
test('links count orthogonal building pairs once and impossible ratings do not invent targets',()=>{
  const board=Array(25).fill('empty');board[0]='home';board[1]='farm';board[6]='tree';
  assert.equal(neighborLinks(board),2);board[4]='home';board[5]='farm';assert.equal(neighborLinks(board),4);
  const edge=Array(25).fill('empty');edge[4]='home';edge[5]='farm';assert.equal(neighborLinks(edge),0);
  const c=challenge('2026-12-02');assert.equal(ratingWitnesses({...c,budget:0}),null);
});
