import {test,expect} from '@playwright/test';
import {uiSession} from '../fixtures/ui-session.mjs';

let session;
test.beforeEach(async({page})=>{session=await uiSession(page)});
test.afterEach(async({page})=>{
  await page.unrouteAll({behavior:'wait'});
  await session.close();
});

test('sharing retains the committed choice when the following profile refresh fails in either direction',async({page})=>{
  await session.seed();await page.goto('/');await page.locator('#openCommunity').click();
  const checkbox=page.locator('#rankOptIn');await expect(checkbox).toBeEnabled();
  let fail=true;
  await page.route('**/api/progress',async route=>fail?route.fulfill({status:503,json:{error:'Unable to complete request. Please try again.'}}):route.fallback());
  for(const visible of [true,false]){
    await checkbox.setChecked(visible);
    await expect(page.locator('#visibilityStatus')).toContainText(visible?'now included':'private');
    await expect(checkbox).toBeEnabled();await expect(checkbox).toBeChecked({checked:visible});
    const stored=JSON.parse(await session.storage.redis.hGet(`dv:v1:progress:${session.day}`,session.user));expect(stored.public).toBe(visible);
  }
  fail=false;
  const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/progress'&&response.ok());
  await page.locator('#reloadCommunity').click();
  await refreshed;
  await expect(checkbox).toBeEnabled();
  await expect(checkbox).not.toBeChecked();
});
test('an unconfirmed sharing write offers a safe private action even when reads remain unavailable',async({page})=>{
  await session.seed();await page.goto('/');await page.locator('#openCommunity').click();
  await expect(page.locator('#rankOptIn')).toBeEnabled();
  await page.route('**/api/progress',r=>r.fulfill({status:503,json:{error:'Unable to complete request. Please try again.'}}));
  await page.route('**/api/visibility',async route=>{
    if(route.request().postDataJSON().visible){await route.fetch({url:session.address+'/api/visibility'});await route.abort('failed')}
    else await route.fallback();
  });
  await page.locator('#rankOptIn').check();
  await expect(page.locator('#makePrivate')).toBeVisible();
  expect(await page.locator('#rankOptIn').evaluate(el=>el.indeterminate)).toBe(true);
  expect(JSON.parse(await session.storage.redis.hGet(`dv:v1:progress:${session.day}`,session.user)).public).toBe(true);
  await page.locator('#makePrivate').click();await expect(page.locator('#visibilityStatus')).toContainText('private');
  await expect(page.locator('#rankOptIn')).toBeEnabled();
  await expect(page.locator('#rankOptIn')).not.toBeChecked();
  expect(JSON.parse(await session.storage.redis.hGet(`dv:v1:progress:${session.day}`,session.user)).public).toBe(false);
});
test('profile loading and failures clear stale calendar, stats and achievements and support localized retry',async({page})=>{
  await session.seed();await page.goto('/');await page.locator('#openProgress').click();
  await expect(page.locator('#calendar .completed')).toHaveCount(1);await page.keyboard.press('Escape');
  let fail=true;await page.route('**/api/progress',route=>fail?route.fulfill({status:503,json:{error:'Unable to complete request. Please try again.'}}):route.fallback());
  await page.locator('#openProgress').click();await expect(page.locator('#progressStatus')).toContainText('Unable');
  await expect(page.locator('#calendar button')).toHaveCount(0);await expect(page.locator('#accountStats')).toBeEmpty();await expect(page.locator('#accountAwards')).toBeEmpty();
  await page.keyboard.press('Escape');await page.locator('#language').click();await page.locator('#openProgress').click();
  await expect(page.locator('#progressStatus')).toContainText('Không thể');
  fail=false;await page.locator('#retryProgress').click();await expect(page.locator('#calendar .completed')).toHaveCount(1);
  await expect(page.locator('#progressStatus')).toContainText('Tiến trình chính thức');
});
test('leaderboard period selection remains truthful while public data is loading or unavailable',async({page})=>{
  let release,started;const pending=new Promise(r=>{release=r}),reached=new Promise(r=>{started=r});
  await page.route('**/api/community',async route=>{started();await pending;await route.fulfill({status:503,json:{error:'Rankings are temporarily unavailable.'}})});
  try{
    await page.goto('/');await page.locator('#openCommunity').click();await reached;
    await page.locator('#weeklyRanking').click();await expect(page.locator('#weeklyRanking')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#dailyRanking')).toHaveAttribute('aria-pressed','false');
  }finally{release()}
  await expect(page.locator('#communityStatus')).toContainText('unavailable');
  await expect(page.locator('#rankings')).toBeEmpty();await expect(page.locator('#reloadCommunity')).toBeEnabled();
});
test('a failed daily load offers an actual retry instead of silently changing to practice',async({page})=>{
  let fail=true;await page.route('**/api/daily',route=>fail?route.fulfill({status:503,json:{error:'Unable to complete request. Please try again.'}}):route.fallback());
  await page.goto('/');await expect(page.locator('#mode')).toHaveText('Connection error');
  await expect(page.locator('#retryGame')).toBeVisible();await expect(page.locator('#homePlay')).toBeDisabled();
  await page.locator('#openHome').click();await expect(page.locator('#homeStatus')).toContainText('Try again');await page.keyboard.press('Escape');
  fail=false;await page.locator('#retryGame').click();await expect(page.locator('#mode')).toContainText('Local mock');
  await expect(page.locator('#board button')).toHaveCount(25);await expect(page.locator('#retryGame')).toBeHidden();
});
for(const kind of ['network','timeout','invalid-json'])test(`native ${kind} errors are localized and remain truthful after language changes`,async({page})=>{
  if(kind==='network')await page.route('**/api/progress',route=>route.abort('failed'));
  if(kind==='invalid-json')await page.route('**/api/progress',route=>route.fulfill({status:502,contentType:'text/html',body:'upstream error'}));
  if(kind==='timeout')await page.addInitScript(()=>{const fetch=window.fetch;window.fetch=(path,opts)=>path==='/api/progress'?Promise.reject(new DOMException('simulated native timeout','TimeoutError')):fetch(path,opts)});
  await page.goto('/');await page.locator('#language').click();await page.locator('#openProgress').click();
  const messages={network:['Không thể kết nối','Unable to connect'],timeout:['Yêu cầu quá thời gian','Request timed out'], 'invalid-json':['Máy chủ trả về','invalid response']};
  await expect(page.locator('#progressStatus')).toContainText(messages[kind][0]);await page.keyboard.press('Escape');
  await page.locator('#language').click();await page.locator('#openProgress').click();await expect(page.locator('#progressStatus')).toContainText(messages[kind][1]);
});
test('settings error text changes language and a failed account erase preserves progress',async({page})=>{
  await session.seed();await page.goto('/');
  await page.route('**/api/delete-result',route=>route.fulfill({status:503,json:{error:'Unable to complete request. Please try again.'}}));
  await page.locator('#openSettings').click();page.once('dialog',dialog=>dialog.accept());await page.locator('#eraseAccount').click();
  await expect(page.locator('#settingsStatus')).toContainText('Unable');await page.keyboard.press('Escape');
  await page.locator('#language').click();await page.locator('#openSettings').click();await expect(page.locator('#settingsStatus')).toContainText('Không thể');
  expect(await session.storage.redis.hLen(`dv:v1:progress:${session.day}`)).toBe(1);
});
test('daily loading disables unavailable actions while static help stays usable',async({page})=>{
  let release,started;const pending=new Promise(r=>{release=r}),reached=new Promise(r=>{started=r});
  await page.route('**/api/daily',async route=>{started();await pending;await route.fallback()});
  await page.goto('/');await reached;await expect(page.locator('.boardcard')).toHaveAttribute('aria-busy','true');
  await page.locator('#openHome').click();await expect(page.locator('#homePlay')).toBeDisabled();await expect(page.locator('#homePractice')).toBeDisabled();
  await expect(page.locator('#homeStatus')).toHaveText('Loading');
  await page.locator('#homeRules').click();await expect(page.locator('#rules')).toBeVisible();await page.keyboard.press('Escape');
  release();await expect(page.locator('#board button')).toHaveCount(25);await expect(page.locator('.boardcard')).toHaveAttribute('aria-busy','false');
  await page.locator('#openHome').click();await expect(page.locator('#homePlay')).toBeEnabled();
});
for(const endpoint of ['progress','community'])test(`malformed successful ${endpoint} data shows an error with a usable retry`,async({page})=>{
  await page.route(`**/api/${endpoint}`,route=>route.fulfill({json:endpoint==='progress'?{authenticated:true,days:1,streak:1,best:42,records:{},calendar:null,awards:[]}:{day:session.day,community:{completions:2,points:80,target:5},daily:{entries:null},weekly:{entries:[]}}}));
  await page.goto('/');await page.locator(endpoint==='progress'?'#openProgress':'#openCommunity').click();
  await expect(page.locator(endpoint==='progress'?'#progressStatus':'#communityStatus')).toContainText('invalid response');
  await expect(page.locator(endpoint==='progress'?'#retryProgress':'#reloadCommunity')).toBeEnabled();
});
test('a refreshed sharing message agrees with a change made in another session',async({page})=>{
  await session.seed();await page.goto('/');await page.locator('#openCommunity').click();await expect(page.locator('#rankOptIn')).toBeEnabled();
  await page.locator('#rankOptIn').check();await expect(page.locator('#rankOptIn')).toBeEnabled();
  const changed=await session.call(session.user,session.day,'POST','/api/visibility',{day:session.day,visible:false});expect(changed.status).toBe(200);
  await page.locator('#reloadCommunity').click();await expect(page.locator('#rankOptIn')).toBeEnabled();await expect(page.locator('#rankOptIn')).not.toBeChecked();
  await expect(page.locator('#visibilityStatus')).toContainText('private');
});
