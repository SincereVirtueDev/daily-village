import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {challenge,evaluate,solve,utcDay} from '../public/engine.mjs';

async function startPreview(signedIn) {
  const child=spawn(process.execPath,['scripts/preview.mjs'],{
    env:{...process.env,PORT:'0',MOCK_REDDIT_USER:signedIn?'1':'0'},stdio:['ignore','pipe','pipe'],
  });
  let output='';
  const address=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error(`Preview startup timed out: ${output}`)),10000);
    child.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}});
    child.stderr.on('data',chunk=>{output+=chunk});
    child.on('exit',code=>{clearTimeout(timer);reject(new Error(`Preview exited ${code}: ${output}`));});
    child.on('error',reject);
  }).catch(error=>{child.kill();throw error});
  return {address,child};
}
async function stopPreview(child) { if(child.exitCode===null){child.kill();await once(child,'exit');} }
async function call(address,path,body) {
  const response=await fetch(address+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {status:response.status,body:await response.json()};
}

test('logged-out local preview serves the game and rejects official submission',async()=>{
  const {address,child}=await startPreview(false);
  try {
    assert.equal((await fetch(address+'/')).status,200);
    const daily=await call(address,'/api/daily');
    assert.equal(daily.body.official,false);assert.equal(daily.body.mock,true);
    assert.equal((await call(address,'/api/finish',{day:utcDay(),board:[]})).status,401);
  } finally {await stopPreview(child)}
});

test('signed-in mock validates and reloads server-derived result over HTTP',async()=>{
  const {address,child}=await startPreview(true);
  try {
    const day=utcDay(),c=challenge(day),board=solve(c);
    const daily=await call(address,'/api/daily');
    assert.equal(daily.body.official,true);assert.equal(daily.body.mock,true);
    assert.equal((await call(address,'/api/finish',{day,board:[]})).status,400);
    assert.equal((await call(address,'/api/finish',{day:'2020-01-01',board})).status,409);
    const result=await call(address,'/api/finish',{day,board,score:999999});
    assert.equal(result.status,200);assert.equal(result.body.score,evaluate(c,board).score);
    assert.deepEqual((await call(address,'/api/daily')).body.result,result.body);
    assert.equal((await call(address,'/api/delete-result',{})).status,200);
    assert.equal((await call(address,'/api/daily')).body.result,null);
    const bad=await fetch(address+'/api/finish',{method:'POST',body:'not-json'});
    assert.equal(bad.status,400);
    const large=await fetch(address+'/api/finish',{method:'POST',body:'x'.repeat(5000)});
    assert.equal(large.status,413);
  } finally {await stopPreview(child)}
});
