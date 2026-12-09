import {TILES,evaluate,applyMove,challenge,utcDay,shareText} from './engine.mjs';
import {recordStreak} from './streak.mjs';
import {villageHighlights} from './highlights.mjs';
import {translate,translateTextNode} from './locales.mjs';
import {starTargets,starsFor,ratingVersionFor,neighborLinks,validateSavedResult} from './progression.mjs';
import {initCommunityUI} from './community-ui.mjs';
import {renderAwards} from './awards-ui.mjs';

const $=id=>document.getElementById(id);
const svgNS='http://www.w3.org/2000/svg';
const STREAK_KEY='daily-village:device-streak:v1';
const GUIDE_KEY='daily-village:guide-dismissed:v1';
const SOUND_KEY='daily-village:sound:v1';
const PRACTICE_DAY_KEY='daily-village:practice-day:v1';
const LANGUAGE_KEY='daily-village:language:v1';
const DAY_RETRY_MS=30000;
let c,board,history=[],selected='home',locked=false,official=false,mock=false,busy=false,recentlyPlaced=-1;
let activeRatingVersion=1;
let tutorialStep=0;
let language=readLocal(LANGUAGE_KEY)==='vi'?'vi':'en',shownResult=null,lastFeedback='',lastShareStatus='',draftMessage='';
let refreshGameLanguage=()=>{};
let initializing=false,initialError='';
let authenticated=false,serverDay=utcDay(),openPractice=()=>{},openDaily=()=>{};
let resetAt=0,clockSample,retryAt=0,checkingDay=false,dayMessage='';
let soundOn=readLocal(SOUND_KEY)==='on',audioContext;
const tileInfo={home:'House: connect to a path for 6 points; each nearby bamboo adds 2.',farm:'Rice field: place beside a pond or well for 5 points.',tree:'Bamboo: place beside a house for 3 points and a house bonus.',well:'Well: waters neighboring rice fields.',road:'Path: connects houses to the original road.',erase:'Erase: remove a building and recover its resources.'};

