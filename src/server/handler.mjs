import { challenge, evaluate, utcDay } from '../../public/engine.mjs';
import {ratingVersionFor} from '../../public/progression.mjs';
import {initializeInstallation,maintenanceScope,auditRetention,repairRetention,purgeAccountRange,maintenanceForm} from './maintenance.mjs';
import {saveOfficial,eraseProgress,personalProgress,communityProgress,setVisibility,observeRevision,limitFinish,hasParticipation,readOfficialResult} from './progress.mjs';

const resultKey = day => `dv:result:${day}`;

const send = (res, status, value,headers={}) => {
  // Devvit's trigger/menu bridge requires explicit response framing. Calling
  // writeHead before end otherwise lets Node choose chunked transfer encoding.
  const body=JSON.stringify(value);
  res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store','Content-Length':Buffer.byteLength(body),...headers});
  res.end(body);
};

class RequestBodyError extends Error {
  constructor(status, message) { super(message); this.status=status; }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks=[];let bytes=0, settled=false;
    const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);fn(value)};
    const timer=setTimeout(()=>finish(reject,new RequestBodyError(408,'Request timed out. Please try again.')),5000);
    timer.unref?.();
    req.on('data', chunk => {
      if(settled)return;
      bytes += Buffer.byteLength(chunk);
      if (bytes > 4096) return finish(reject,new RequestBodyError(413,'Request too large'));
      chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));
    });
    req.on('end', () => {
      if(settled)return;
      let input;
      try { input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))); }
      catch { return finish(reject,new RequestBodyError(400,'Invalid JSON')); }
      if(!input||typeof input!=='object'||Array.isArray(input))return finish(reject,new RequestBodyError(400,'Invalid request body'));
      finish(resolve,input);
    });
    req.on('error', error=>finish(reject,error));
    req.on('aborted',()=>finish(reject,new RequestBodyError(400,'Request interrupted. Please try again.')));
  });
}

