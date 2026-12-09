import {createServer} from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import {createHandler} from '../src/server/handler.mjs';
import {createMemoryRedis} from './memory-redis.mjs';

// Local-only memory storage; it is cleared when the process exits.
const {redis}=createMemoryRedis();
const user=process.env.MOCK_REDDIT_USER === '1' ? 't2_local_mock' : undefined;
const api=createHandler({redis,getUser:()=>user,mock:true,createPost:async()=>({url:'/'})});
const root=new URL('../public/',import.meta.url);
const files={'/policy.html':'../src/client/policy.html','/policy.css':'../src/client/policy.css','/policy.mjs':'../src/client/policy.mjs','/':'../src/client/game.html','/game.html':'../src/client/game.html','/index.html':'../src/client/index.html','/launch.html':'../src/client/index.html','/launch.css':'../src/client/launch.css','/launch.mjs':'../src/client/launch.mjs','/public/style.css':'style.css','/public/client.mjs':'client.mjs','/public/engine.mjs':'engine.mjs','/public/streak.mjs':'streak.mjs','/public/locales.mjs':'locales.mjs','/public/highlights.mjs':'highlights.mjs'};
files['/public/awards-ui.mjs']='awards-ui.mjs';
files['/public/theme.css']='theme.css';files['/public/theme.mjs']='theme.mjs';
files['/public/rating.mjs']='rating.mjs';files['/public/progression.mjs']='progression.mjs';files['/public/community-ui.mjs']='community-ui.mjs';files['/public/highlights.mjs']='highlights.mjs';
const builtRoot=new URL('../dist/client/',import.meta.url);
const built=process.env.BUILT_CLIENT === '1';
// Serve only actual top-level client artifacts, including Vite's shared chunks.
// Keep / as the game for standalone tools; /index.html previews Reddit's launch screen.
const builtFiles=built?Object.fromEntries((await readdir(builtRoot)).filter(name=>/^[\w.-]+\.(html|css|js)$/.test(name)).map(name=>['/'+name,name])):{};
builtFiles['/']='game.html';builtFiles['/launch.html']='index.html';
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')) return api(req,res);
  const file=(built ? builtFiles : files)[path];
  if(!file) {res.statusCode=404;return res.end('Not found');}
  try {
    const content=await readFile(new URL(file,built ? builtRoot : root));
    res.setHeader('content-type',path.endsWith('.css')?'text/css':/\.(mjs|js)$/.test(path)?'text/javascript':'text/html; charset=utf-8');
    res.end(content);
  } catch {res.statusCode=500;res.end('Error');}
});
server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>console.log(`Local preview: http://127.0.0.1:${server.address().port} (${user?'mock signed-in':'logged-out practice'}; in-memory only)`));
