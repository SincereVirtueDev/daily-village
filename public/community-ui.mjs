import {shiftDay} from './progression.mjs';
import {getThemePreference,setThemePreference} from './theme.mjs';
import {renderAwards} from './awards-ui.mjs';

const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const whole=value=>Number.isSafeInteger(value)&&value>=0;
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const invalidResponse='The server returned an invalid response. Please try again.';
function profilePayload(value){
  return object(value)&&typeof value.authenticated==='boolean'&&object(value.records)&&
    whole(value.days)&&value.days<=30&&whole(value.streak)&&value.streak<=30&&(value.best===null||whole(value.best))&&
    Array.isArray(value.awards)&&value.awards.every(a=>typeof a==='string')&&Array.isArray(value.calendar)&&value.calendar.length<=30&&
    value.calendar.every(r=>object(r)&&day(r.day)&&whole(r.score)&&[1,2,3].includes(r.stars))&&
    Object.values(value.records).every(r=>object(r)&&typeof r.public==='boolean');
}
function communityPayload(value){
  const ranking=r=>object(r)&&whole(r.players)&&(r.myRank===null||Number.isSafeInteger(r.myRank)&&r.myRank>0)&&
    Array.isArray(r.entries)&&r.entries.length<=20&&r.entries.every(e=>object(e)&&Number.isSafeInteger(e.rank)&&e.rank>0&&typeof e.village==='string'&&whole(e.score));
  return object(value)&&day(value.day)&&day(value.week)&&ranking(value.daily)&&ranking(value.weekly)&&
    object(value.community)&&whole(value.community.completions)&&whole(value.community.points)&&whole(value.community.target)&&value.community.target>0;
}

