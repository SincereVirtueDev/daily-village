import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {createMemoryRedis} from '../../scripts/memory-redis.mjs';
import {createHandler} from '../../src/server/handler.mjs';
import {challenge,solve,evaluate} from '../../public/engine.mjs';

// Real request handler over local HTTP; Reddit identity and Redis are doubles.
let server,address,storage,currentNow;
const day='2026-11-30',c=challenge(day),board=solve(c);
test.beforeEach(async({page})=>{
  storage=createMemoryRedis();
  currentNow=new Date(`${day}T12:00:00Z`);
  server=createServer(createHandler({redis:storage.redis,getUser:()=> 't2_browser',getNow:()=>currentNow,mock:true}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));address=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/api/**',async route=>{const response=await route.fetch({url:address+new URL(route.request().url()).pathname});await route.fulfill({response})});
});
test.afterEach(async()=>{await new Promise(resolve=>server.close(resolve))});
async function seed(){
  const response=await fetch(address+'/api/finish',{method:'POST',body:JSON.stringify({day,board})});expect(response.status).toBe(200);
}
test('official gameplay earns stars, joins rankings explicitly and opens calendar practice',async({page})=>{
  await page.setViewportSize({width:375,height:812});await page.goto('/');
  for(let i=0;i<25;i++)if(c.base[i]==='empty'&&board[i]!=='empty'){
    await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();await expect(page.locator('#starRating')).toContainText('/3 stars');
  await page.getByRole('button',{name:'Community',exact:true}).click();
  await expect(page.locator('#rankings')).toContainText('No shared results');
  await page.locator('#rankOptIn').check();await expect(page.locator('#personalRank')).toHaveText('Your rank: 1');
  await expect(page.locator('#rankings')).toContainText(String(evaluate(c,board).score));
  expect(await page.locator('#communityDialog').innerText()).not.toContain('t2_browser');
  await page.locator('#weeklyRanking').click();await expect(page.locator('#weeklyRanking')).toHaveAttribute('aria-pressed','true');
  await page.locator('#communityDialog').getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'My village',exact:true}).click();
  await expect(page.locator('#accountStats')).toContainText('Personal best');
  await expect(page.locator('#calendar .completed')).toHaveCount(1);await expect(page.locator('#calendar button')).toHaveCount(30);
  await page.locator('#calendar button').first().click();await expect(page.locator('#mode')).toContainText('Practice');
  await expect(page.locator('#result')).toBeHidden();
});
test('settings deletes account history and public contributions through the API',async({page})=>{
  await seed();const shared=await fetch(address+'/api/visibility',{method:'POST',body:JSON.stringify({day,visible:true})});expect(shared.status).toBe(200);
  await page.goto('/');await page.getByRole('button',{name:'Settings',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Delete account progress',exact:true}).click();
  await expect(page.locator('#result')).toBeHidden();
  await expect(page.locator('#feedback')).toContainText('Official play returns at 00:00 UTC');
  await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
  await page.getByRole('button',{name:'Community',exact:true}).click();await expect(page.locator('#rankings')).toContainText('No shared results');
  expect([...storage.hashes.entries()].filter(([key])=>key!==`dv:v2:participation:${day}`).some(([,hash])=>hash.has('t2_browser'))).toBe(false);
  expect(await storage.redis.hGet(`dv:v2:participation:${day}`,'t2_browser')).toBe('1');
});

test('a stale page cannot share a different UTC day’s result',async({page})=>{
  await seed();await page.goto('/');
  await page.getByRole('button',{name:'Community',exact:true}).click();
  await expect(page.locator('#rankOptIn')).toBeEnabled();
  const next='2026-12-01';currentNow=new Date(`${next}T00:00:01Z`);
  const saved=await fetch(address+'/api/finish',{method:'POST',body:JSON.stringify({day:next,board:solve(challenge(next))})});expect(saved.status).toBe(200);
  const submitted=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/visibility');
  await page.locator('#rankOptIn').check();
  expect((await submitted).postDataJSON()).toEqual({day,visible:true});
  await expect(page.locator('#visibilityStatus')).toContainText('daily challenge changed');
  for(const date of [day,next])expect(JSON.parse(await storage.redis.hGet(`dv:v1:progress:${date}`,'t2_browser')).public).toBe(false);
});
test('Vietnamese dialogs fit 320px and manual motion preference survives reload',async({page})=>{
  await page.setViewportSize({width:320,height:700});await page.goto('/');
  await page.getByRole('button',{name:'Switch language to Vietnamese'}).click();
  await page.getByRole('button',{name:'Cài đặt',exact:true}).click();await page.locator('#motionSetting').check();
  await expect(page.locator('html')).toHaveAttribute('data-motion','reduce');
  expect(await page.locator('#settingsDialog').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-motion','reduce');
  await page.getByRole('button',{name:'Làng của tôi',exact:true}).click();await expect(page.locator('#progressStatus')).toContainText('Tiến trình chính thức');
  expect(await page.locator('#progressDialog').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');await expect(page.locator('#openProgress')).toBeFocused();
});
test('community fetch errors clear old totals and can be retried',async({page})=>{
  await page.goto('/');await page.locator('#openCommunity').click();await expect(page.locator('#communityTotals')).toContainText('Community completions: 0');
  await page.route('**/api/community',route=>route.fulfill({status:503,json:{error:'Rankings are temporarily unavailable.'}}));
  await page.locator('#reloadCommunity').click();await expect(page.locator('#communityStatus')).toHaveText('Rankings are temporarily unavailable.');
  await expect(page.locator('#communityTotals')).toHaveText('');await expect(page.locator('#rankings')).toHaveText('');
  await expect(page.locator('#reloadCommunity')).toBeEnabled();
});
test('offline official submission remains disabled and practice drafts remain usable',async({page,context})=>{
  await page.goto('/');
  for(let i=0;i<25;i++)if(c.base[i]==='empty'&&board[i]!=='empty'){
    await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click();
  }
  await expect(page.locator('#finish')).toBeEnabled();await context.setOffline(true);
  await expect(page.locator('#connection')).toBeVisible();await expect(page.locator('#finish')).toBeDisabled();
  await page.locator('#switchMode').click();await expect(page.locator('#mode')).toContainText('Practice');
  await page.locator('#board button:not([disabled])').first().click();await expect(page.locator('#draftStatus')).toContainText('Draft saved');
  await context.setOffline(false);
});