function readLocal(key){try{return localStorage.getItem(key)}catch{return null}}
function writeLocal(key,value){try{localStorage.setItem(key,value);return true}catch{return false}}
function removeLocal(key){try{localStorage.removeItem(key)}catch{}}
const tr=text=>translate(text,language);
const staticText=[];
const textWalker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
while(textWalker.nextNode())staticText.push([textWalker.currentNode,textWalker.currentNode.nodeValue]);
const staticLabels=[...document.querySelectorAll('[aria-label]')].map(element=>[element,element.getAttribute('aria-label')]);
function setFeedback(message){
  lastFeedback=message;$('feedback').textContent=tr(message);
  $('feedback').dataset.tone=/needs|Not enough|cannot|changed|error|Unable|Reload/i.test(message)?'attention':'calm';
}
function setShareStatus(message){lastShareStatus=message;$('shareStatus').textContent=tr(message)}
function setDraftStatus(message){draftMessage=message;$('draftStatus').textContent=tr(message)}
function setDayStatus(message){
  if(dayMessage===message&&$('dayStatus').textContent===tr(message))return;
  dayMessage=message;$('dayStatus').textContent=tr(message);$('dayStatus').hidden=!message;
}
function renderGuide(){
  const state=c&&board?evaluate(c,board):null;
  const text=locked&&state?.complete?'Village complete! Share a result without revealing your layout.':
    state?.complete?'All goals met. Keep improving, or finish when you are ready.':
    tutorialStep===0?'Choose a building from the toolkit.':tutorialStep===1?'Now tap an empty square to place your building.':
    state?.issues?.length?'A highlighted plot needs attention. Use Find problem to fix it, or Undo.':'Good start! Meet the goals above the village, then finish when you are ready.';
  $('guideText').textContent=tutorialStep===0?`${tr('New here?')} ${tr(text)}`:tr(text);
}
function applyLanguage(){
  document.documentElement.lang=language;
  for(const [node,original] of staticText)if(node.isConnected)node.nodeValue=translateTextNode(original,language);
  for(const [element,label] of staticLabels)if(element.isConnected)element.setAttribute('aria-label',tr(label));
  $('language').textContent=language==='en'?'VI':'EN';
  $('language').setAttribute('lang',language==='en'?'vi':'en');
  $('language').setAttribute('aria-label',language==='en'?'Switch language to Vietnamese':'Chuyển ngôn ngữ sang tiếng Anh');
  soundLabel();renderGuide();showStreak();setShareStatus(lastShareStatus);setDayStatus(dayMessage);refreshGameLanguage();
  document.dispatchEvent(new Event('village:language'));connectionState();
}
// Drafts are device-local, shared by anyone using this browser, and never submitted until Finish.
function draftKey(day=c.day,isOfficial=official){return `daily-village:draft:v1:${day}:${isOfficial?'daily':'practice'}`}
function shiftDay(day,offset){return utcDay(new Date(Date.parse(`${day}T00:00:00Z`)+offset*86400000))}
function pruneDrafts(day){
  try{
    const prefix='daily-village:draft:v1:',first=shiftDay(day,-29);
    for(let i=localStorage.length-1;i>=0;i--){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      const match=key.slice(prefix.length).match(/^(\d{4}-\d{2}-\d{2}):(daily|practice)$/);
      if(!match||match[1]<first||match[1]>day)localStorage.removeItem(key);
    }
  }catch{}
}
function saveDraft(){
  const saved=writeLocal(draftKey(),JSON.stringify(board));
  setDraftStatus(saved?'Draft saved on this device':'Draft not saved on this device');
  return saved;
}
function readDraft(key){
  try {
    const saved=JSON.parse(readLocal(key)||'null');
    return saved && evaluate(c,saved).valid ? saved : null;
  } catch {return null}
}
function loadDraft(){
  const draft=readDraft(draftKey());
  if(draft||official||c.day===serverDay)return draft;
  // An earlier official draft can become practice, without replacing a separate practice draft.
  const archivedKey=draftKey(c.day,true),archived=readDraft(archivedKey);
  if(archived&&writeLocal(draftKey(),JSON.stringify(archived)))removeLocal(archivedKey);
  return archived;
}
function art(tile,className){
  const svg=document.createElementNS(svgNS,'svg'),use=document.createElementNS(svgNS,'use');
  svg.classList.add(className);svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  use.setAttribute('href',`#art-${tile}`);svg.append(use);return svg;
}
function pathArt(index){
  const svg=document.createElementNS(svgNS,'svg');svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('aria-hidden','true');svg.classList.add('tile-art');
  const adjacent=[[-1,-32,0],[1,32,0],[-5,0,-32],[5,0,32]].filter(([offset])=>{
    const j=index+offset;return j>=0&&j<25&&(Math.abs(offset)!==1||Math.floor(j/5)===Math.floor(index/5))&&board[j]==='road';
  });
  const d=adjacent.map(([,x,y])=>`M32 32L${32+x} ${32+y}`).join(' ')||'M25 32L39 32';
  for(const [color,width] of [['#c6986e',38],['#dcaf7f',32]]){const path=document.createElementNS(svgNS,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke',color);path.setAttribute('stroke-width',width);path.setAttribute('stroke-linecap','round');svg.append(path)}
  return svg;
}
function soundLabel(){
  $('sound').setAttribute('aria-pressed',String(soundOn));
  $('sound').setAttribute('aria-label',tr(soundOn?'Sound on':'Sound off'));
  $('sound').innerHTML=`♫ <span>${tr(soundOn?'On':'Off')}</span>`;
  document.dispatchEvent(new Event('village:sound'));
}
function playSound(kind='place'){
  if(!soundOn||document.hidden)return;
  try{
    audioContext ||= new AudioContext();
    const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();
    oscillator.type='sine';oscillator.frequency.value=({place:440,invalid:190,goal:590,complete:740,achievement:880})[kind]||440;
    audioContext.resume().catch(()=>{});
    gain.gain.setValueAtTime(0.035,audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001,audioContext.currentTime+0.1);
    oscillator.connect(gain).connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+0.1);
  }catch{}
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)audioContext?.suspend().catch(()=>{});
  // Resume only on the next player action, keeping the saved mute preference.
});
function guideProgress(step){
  if(step<=tutorialStep)return;tutorialStep=step;
  renderGuide();
}
function loadStreak(){try{return JSON.parse(readLocal(STREAK_KEY)||'null')}catch{return null}}
function showStreak(){
  const value=loadStreak();
  if(!value||!Number.isSafeInteger(value.count)||value.count<1||typeof value.lastDay!=='string'){
    $('streak').hidden=true;$('clearStreak').hidden=true;return;
  }
  const today=serverDay,yesterday=shiftDay(today,-1);
  const active=value.lastDay===today||value.lastDay===yesterday;
  $('streak').textContent=active?(language==='vi'?`✳ Chuỗi ${value.count} ngày · trên thiết bị này`:`✳ ${value.count}-day streak · on this device`):`✳ ${tr('Start a new streak · on this device')}`;
  $('streak').hidden=false;$('clearStreak').hidden=false;
}
function saveStreak(day){try{writeLocal(STREAK_KEY,JSON.stringify(recordStreak(loadStreak(),day)))}catch{}showStreak()}
function moveFocus(event,index){
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(!direction)return;
  event.preventDefault();let x=index%5,y=Math.floor(index/5);
  while(true){x+=direction[0];y+=direction[1];if(x<0||x>=5||y<0||y>=5)return;const target=$('board').children[y*5+x];if(target&&!target.disabled){target.focus();return}}
}
function revealMobileBoard(){
  if(!matchMedia('(max-width:650px) and (min-height:560px)').matches)return;
  const grid=$('board').getBoundingClientRect(),dock=document.querySelector('.toolkit').getBoundingClientRect();
  if(grid.top>=16&&grid.bottom<=dock.top-12)return;
  const goals=$('objectives').getBoundingClientRect();
  const top=grid.bottom-goals.top<=dock.top-32?goals.top:grid.top;
  window.scrollBy({top:top-16,behavior:'auto'});
}
function renderRating(value){
  const target=starTargets(c,activeRatingVersion),stars=value.complete?starsFor(c,board,activeRatingVersion):0;
  const coincident=target.version===1&&target.two===target.three;
  $('ratingPreview').textContent=stars?`${stars}/3 ${tr('stars')} · ${tr(locked?'Final rating':'if finished now')}`:tr('Complete the village first');
  $('starTargets').replaceChildren();
  for(const level of coincident?[1,3]:[1,2,3]){
    const row=document.createElement('div'),badge=document.createElement('b'),copy=document.createElement('div'),main=document.createElement('span');
    row.className=`rating-tier${stars>=level?' earned':''}`;row.dataset.stars=String(level);badge.textContent=`${level}★`;
    if(level===1)main.textContent=tr('Meet every goal and fix every ! plot');
    else{
      const threshold=level===2?target.two:target.three;
      main.textContent=target.version===2?`${Math.floor(threshold/64)} ${tr('Points')} + ${threshold%64} ${tr('neighbor links')}`:`≥ ${threshold} ${tr('Points')}`;
      if(target.version===2){const higher=document.createElement('small');higher.textContent=tr('or any higher point score');copy.append(main,higher)}
    }
    if(!main.parentNode)copy.append(main);row.append(badge,copy);$('starTargets').append(row);
  }
  $('legacyRatingNote').hidden=!coincident;
  $('legacyRatingNote').textContent=tr('Original rules for this date: there is no separate 2-star level.');
  $('ratingGuide').hidden=target.version!==2;
  $('ratingGuide').textContent=`${tr('More points earn higher stars. If points tie, neighboring pairs of houses, rice and bamboo decide.')} ${tr('Your neighbor links')}: ${neighborLinks(board)}.`;
}
function render(message=''){
  document.body.classList.toggle('finished',locked);
  const v=evaluate(c,board),focused=[...$('board').children].indexOf(document.activeElement);
  $('board').replaceChildren();
  board.forEach((tile,index)=>{
    const button=document.createElement('button'),issue=v.issues?.find(item=>item.i===index);
    button.className=`tile ${tile}${c.base[index]!=='empty'?' fixed':''}${issue?' invalid':''}${index===recentlyPlaced?' placed':''}`;
    if(tile!=='empty')button.append(tile==='road'?pathArt(index):art(tile,'tile-art'));
    const name=tr(TILES[tile]?.name||tile),row=Math.floor(index/5)+1,column=index%5+1;
    button.setAttribute('aria-label',`${language==='vi'?`Hàng ${row}, cột ${column}`:`Row ${row}, column ${column}`}: ${name}${c.base[index]!=='empty'?`, ${tr('fixed terrain')}`:''}${issue?`, ${tr(issue.message)}`:''}`);
    button.disabled=locked||busy||c.base[index]!=='empty';
    const clearPreview=()=>{button.classList.remove('preview-valid','preview-invalid');button.removeAttribute('aria-description')};
    const previewPlacement=()=>{
      if(button.disabled)return;
      const candidate=applyMove(c,board,index,selected),valid=candidate.valid&&!candidate.issues?.some(issue=>issue.i===index);
      button.classList.toggle('preview-valid',valid);button.classList.toggle('preview-invalid',!valid);
      button.setAttribute('aria-description',tr(valid?'Valid placement':'This placement needs attention'));
    };
    button.addEventListener('mouseenter',previewPlacement);button.addEventListener('focus',previewPlacement);
    button.addEventListener('mouseleave',clearPreview);button.addEventListener('blur',clearPreview);
    button.addEventListener('keydown',event=>moveFocus(event,index));
    button.addEventListener('click',()=>{
      const previous=evaluate(c,board);
      const result=applyMove(c,board,index,selected);
      if(!result.valid){setFeedback(result.reason);playSound('invalid');return}
      if(!result.changed)return;
      const goalMet=Object.entries(c.goals).some(([key,n])=>previous.ready[key]<n&&result.ready[key]>=n);
      history.push([...board]);recentlyPlaced=result.board[index]!=='empty'?index:-1;board=result.board;saveDraft();guideProgress(2);playSound(goalMet?'goal':'place');render();
    });
    $('board').append(button);
  });
  recentlyPlaced=-1;
  if(focused>=0&&!$('board').children[focused].disabled)$('board').children[focused].focus();
  $('budget').textContent=`${v.remaining}/${c.budget}`;$('score').textContent=v.score;
  $('dockBudget').textContent=`${v.remaining}/${c.budget} · ${tr('resources left')}`;
  const buildingPoints=v.ready.home*6+v.ready.farm*5+v.ready.tree*3;
  $('buildingPoints').textContent=buildingPoints;
  $('bambooPoints').textContent=`+${v.score-buildingPoints}`;
  $('totalPoints').textContent=v.score;
  renderRating(v);
  $('goals').textContent=`${Object.entries(c.goals).filter(([key,n])=>v.ready[key]>=n).length}/3`;
  $('objectives').replaceChildren();
  for(const [key,n] of Object.entries(c.goals)){
    const row=document.createElement('div'),name=document.createElement('span'),count=document.createElement('b');
    const done=v.ready[key]>=n;row.className=`goal${done?' done':''}`;
    name.textContent=tr(key==='farm'?'Rice':TILES[key].name);count.textContent=`${v.ready[key]}/${n}${done?' ✓':''}`;
    row.append(name,count);$('objectives').append(row);
  }
  $('rulesGoals').textContent=`${tr('This village needs')}: ${Object.entries(c.goals).map(([key,n])=>`${n} ${tr({home:'Houses',farm:'Rice fields',tree:'Bamboo'}[key])}`).join(' · ')}.`;
  $('focusIssue').hidden=locked||busy||!v.issues.length;
  $('finishHint').textContent=tr(locked?(v.complete?'Your village is complete.':message||lastFeedback||'Official play is locked; practice is available.'):
    v.complete?'All goals met. You can still improve your layout before finishing.':'Finish unlocks when all three goals are met and no plot needs attention.');
  $('finishHint').classList.toggle('ready',v.complete);
  $('submissionNote').textContent=tr(official?'Official play: your first result is final for this UTC day.':'Practice: explore freely; this does not enter the leaderboard.');
  renderGuide();
  setFeedback(message||v.issues[0]?.message||(v.complete?'All goals met. Your village is ready!':'Place tiles to meet your village goals.'));
  $('finish').disabled=locked||busy||!v.complete||(official&&!navigator.onLine);$('undo').disabled=locked||busy||!history.length;$('reset').disabled=locked||busy;
  $('switchMode').disabled=busy;$('delete').disabled=busy;
  $('practicePrev').disabled=busy||$('practicePrev').dataset.atLimit==='true';
  $('practiceNext').disabled=busy||$('practiceNext').dataset.atLimit==='true';
  for(const button of $('palette').children){button.classList.toggle('active',button.dataset.tile===selected);button.setAttribute('aria-pressed',String(button.dataset.tile===selected));button.disabled=locked||busy}
  // Measure translated/status text before any scroll-to-board calculation;
  // waiting for ResizeObserver leaves one frame using the previous dock size.
  sizeToolkit();
  document.dispatchEvent(new Event('village:state'));
}
function showResult(result,{record=true}={}){
  result=validateSavedResult(c,result,activeRatingVersion);
  if(!result)throw Error('Your saved village is from a different puzzle. You can delete your saved result.');
  activeRatingVersion=result.ratingVersion;
  locked=true;board=[...result.board];render(official?'Daily result saved.':'Practice complete.');
  removeLocal(draftKey());setDraftStatus('');
  shownResult=result;$('result').hidden=false;renderResult();
  if(record){
    saveStreak(c.day);playSound('complete');if(villageHighlights(c,board).length>1)setTimeout(()=>playSound('achievement'),160);
    $('result').focus({preventScroll:true});$('result').scrollIntoView({block:'start',behavior:'auto'});
  }
}
function renderResult(){
  if(!shownResult)return;
  const mode=mock&&official?'mock':official?'daily':'practice';
  $('summary').textContent=language==='vi'?`${shownResult.score} điểm làng · ${tr(mock&&official?'Local mock result':official?'Reddit daily result':'Practice result')}`:`${shownResult.score} village points · ${tr(mock&&official?'Local mock result':official?'Reddit daily result':'Practice result')}`;
  renderAwards($('highlights'),villageHighlights(c,shownResult.board),tr);
  const stars=starsFor(c,shownResult.board,activeRatingVersion);$('starRating').textContent=`${'★'.repeat(stars)}${'☆'.repeat(3-stars)} · ${stars}/3 ${tr('stars')}`;
  $('sharetext').value=language==='vi'?`Daily Village • ${c.day}${mode==='practice'?' · Chơi thử':mode==='mock'?' · Giả lập cục bộ':''}\n${shownResult.score} điểm làng\n🌾 Đã hoàn thành ngôi làng!\nMỗi ngày, một ngôi làng.`:shareText(c.day,shownResult.board,shownResult.score,mode);
  sizeShareText();
}
function sizeShareText(){if(!shownResult)return;$('sharetext').style.height='auto';$('sharetext').style.height=`${Math.max(112,$('sharetext').scrollHeight+2)}px`}
window.addEventListener('resize',sizeShareText);
async function api(path,opts){
  let response;
  try{response=await fetch(path,{signal:AbortSignal.timeout(10000),...opts})}
  catch(error){throw Error(error?.name==='TimeoutError'?'Request timed out. Please try again.':'Unable to connect. Check your connection and try again.')}
  let value;try{value=await response.json()}catch{throw Error('The server returned an invalid response. Please try again.')}
  if(!response.ok)throw Error(value?.error||'Request failed');
  if(['/api/visibility','/api/delete-result'].includes(path)&&value?.ok!==true)throw Error('The server returned an invalid response. Please try again.');
  return value;
}
function connectionState(){
  $('connection').hidden=navigator.onLine;
  $('connection').textContent=tr('Offline: drafts stay on this device. Reconnect before submitting.');
}
async function eraseAccountProgress(){
  if(busy)return;
  busy=true;if(c&&board)render('Deleting saved account data…');
  try{await api('/api/delete-result',{method:'POST'});location.reload()}
  catch(error){busy=false;if(c&&board)render(error.message);throw error}
}
for(const event of ['online','offline'])window.addEventListener(event,()=>{connectionState();if(c&&board)render(lastFeedback)});
const dayStart=day=>Date.parse(`${day}T00:00:00Z`);
async function dailySnapshot(){
  const data=await api('/api/daily');
  const invalid=()=>Error('The server returned an invalid response. Please try again.');
  if(typeof data?.official!=='boolean')throw invalid();
  try{challenge(data.day)}catch{throw invalid()}
  if(data.serverTime!==undefined&&(!Number.isSafeInteger(data.serverTime)||data.serverTime<dayStart(data.day)||data.serverTime>=dayStart(shiftDay(data.day,1))))throw invalid();
  return data;
}
function syncClock(data){
  const now=Date.now(),start=dayStart(data.day);
  resetAt=dayStart(shiftDay(data.day,1));
  // Older deployments do not include a clock sample. Use local UTC when it
  // agrees with their snapshot, and still let the server confirm the next day.
  const serverTime=data.serverTime??(now>=start&&now<resetAt?now:start);
  clockSample={serverTime,wallTime:now,elapsedTime:performance.now()};
  renderCountdown();
}
function estimatedServerTime(){
  // The elapsed clock survives wall-clock rewinds. Wall time also allows
  // catch-up when the elapsed clock stopped during device sleep.
  const elapsed=Math.max(Date.now()-clockSample.wallTime,performance.now()-clockSample.elapsedTime);
  return clockSample.serverTime+elapsed;
}
function renderCountdown(){
  const countdown=$('resetCountdown');
  countdown.hidden=!resetAt;
  if(!resetAt)return;
  const seconds=Math.max(0,Math.ceil((resetAt-estimatedServerTime())/1000));
  const parts=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60];
  const value=parts.map(part=>String(part).padStart(2,'0')).join(':');
  if(countdown.textContent!==value){
    countdown.textContent=value;
    countdown.dateTime=`PT${parts[0]}H${parts[1]}M${parts[2]}S`;
  }
}
function canSwitchDay(){
  return !document.hidden&&!busy&&!copying&&!communityUI.isSaving()&&!document.querySelector('dialog[open]');
}
async function refreshDay(){
  if(checkingDay||!canSwitchDay())return;
  checkingDay=true;setDayStatus('Checking for the new daily challenge…');
  try{
    const data=await dailySnapshot();
    if(data.day<serverDay)throw Error('Received a stale daily snapshot');
    if(data.day===serverDay){
      if(data.serverTime!==undefined)syncClock(data);
      // Legacy responses have no clock sample to correct a premature check.
      retryAt=data.serverTime===undefined?performance.now()+DAY_RETRY_MS:0;
      setDayStatus('');
    }else if(canSwitchDay()){
      activateDay(data,{rollover:true});
      setDayStatus(c.day===serverDay?'A new daily challenge is ready.':'A new daily challenge is ready. Open Home to play it.');
    }
  }catch{
    retryAt=performance.now()+DAY_RETRY_MS;setDayStatus('The new challenge could not be loaded. Retrying shortly.');
  }finally{checkingDay=false}
}
function tickDay({resume=false}={}){
  if(!resetAt||document.hidden)return;
  renderCountdown();
  if(estimatedServerTime()<resetAt)return;
  if(!navigator.onLine){setDayStatus('Reconnect to load the new daily challenge.');return}
  if(resume)retryAt=0;
  if(performance.now()>=retryAt)void refreshDay();
}
async function init(){
  if(initializing)return;
  initializing=true;initialError='';initialState();setFeedback('Loading');
  let data;
  try{
    data=await dailySnapshot();
  }catch(error){
    initializing=false;initialError=error.message;
    refreshGameLanguage=()=>{$('mode').textContent=tr('Connection error');setFeedback(initialError)};
    refreshGameLanguage();initialState();return;
  }
  initializing=false;
  activateDay(data);
}
function activateDay(data,{rollover=false}={}){
  const currentDay=data.day,firstPracticeDay=shiftDay(currentDay,-29);
  const isPractice=rollover&&!official;
  const hasEdits=rollover&&board.some((tile,index)=>tile!==c.base[index]);
  const archiveUnavailable=rollover&&official&&!locked&&hasEdits&&!saveDraft();
  const keepBoard=rollover&&c.day>=firstPracticeDay&&c.day<currentDay&&(
    isPractice&&(c.day!==serverDay||hasEdits||history.length>0||!!shownResult)||archiveUnavailable
  );
  serverDay=currentDay;authenticated=!!data.official;mock=!!data.mock;
  let practiceDay=keepBoard?c.day:rollover?currentDay:readLocal(PRACTICE_DAY_KEY)||currentDay;
  try{challenge(practiceDay);if(practiceDay<firstPracticeDay||practiceDay>currentDay)practiceDay=currentDay}catch{practiceDay=currentDay}
  pruneDrafts(currentDay);syncClock(data);retryAt=0;
  if(rollover){writeLocal(PRACTICE_DAY_KEY,practiceDay);communityUI.resetDay()}
  showStreak();
  if(!$('palette').childElementCount)for(const key of [...Object.keys(TILES),'erase']){
    const button=document.createElement('button');button.className='pick';button.dataset.tile=key;
    const detail=document.createElement('div'),title=document.createElement('b'),cost=document.createElement('small');
    detail.append(title,cost);button.append(art(key,'pick-art'),detail);button.onclick=event=>{
      selected=key;$('tileInfo').textContent=tr(tileInfo[key]);guideProgress(1);render();revealMobileBoard();
      if(event.detail===0&&getComputedStyle(document.querySelector('.toolkit')).position==='static')$('board').querySelector('button:not([disabled])')?.focus();
    };$('palette').append(button);
  }
  function refreshPalette(){
    for(const button of $('palette').children){
      const key=button.dataset.tile,tile=TILES[key],name=tile?.name||'Erase';
      button.querySelector('b').textContent=tr(name);
      button.querySelector('small').textContent=key==='erase'?tr('Refund'):language==='vi'?`${tile.cost} tài nguyên`:`${tile.cost} resource${tile.cost===1?'':'s'}`;
    }
    $('tileInfo').textContent=tr(tileInfo[selected]);
  }
  function refreshMode(){
    $('date').textContent=`${tr(official?'DAILY CHALLENGE':'PRACTICE VILLAGE')} · ${c.day} UTC`;$('season').textContent=tr(c.season);
    $('mode').textContent=`${tr(mock&&official?'Local mock':official?'Official daily':'Practice')} · ${tr({Generous:'Easy',Balanced:'Normal',Tight:'Hard'}[c.difficulty])}`;
    $('switchMode').textContent=tr(official?'Try practice':'Back to daily');
  }
  refreshGameLanguage=()=>{refreshPalette();refreshMode();setDraftStatus(draftMessage);render(lastFeedback);renderResult()};
  $('undo').onclick=()=>{if(!locked&&!busy&&history.length){board=history.pop();saveDraft();render()}};
  $('reset').onclick=()=>{if(locked||busy||board.every((tile,i)=>tile===c.base[i]))return;history.push([...board]);board=[...c.base];saveDraft();render()};
  $('finish').onclick=async()=>{
    if(busy||locked)return;const value=evaluate(c,board);if(!value.complete)return;
    busy=true;render('Saving…');
    try{
      const result=official?await api('/api/finish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({day:c.day,board})}):{board:[...board],score:value.score};
      busy=false;showResult(result);
      if(official)data.result=shownResult;
    }catch(error){busy=false;render(error.message)}finally{busy=false}
  };
  function refreshModeControls(){
    refreshMode();
    $('delete').hidden=!official;
    $('switchMode').hidden=!data.official;
    $('practiceDates').hidden=official;
    $('practiceFilter').hidden=official;$('practiceLevel').value='all';
    $('practiceDate').textContent=practiceDay;
    $('practicePrev').dataset.atLimit=String(practiceDay<=firstPracticeDay);
    $('practiceNext').dataset.atLimit=String(practiceDay>=currentDay);
  }
  function openMode(practice){
    official=!!data.official&&!practice;locked=false;busy=false;history=[];
    c=challenge(official?currentDay:practiceDay);
    const hasSaved=official&&data.result!==null&&data.result!==undefined;
    const saved=hasSaved?validateSavedResult(c,data.result,data.ratingVersion??1):null;
    activeRatingVersion=saved?.ratingVersion??ratingVersionFor(c.day);
    board=[...c.base];shownResult=null;$('result').hidden=true;setShareStatus('');refreshModeControls();
    if(c.day===currentDay&&dayMessage==='A new daily challenge is ready. Open Home to play it.')setDayStatus('');
    setDraftStatus('');
    if(official&&data.resultError){
      locked=true;render('Your saved village is from a different puzzle. You can delete your saved result.');
    }else if(official&&data.submissionLocked&&!hasSaved){
      locked=true;render('Today’s result was deleted. Official play returns at 00:00 UTC; practice is available.');
    }else if(hasSaved){
      if(!saved){locked=true;render('Your saved village is from a different puzzle. You can delete your saved result.');}
      else showResult(saved,{record:false});
    }else{
      const draft=loadDraft();
      if(draft){board=draft;setDraftStatus('Draft restored from this device');}
      render();
    }
  }
  $('switchMode').onclick=()=>{if(!busy)openMode(official)};
  $('practicePrev').onclick=()=>{if(!busy&&practiceDay>firstPracticeDay){practiceDay=shiftDay(practiceDay,-1);writeLocal(PRACTICE_DAY_KEY,practiceDay);openMode(true)}};
  $('practiceNext').onclick=()=>{if(!busy&&practiceDay<currentDay){practiceDay=shiftDay(practiceDay,1);writeLocal(PRACTICE_DAY_KEY,practiceDay);openMode(true)}};
  $('practiceLevel').onchange=()=>{
    if(busy)return;const tier=$('practiceLevel').value;if(tier==='all')return;
    for(let i=0;i<7;i++){const day=shiftDay(currentDay,-i);if(challenge(day).difficulty===tier){practiceDay=day;writeLocal(PRACTICE_DAY_KEY,day);openMode(true);$('practiceLevel').value=tier;break}}
  };
  openPractice=day=>{if(!busy&&day>=firstPracticeDay&&day<=currentDay){practiceDay=day;writeLocal(PRACTICE_DAY_KEY,day);openMode(true)}};
  openDaily=()=>{if(busy)return;if(!data.official){practiceDay=currentDay;writeLocal(PRACTICE_DAY_KEY,practiceDay)}openMode(false)};
  refreshPalette();
  if(keepBoard){official=false;refreshModeControls();render(lastFeedback);renderResult()}
  else openMode(isPractice||!data.official);
  initialState();
}
function initialState(){
  document.querySelector('.boardcard').setAttribute('aria-busy',String(initializing));
  $('retryGame').hidden=!initialError;$('retryGame').disabled=initializing;
  for(const id of ['homePlay','homePractice','openProgress','openCommunity'])$(id).disabled=!c;
  if(!c){$('undo').disabled=true;$('reset').disabled=true}
  document.dispatchEvent(new Event('village:state'));
}
$('retryGame').onclick=init;
$('guide').hidden=readLocal(GUIDE_KEY)==='1';
$('dismissGuide').onclick=()=>{$('guide').hidden=true;writeLocal(GUIDE_KEY,'1')};
soundLabel();
$('sound').onclick=()=>{
  soundOn=!soundOn;const saved=writeLocal(SOUND_KEY,soundOn?'on':'off');soundLabel();
  document.dispatchEvent(new CustomEvent('village:preference',{detail:{message:saved?'Sound preference saved on this device.':'Sound changed for this view; device storage is unavailable.'}}));
  if(soundOn)playSound();
};
$('clearStreak').onclick=()=>{removeLocal(STREAK_KEY);showStreak()};
$('delete').onclick=async()=>{if(busy||!confirm(tr('Delete your saved Daily Village scores, boards and ranking entries? If you already submitted today, you can submit again at 00:00 UTC.')))return;try{await eraseAccountProgress()}catch{}};
$('help').onclick=()=>$('rules').showModal();
$('buildingRules').onclick=()=>$('rules').showModal();
$('focusIssue').onclick=()=>{
  if(!c||!board||locked||busy)return;
  const issue=evaluate(c,board).issues?.[0];if(!issue)return;
  const plot=$('board').children[issue.i];plot.focus({preventScroll:true});plot.scrollIntoView({block:'center',behavior:'auto'});
};
$('finish').setAttribute('aria-describedby','finishHint submissionNote');
// Localized guidance/errors can change the dock height. Keep enough scroll
// space for the final row instead of assuming one fixed English text height.
function sizeToolkit(){
  const height=Math.ceil(document.querySelector('.toolkit').getBoundingClientRect().height);
  document.documentElement.style.setProperty('--toolkit-height',`${height}px`);
  // Fall back to document flow when a tall dock would cover 44px board plots.
  document.documentElement.dataset.dock=innerHeight-height<304?'flow':'fixed';
}
new ResizeObserver(sizeToolkit).observe(document.querySelector('.toolkit'));
window.addEventListener('resize',sizeToolkit);
let copying=false;
$('share').onclick=async()=>{
  if(copying)return;copying=true;$('share').disabled=true;setShareStatus('Copying…');
  try{await navigator.clipboard.writeText($('sharetext').value);setShareStatus('Copied! Paste into a Reddit comment.')}
  catch{$('sharetext').focus();$('sharetext').select();setShareStatus('Select and copy the result manually.')}
  finally{copying=false;$('share').disabled=false}
};
$('language').onclick=()=>{language=language==='en'?'vi':'en';writeLocal(LANGUAGE_KEY,language);applyLanguage()};
const communityUI=initCommunityUI({api,tr,getState:()=>({day:serverDay,authenticated,mock,ready:!!c,error:initialError,busy:busy||initializing||!c}),playPractice:day=>openPractice(day),playDaily:()=>openDaily(),playSound,eraseAccount:eraseAccountProgress});
setInterval(tickDay,1000);
const resumeDay=()=>tickDay({resume:true});
document.addEventListener('visibilitychange',resumeDay);
for(const event of ['focus','pageshow','online','offline'])window.addEventListener(event,resumeDay);
applyLanguage();init();