export function initCommunityUI({api,tr,getState,playPractice,playDaily,playSound,eraseAccount}){
  const $=id=>document.getElementById(id);
  let profile=null,community=null,period='daily',saving=false,error='',appearanceMessage='',settingsMessage='';
  let profileLoading=false,profileError='',profileRequest=0,communityRequest=0,communityLoading=false;
  let confirmedVisibility=null,pendingVisibility=null,attemptedVisibility=false,visibilityUncertain=false,visibilityMessage='';
  const show=id=>{if(id==='homeDialog')renderHome();$(id).showModal()};
  const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node};
  function renderHome(){
    const state=getState();for(const action of ['homePlay','homePractice'])$(action).disabled=state.busy;
    const messages=state.ready?[state.busy?'Saving…':'']:state.error?[state.error,'Close this view and choose Try again to load the village.']:['Loading'];
    $('homeStatus').textContent=messages.filter(Boolean).map(tr).join(' ');$('homeStatus').hidden=!$('homeStatus').textContent;
  }
  function renderProfile(){
    $('progressDialog').setAttribute('aria-busy',String(profileLoading));
    $('retryProgress').disabled=profileLoading;
    $('accountStats').replaceChildren();$('calendar').replaceChildren();$('accountAwards').replaceChildren();
    if(!profile){
      $('progressStatus').textContent=tr(profileLoading?'Loading':profileError||'Refresh to load your account progress.');
      updateVisibility();return;
    }
    $('progressStatus').textContent=tr(profile.authenticated?'Official account progress':'Sign in for official account progress. Practice is available to everyone.');
    if(getState().mock)$('progressStatus').textContent+=` · ${tr('Local mock')}`;
    $('accountStats').replaceChildren();
    for(const [label,value] of [['Completed days',profile.days],['Account streak',profile.streak],['Personal best',profile.best??'—']]){
      const item=document.createElement('div');item.append(text('dt',tr(label)),text('dd',value));$('accountStats').append(item);
    }
    $('calendar').replaceChildren();
    const today=getState().day,first=shiftDay(today,-29);
    for(let i=0;i<30;i++){
      const day=shiftDay(first,i),entry=profile.calendar.find(r=>r.day===day),button=document.createElement('button');
      button.append(text('span',day.slice(5)));
      if(entry){const stars=text('span','★'.repeat(entry.stars));stars.className='calendar-stars';stars.setAttribute('aria-hidden','true');button.append(stars)}
      button.type='button';button.className=`calendar-day${entry?' completed':''}`;
      button.setAttribute('aria-label',`${day}: ${entry?`${entry.score} ${tr('Points')}, ${entry.stars} ${tr('stars')}`:tr('Not completed')}`);
      button.onclick=()=>{$('progressDialog').close();playPractice(day)};$('calendar').append(button);
    }
    renderAwards($('accountAwards'),profile.awards,tr,'Complete an official village to begin your collection.');
    updateVisibility();
  }
  function updateVisibility(){
    $('rankOptIn').checked=saving&&pendingVisibility!==null?pendingVisibility:visibilityUncertain?attemptedVisibility:!!confirmedVisibility?.visible;
    $('rankOptIn').indeterminate=visibilityUncertain;
    $('rankOptIn').disabled=saving||profileLoading||visibilityUncertain||!confirmedVisibility||!getState().authenticated;
    $('makePrivate').hidden=!visibilityUncertain;
    $('makePrivate').disabled=saving||!getState().authenticated;
    $('visibilityStatus').textContent=[visibilityMessage,visibilityUncertain?'Sharing could not be confirmed. Refresh or make today’s result private.':'',profileError&&confirmedVisibility?'Profile refresh unavailable. Your last confirmed sharing choice is shown.':''].filter(Boolean).map(tr).join(' ');
    $('eraseAccount').disabled=!getState().authenticated||saving;
  }
  function renderCommunity(){
    $('communityPanel').setAttribute('aria-busy',String(communityLoading));
    $('dailyRanking').setAttribute('aria-pressed',String(period==='daily'));
    $('weeklyRanking').setAttribute('aria-pressed',String(period==='weekly'));
    $('communityStatus').textContent=error?tr(error):community?`${community.day} UTC${getState().mock?' · '+tr('Local mock'):''}`:tr('Loading');
    $('rankings').replaceChildren();
    if(!community){$('communityTotals').textContent='';$('personalRank').textContent='';$('communityMeter').value=0;$('communityMilestones').replaceChildren();return}
    const {completions,points,target}=community.community;
    $('communityTotals').textContent=`${tr('Community completions')}: ${completions} / ${target} · ${tr('Points')}: ${points}`;
    $('communityMeter').max=target;$('communityMeter').value=completions;
    $('communityMilestones').replaceChildren(...[[5,'Rice hamlet'],[10,'Bamboo grove'],[25,'Village gathering'],[50,'Harvest festival']].map(([goal,label])=>text('li',`${completions>=goal?'✓':'○'} ${tr(label)} · ${goal}`)));
    $('dailyRanking').setAttribute('aria-pressed',String(period==='daily'));
    $('weeklyRanking').setAttribute('aria-pressed',String(period==='weekly'));
    const ranking=community[period];
    $('personalRank').textContent=ranking.myRank?`${tr('Your rank')}: ${ranking.myRank}`:tr('Join the community rankings after an official completion.');
    if(!ranking.entries.length){const row=document.createElement('tr'),cell=text('td',tr('No shared results yet. Be the first village!'));cell.colSpan=3;row.append(cell);$('rankings').append(row)}
    for(const entry of ranking.entries){const row=document.createElement('tr');row.append(text('td',entry.rank),text('td',`${tr('Village')} ${entry.village}`),text('td',entry.score));$('rankings').append(row)}
  }
  async function loadProfile(){
    const request=++profileRequest;profile=null;profileLoading=true;profileError='';renderProfile();
    try{
      const value=await api('/api/progress');if(request!==profileRequest)return;
      if(!profilePayload(value))throw Error(invalidResponse);
      profile=value;
      const current=profile.records?.[getState().day];confirmedVisibility=current?{visible:current.public}:null;
      if(pendingVisibility===null)visibilityMessage=current?(current.public?'Your village is now included.':'Your village is private.'):(profile.authenticated?'Complete the official daily village first.':'Sign in required');
      visibilityUncertain=false;
    }catch(e){if(request===profileRequest)profileError=e.message||'Request failed';throw e}
    finally{if(request===profileRequest){profileLoading=false;renderProfile()}}
  }
  async function loadCommunity(){
    const request=++communityRequest;
    error='';community=null;communityLoading=true;renderCommunity();$('reloadCommunity').disabled=true;
    const [,ranking]=await Promise.allSettled([loadProfile(),api('/api/community')]);
    if(request!==communityRequest)return;
    if(ranking.status==='fulfilled'){if(communityPayload(ranking.value))community=ranking.value;else error=invalidResponse}
    else error=ranking.reason?.message||'Request failed';
    communityLoading=false;renderCommunity();$('reloadCommunity').disabled=false;
  }
  $('openHome').onclick=()=>show('homeDialog');
  $('homePlay').onclick=()=>{$('homeDialog').close();playDaily()};
  $('homePractice').onclick=()=>{$('homeDialog').close();playPractice(getState().day)};
  $('homeRules').onclick=()=>{$('homeDialog').close();show('rules')};
  const refreshProfile=async()=>{try{await loadProfile()}catch{/* Rendered by loadProfile, with a real retry. */}};
  $('openProgress').onclick=()=>{show('progressDialog');refreshProfile()};
  $('retryProgress').onclick=refreshProfile;
  $('openCommunity').onclick=()=>{show('communityDialog');loadCommunity()};
  $('reloadCommunity').onclick=loadCommunity;
  for(const [id,value] of [['dailyRanking','daily'],['weeklyRanking','weekly']])$(id).onclick=()=>{period=value;renderCommunity()};
  async function changeVisibility(visible){
    if(saving)return;
    ++profileRequest;profileLoading=false;saving=true;pendingVisibility=attemptedVisibility=visible;visibilityMessage='Updating sharing…';updateVisibility();
    try{
      await api('/api/visibility',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({day:getState().day,visible})});
      confirmedVisibility={visible};visibilityUncertain=false;pendingVisibility=null;
      visibilityMessage=visible?'Your village is now included.':'Your village is private.';updateVisibility();
      await loadCommunity();if(visible)playSound('achievement');
    }catch(e){
      visibilityMessage=e.message||'Request failed';visibilityUncertain=true;confirmedVisibility=null;profile=null;renderProfile();
    }
    finally{saving=false;pendingVisibility=null;updateVisibility()}
  }
  $('rankOptIn').onchange=()=>changeVisibility($('rankOptIn').checked);
  $('makePrivate').onclick=()=>changeVisibility(false);
  $('openSettings').onclick=()=>{
    $('appearanceSetting').value=getThemePreference();
    $('effectsSetting').checked=$('sound').getAttribute('aria-pressed')==='true';
    $('motionSetting').checked=document.documentElement.dataset.motion==='reduce';
    updateVisibility();show('settingsDialog');
  };
  $('appearanceSetting').onchange=()=>{
    const saved=setThemePreference($('appearanceSetting').value);
    appearanceMessage=saved?'Appearance saved on this device.':'Appearance changed for this view; device storage is unavailable.';
    $('appearanceStatus').textContent=tr(appearanceMessage);
  };
  document.addEventListener('village:theme',()=>{$('appearanceSetting').value=getThemePreference()});
  $('effectsSetting').onchange=()=>{if($('effectsSetting').checked!==($('sound').getAttribute('aria-pressed')==='true'))$('sound').click()};
  document.addEventListener('village:sound',()=>{$('effectsSetting').checked=$('sound').getAttribute('aria-pressed')==='true'});
  $('motionSetting').onchange=()=>{
    const value=$('motionSetting').checked?'reduce':'system';document.documentElement.dataset.motion=value;
    try{localStorage.setItem('daily-village:motion:v1',value);settingsMessage='Motion preference saved on this device.'}
    catch{settingsMessage='Motion changed for this view; device storage is unavailable.'}
    $('settingsStatus').textContent=tr(settingsMessage);
  };
  document.addEventListener('village:preference',event=>{settingsMessage=event.detail.message;$('settingsStatus').textContent=tr(settingsMessage)});
  try{document.documentElement.dataset.motion=localStorage.getItem('daily-village:motion:v1')||'system'}catch{}
  $('eraseAccount').onclick=async()=>{
    if(saving||getState().busy||!confirm(tr('Delete your saved Daily Village scores, boards and ranking entries? If you already submitted today, you can submit again at 00:00 UTC.')))return;
    saving=true;updateVisibility();
    try{await eraseAccount()}
    catch(e){settingsMessage=e.message||'Request failed';$('settingsStatus').textContent=tr(settingsMessage);saving=false;updateVisibility()}
  };
  $('eraseDevice').onclick=()=>{
    if(!confirm(tr('Clear Daily Village drafts and settings from this device?')))return;
    try{for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith('daily-village:'))localStorage.removeItem(key)}location.reload()}
    catch{settingsMessage='Device storage is unavailable.';$('settingsStatus').textContent=tr(settingsMessage)}
  };
  document.addEventListener('village:state',renderHome);
  document.addEventListener('village:language',()=>{renderHome();renderProfile();renderCommunity();$('appearanceStatus').textContent=tr(appearanceMessage);$('settingsStatus').textContent=tr(settingsMessage)});
  return {
    isSaving:()=>saving,
    resetDay(){
      ++profileRequest;++communityRequest;
      profile=null;community=null;profileError='';error='';profileLoading=false;communityLoading=false;
      confirmedVisibility=null;visibilityUncertain=false;visibilityMessage='';
      $('reloadCommunity').disabled=false;renderProfile();renderCommunity();
    },
  };
}
