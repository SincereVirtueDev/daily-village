// Local UI evidence only: actual HTTP handler, injected identity, memory Redis.
// No Reddit request, production account or hosted persistence is exercised.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {createHandler} from '../../src/server/handler.mjs';
import {createMemoryRedis} from '../../scripts/memory-redis.mjs';
import {challenge,solve} from '../../public/engine.mjs';

export async function uiSession(page,{day='2026-12-02',user='t2_ui_player',getNow=()=>new Date(`${day}T12:00:00Z`)}={}){
  const storage=createMemoryRedis(),requests=[];
  const handler=identity=>createHandler({redis:storage.redis,getUser:()=>identity,getNow,mock:true});
  const server=createServer(handler(user));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;requests.push({method:request.method(),path});
    const response=await route.fetch({url:address+path});await route.fulfill({response});
  });
  const call=(identity,date,method,path,body)=>{
    const req=Readable.from(body===undefined?[]:[JSON.stringify(body)]);req.method=method;req.url=path;
    const run=createHandler({redis:storage.redis,getUser:()=>identity,getNow:()=>new Date(`${date}T12:00:00Z`),mock:true});
    return new Promise(resolve=>run(req,{writeHead(status){this.status=status},end(text){resolve({status:this.status,body:JSON.parse(text)})}}));
  };
  return {day,user,address,storage,requests,call,
    async seed({identity=user,date=day,visible=false,board=solve(challenge(date))}={}){
      const result=await call(identity,date,'POST','/api/finish',{day:date,board});
      if(result.status!==200)throw Error(`Local seed failed: ${result.status}`);
      if(visible){const r=await call(identity,date,'POST','/api/visibility',{day:date,visible:true});if(r.status!==200)throw Error(`Local consent seed failed: ${r.status}`)}
      return result.body;
    },
    async close(){await new Promise(resolve=>server.close(resolve))},
  };
}