// Platform dependencies are supplied by Devvit in production or by the local preview.
export function createHandler({redis, getUser, getSubreddit=()=>undefined, createPost, getNow=()=>new Date(), isModerator=async()=>false,mock=false}) {
  return async (req, res) => {
    const path=(req.url || '').split('?')[0];
    try {
      const now=getNow(), day=utcDay(now), user=getUser();
      if(req.method==='POST'&&path==='/internal/triggers/install'){
        await initializeInstallation(redis,day);
        return send(res,200,{status:'ok'});
      }
      if(req.method==='POST'&&['/internal/menu/data-tools','/internal/form/data-tools'].includes(path)){
        if(!user||!await isModerator())return send(res,403,{showToast:'Moderator access required.'});
        if(path==='/internal/menu/data-tools')return send(res,200,maintenanceForm(day));
        try{
          const input=await readBody(req),action=Array.isArray(input?.action)&&input.action.length===1?input.action[0]:input?.action;
          const scope=maintenanceScope({...input,action},day);
          if(scope.action==='erase'){
            await purgeAccountRange(redis,scope,day,getNow());
            return send(res,200,{showToast:`Selected account content erased for ${scope.startDay} through ${scope.dates.at(-1)}. A deletion-coordination marker remains until 00:00 UTC. Repeat other retained ranges and verify expiry to complete erasure.`});
          }
          const report=await auditRetention(redis,scope,getNow());
          const changed=scope.action==='expire'?await repairRetention(redis,report,getNow()):0;
          return send(res,200,{showToast:`${scope.startDay}–${scope.dates.at(-1)}: ${report.nonempty} nonempty hashes; ${report.needsRepair} absent/excessive expiries; ${report.overdue} overdue; ${changed} expiries repaired. ${scope.action==='audit'?'No data changed.':'Out-of-retention records may expire now.'}`});
        }catch(error){if(error?.status===400||error?.status===409)return send(res,200,{showToast:error.message});throw error}
      }
      if (req.method==='GET' && path==='/api/daily') {
        const saved=user ? await redis.hGet(resultKey(day), user) : null;
        let result=null,resultError;
        try{result=readOfficialResult(saved,day)}catch(error){if(error.code!=='INVALID_SAVED_RESULT')throw error;resultError=error.message}
        const submissionLocked=!!user&&(!!resultError||!result&&await hasParticipation(redis,day,user));
        return send(res, 200, {day, serverTime:now.getTime(), official:!!user,result,ratingVersion:result?(result.ratingVersion??1):ratingVersionFor(day),submissionLocked,...(resultError?{resultError}:{}), ...(mock ? {mock:true} : {})});
      }
      if (req.method==='POST' && path==='/api/finish') {
        if (!user) return send(res, 401, {error:'Sign in to submit a daily result'});
        const observedRevision=await observeRevision(redis,user);
        const input=await readBody(req);
        if (input?.day!==day || utcDay(getNow())!==day) return send(res, 409, {error:'The daily challenge changed. Reload to play today.'});
        await limitFinish(redis,day,user,observedRevision,getNow(),getNow);
        const v=evaluate(challenge(day),input.board);
        if (!v.valid || !v.complete) return send(res, 400, {error:v.reason || 'Village goals not met'});
        if (utcDay(getNow())!==day) return send(res, 409, {error:'The daily challenge changed. Reload to play today.'});
        const saved=await saveOfficial(redis,day,user,input.board,observedRevision,getNow(),getNow);
        return send(res,200,saved);
      }
      if (req.method==='GET' && path==='/api/progress') return send(res,200,await personalProgress(redis,day,user));
      if (req.method==='GET' && path==='/api/community') return send(res,200,await communityProgress(redis,day,user));
      if (req.method==='POST' && path==='/api/visibility') {
        if(!user)return send(res,401,{error:'Sign in required'});
        const revision=await observeRevision(redis,user);
        const input=await readBody(req);
        if(typeof input?.visible!=='boolean')return send(res,400,{error:'Choose a visibility setting.'});
        // Consent applies to the date shown to the player, never an implicit
        // new day's record from a stale tab or a body delivered over midnight.
        if(input.day!==day||utcDay(getNow())!==day)return send(res,409,{error:'The daily challenge changed. Reload to play today.'});
        await setVisibility(redis,day,user,input.visible,getNow(),revision,getNow);
        return send(res,200,{ok:true});
      }
      if (req.method==='POST' && path==='/api/delete-result') {
        if (!user) return send(res,401,{error:'Sign in required'});
        const submissionLocked=await eraseProgress(redis,user,getNow);
        return send(res,200,{ok:true,submissionLocked});
      }
      if (req.method==='POST' && path==='/internal/menu/post-create') {
        if(!user||!await isModerator())return send(res,403,{showToast:'Moderator access required.'});
        const subredditName=getSubreddit();
        if (!subredditName) return send(res,200,{showToast:'Unable to find this community. Please try again from the subreddit menu.'});
        try {
          const post=await createPost(subredditName);
          if (!post?.id) throw new Error('Created post has no ID');
          const navigateTo=`https://reddit.com/r/${encodeURIComponent(subredditName)}/comments/${encodeURIComponent(post.id)}`;
          return send(res,200,{navigateTo,showToast:{text:'Daily Village post created'}});
        } catch (error) {
          console.error('Daily Village post creation failed',error instanceof Error ? error.name : 'Error');
          return send(res,200,{showToast:'Unable to create the post. Check the playtest logs and try again.'});
        }
      }
      return send(res,404,{error:'Not found'});
    } catch (e) {
      if (e instanceof RequestBodyError || [409,429,503].includes(e?.status)) return send(res,e.status,{error:e.message},e.retryAfter?{'Retry-After':String(e.retryAfter)}:{});
      console.error('Daily Village request failed',e instanceof Error ? e.name : 'Error');
      return send(res,500,{error:'Unable to complete request. Please try again.'});
    }
  };
}