test('practice difficulty selects a dated tier without changing the official puzzle',async({page})=>{
  await page.goto('/');await page.locator('#switchMode').click();
  await page.locator('#practiceLevel').selectOption('Tight');await expect(page.locator('#mode')).toContainText('Hard');
  const hardDay=await page.locator('#practiceDate').innerText();expect(challenge(hardDay).difficulty).toBe('Tight');
  await page.locator('#practiceLevel').selectOption('Generous');await expect(page.locator('#mode')).toContainText('Easy');
  await page.locator('#switchMode').click();await expect(page.locator('#date')).toContainText(day);
  await expect(page.locator('#practiceFilter')).toBeHidden();
});

test('focused placement preview distinguishes connected and unconnected houses',async({page})=>{
  await page.goto('/');
  const good=c.base.findIndex((t,i)=>t==='empty'&&[i-5,i+5,i%5?i-1:-1,i%5<4?i+1:-1].some(j=>c.base[j]==='road'));
  const bad=c.base.findIndex((t,i)=>t==='empty'&&![i-5,i+5,i%5?i-1:-1,i%5<4?i+1:-1].some(j=>c.base[j]==='road'));
  await page.locator('#board button').nth(good).focus();await expect(page.locator('#board button').nth(good)).toHaveAttribute('aria-description','Valid placement');
  await page.locator('#board button').nth(bad).focus();await expect(page.locator('#board button').nth(bad)).toHaveAttribute('aria-description','This placement needs attention');
});
