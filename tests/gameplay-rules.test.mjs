import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as rules from '../public/engine.mjs';
import {starTargets,starsFor,ratingValue} from '../public/progression.mjs';

const {challenge,evaluate,neighbors,solve}=rules;
function fixture(budget=30){
  const base=Array(25).fill('empty');base[0]='pond';base[10]='road';
  return {day:'2026-12-02',base,budget,goals:{home:1,farm:1,tree:1}};
}
function boardAt(c,tiles){const board=[...c.base];for(const [index,tile] of Object.entries(tiles))board[index]=tile;return board}

test('invalid neighbor coordinates have no neighbors',()=>{
  for(const index of [-1,25,100,1.5,NaN,Infinity,'1',null,undefined])assert.deepEqual(neighbors(index),[],String(index));
  for(let i=0;i<25;i++)for(const j of neighbors(i)){
    assert.ok(Number.isInteger(j)&&j>=0&&j<25);
    assert.equal(Math.abs(i%5-j%5)+Math.abs(Math.floor(i/5)-Math.floor(j/5)),1);
    assert.ok(neighbors(j).includes(i));
  }
});
test('rating cache distinguishes challenge rules, not only its date',()=>{
  const c=challenge('2026-12-02');starTargets(c,2);
  assert.throws(()=>starTargets({...c,budget:0},2),/No three-tier rating witnesses/);
});
test('cached rating targets and witness boards cannot be mutated by a caller',()=>{
  const c=challenge('2026-12-03'),target=starTargets(c,2);
  assert.throws(()=>{target.two=0},TypeError);
  assert.throws(()=>{target.witness[0]='home'},TypeError);
  assert.throws(()=>{target.witnesses.one[0]='home'},TypeError);
  assert.equal(starsFor(c,target.witnesses.two),2);
});
test('canonical move rejects invalid coordinates, tiles and fixed terrain without mutation',()=>{
  const c=fixture(),before=[...c.base];
  for(const i of [-1,25,0.1,'1',NaN])assert.equal(rules.applyMove(c,before,i,'home').valid,false);
  for(const tile of ['pond','rock','constructor','toString','',null])assert.equal(rules.applyMove(c,before,1,tile).valid,false);
  assert.equal(rules.applyMove(c,before,0,'erase').valid,false);
  assert.equal(rules.applyMove(c,before,10,'road').valid,false);
  assert.deepEqual(before,c.base);
});
test('canonical move refunds replacement and erase, and does not spend twice on repeated moves',()=>{
  const c=fixture(2),original=[...c.base];
  const home=rules.applyMove(c,original,5,'home');assert.equal(home.valid,true);assert.equal(home.remaining,0);
  const same=rules.applyMove(c,home.board,5,'home');assert.equal(same.changed,false);assert.equal(same.remaining,0);
  const refused=rules.applyMove(c,home.board,6,'tree');assert.equal(refused.valid,false);assert.match(refused.reason,/resources/);
  assert.equal(home.board[6],'empty');
  const tree=rules.applyMove(c,home.board,5,'tree');assert.equal(tree.remaining,1);
  const erased=rules.applyMove(c,tree.board,5,'erase');assert.equal(erased.remaining,2);assert.equal(erased.changed,true);
  assert.equal(rules.applyMove(c,erased.board,5,'erase').changed,false);
  assert.deepEqual(original,c.base);
});
test('canonical move permits repairable rule issues but never overspending or corrupt input',()=>{
  const c=fixture(2),move=rules.applyMove(c,c.base,24,'farm');
  assert.equal(move.valid,true);assert.equal(move.complete,false);assert.equal(move.issues[0].i,24);
  assert.equal(rules.applyMove(c,[],1,'tree').valid,false);
  assert.equal(rules.applyMove(c,Array(25).fill('home'),1,'erase').valid,false);
});
test('houses connect through any length of original-road-connected paths, not isolated road islands',()=>{
  const c=fixture(),board=boardAt(c,{11:'road',12:'road',13:'road',18:'home',24:'road',19:'home'});
  const v=evaluate(c,board);assert.equal(v.ready.home,1);assert.equal(v.score,6);
  assert.deepEqual(v.issues,[{i:19,message:'House needs a connected path'}]);
  board[14]='road';assert.equal(evaluate(c,board).ready.home,2);
  board[12]='empty';assert.equal(evaluate(c,board).ready.home,0);
});
test('diagonal roads, water and houses do not satisfy adjacency rules',()=>{
  const c=fixture(),board=boardAt(c,{6:'farm',16:'home',22:'tree'}),v=evaluate(c,board);
  assert.deepEqual(v.ready,{home:0,farm:0,tree:0});assert.equal(v.score,0);assert.equal(v.issues.length,3);
});
test('well waters multiple direct rice neighbors and fields never relay water',()=>{
  const c=fixture(),v=evaluate(c,boardAt(c,{12:'well',7:'farm',11:'farm',13:'farm',17:'farm',8:'farm'}));
  assert.equal(v.ready.farm,4);assert.equal(v.score,20);assert.equal(v.count.well,1);
  assert.deepEqual(v.issues,[{i:8,message:'Rice needs adjacent water'}]);
});
test('shared bamboo benefits every orthogonal ready house and each house counts each bamboo once',()=>{
  const c=fixture(),board=boardAt(c,{5:'home',11:'home',6:'tree',16:'tree'}),v=evaluate(c,board);
  assert.equal(v.ready.home,2);assert.equal(v.ready.tree,2);assert.equal(v.score,24); // 12 houses + 6 bamboo + 3 adjacency pairs × 2
  board[10]='empty';assert.equal(evaluate(c,board).valid,false);
});
test('a bamboo may touch an unready house but any unresolved building blocks completion',()=>{
  const c=fixture(),v=evaluate(c,boardAt(c,{1:'farm',18:'home',19:'tree'}));
  assert.deepEqual(v.ready,{home:0,farm:1,tree:1});assert.equal(v.score,8);assert.equal(v.complete,false);
});
test('zero remaining resources can complete; zero-budget empty and full over-budget boards cannot',()=>{
  const c=fixture(5),board=boardAt(c,{1:'farm',5:'home',6:'tree'}),v=evaluate(c,board);
  assert.equal(v.remaining,0);assert.equal(v.complete,true);assert.equal(v.score,16);
  assert.equal(evaluate({...c,budget:0},c.base).complete,false);
  assert.equal(evaluate(c,c.base.map(t=>t==='empty'?'home':t)).valid,false);
});
test('a full legal board evaluates and replacement/erase remain possible',()=>{
  const c=fixture(40),board=c.base.map(t=>t==='empty'?'road':t);board[1]='farm';board[5]='home';board[6]='tree';
  const v=evaluate(c,board);assert.equal(v.valid,true);assert.equal(v.complete,true);assert.equal(v.score,16);
  assert.equal(board.includes('empty'),false);
  const erased=rules.applyMove(c,board,6,'erase');assert.equal(erased.complete,false);assert.equal(erased.remaining,v.remaining+1);
});
test('malformed, sparse and prototype-valued boards are rejected rather than scored',()=>{
  const c=fixture();
  for(const board of [null,{},'home',Array(24),Array(26),Array(25),boardAt(c,{1:'__proto__'}),boardAt(c,{1:{tile:'farm'}})])
    assert.equal(evaluate(c,board).valid,false);
});
test('365 forthcoming days retain their issued puzzle and rating fingerprint with legal 1/2/3-star witnesses',()=>{
  const hash=createHash('sha256'),configs=new Set(),maps=new Set();let previous=null,repeats=0;
  for(let i=0;i<365;i++){
    const day=new Date(Date.UTC(2026,11,2+i)).toISOString().slice(0,10),c=challenge(day),snapshot=structuredClone(c),t=starTargets(c);
    const solution=solve(c);assert.ok(solution,day);assert.equal(evaluate(c,solution).complete,true,day);
    for(const [tier,n] of [['one',1],['two',2],['three',3]]){
      const v=evaluate(c,t.witnesses[tier]);assert.equal(v.valid,true,day);assert.equal(v.complete,true,day);
      assert.equal(starsFor(c,t.witnesses[tier]),n,day);
    }
    assert.equal(ratingValue(c,t.witnesses.two),t.two);assert.equal(ratingValue(c,t.witnesses.three),t.three);
    assert.ok(t.two<t.three);assert.deepEqual(c,snapshot);
    assert.deepEqual(challenge(day),snapshot);
    const key=JSON.stringify([c.base,c.goals,c.budget]);configs.add(key);maps.add(c.base.join(','));if(previous===key)repeats++;previous=key;
    hash.update(JSON.stringify([c,t.version,t.two,t.three,t.witnesses]));
  }
  assert.equal(hash.digest('hex'),'a1cbf525109b1b89c744557afdc58a8235b5075423537a95574437e8522bc3c3');
  assert.ok(configs.size>=250);assert.ok(maps.size>=50);assert.equal(repeats,0);
});
test('365-date generation is identical in independent player processes and timezones',()=>{
  const program=`import {createHash} from 'node:crypto';import {challenge} from './public/engine.mjs';const h=createHash('sha256');for(let i=0;i<365;i++)h.update(JSON.stringify(challenge(new Date(Date.UTC(2026,11,2+i)).toISOString().slice(0,10))));process.stdout.write(h.digest('hex'));`;
  const fingerprints=['UTC','Asia/Ho_Chi_Minh','America/Los_Angeles'].map(TZ=>execFileSync(process.execPath,['--input-type=module','-e',program],{cwd:new URL('..',import.meta.url),env:{...process.env,TZ},encoding:'utf8'}));
  assert.equal(new Set(fingerprints).size,1);
});
