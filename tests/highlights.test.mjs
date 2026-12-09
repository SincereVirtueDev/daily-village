import test from 'node:test';
import assert from 'node:assert/strict';
import {villageHighlights} from '../public/highlights.mjs';

test('village achievements reflect only completed boards and their conditions',()=>{
  const base=Array(25).fill('empty');base[0]='pond';base[12]='road';
  const challenge={base,budget:8,goals:{home:2,farm:1,tree:1}};
  const board=[...base];board[1]='farm';board[7]='home';board[11]='home';board[6]='tree';
  assert.deepEqual(villageHighlights(challenge,board),['Village builder','Bamboo neighbors','Careful builder']);
  assert.deepEqual(villageHighlights({...challenge,budget:7},board),['Village builder','Bamboo neighbors']);
  const oneNeighbor=[...board];oneNeighbor[6]='empty';oneNeighbor[10]='tree';
  assert.deepEqual(villageHighlights(challenge,oneNeighbor),['Village builder','Careful builder']);
  const incomplete=[...board];incomplete[1]='empty';
  assert.deepEqual(villageHighlights(challenge,incomplete),[]);
  assert.deepEqual(villageHighlights(challenge,[]),[]);
});
