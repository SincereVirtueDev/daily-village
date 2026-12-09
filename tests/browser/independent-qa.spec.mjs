import {test,expect} from '@playwright/test';
import {challenge,solve} from '../../public/engine.mjs';
import {uiSession} from '../fixtures/ui-session.mjs';
import {inspectVillage} from '../fixtures/independent-rules.mjs';

let session;
test.beforeEach(async({page})=>session=await uiSession(page));
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'wait'});await session.close()});

for(const invalid of [{},null,{ok:false}])test(`invalid HTTP-200 sharing acknowledgement ${JSON.stringify(invalid)} never confirms privacy`,async({page})=>{
  await session.seed({visible:true});await page.goto('/');await page.locator('#openCommunity').click();
  const checkbox=page.locator('#rankOptIn');await expect(checkbox).toBeChecked();await expect(checkbox).toBeEnabled();
  await page.route('**/api/progress',route=>route.fulfill({status:503,json:{error:'Unable to complete request. Please try again.'}}));
  await page.route('**/api/visibility',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(invalid)}));
  await checkbox.uncheck();await expect(page.locator('#makePrivate')).toBeVisible();
  expect(await checkbox.evaluate(el=>el.indeterminate)).toBe(true);await expect(checkbox).toBeDisabled();
  expect(JSON.parse(await session.storage.redis.hGet(`dv:v1:progress:${session.day}`,session.user)).public).toBe(true);
  await page.unroute('**/api/visibility');await page.locator('#makePrivate').click();await expect(page.locator('#visibilityStatus')).toContainText('private');
  expect(JSON.parse(await session.storage.redis.hGet(`dv:v1:progress:${session.day}`,session.user)).public).toBe(false);
});
test('invalid HTTP-200 erasure acknowledgement keeps the current view and reports failure',async({page})=>{
  await session.seed();await page.goto('/');const navigations=[];page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations.push(frame.url())});
  await page.route('**/api/delete-result',r=>r.fulfill({json:{ok:false}}));
  await page.locator('#openSettings').click();page.once('dialog',d=>d.accept());await page.locator('#eraseAccount').click();
  await expect(page.locator('#settingsStatus')).toContainText('invalid response');await expect(page.locator('#eraseAccount')).toBeEnabled();
  expect(navigations).toEqual([]);expect(await session.storage.redis.hLen(`dv:result:${session.day}`)).toBe(1);
});
for(const [width,entry,language] of [[320,'http://127.0.0.1:4173/','en'],[390,'http://127.0.0.1:4175/game.html','vi'],[1440,'http://127.0.0.1:4175/game.html','en']])test(`fresh player complete journey ${width}px ${language} ${entry}`,async({page})=>{
  await page.setViewportSize({width,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const c=challenge(session.day),board=solve(c),oracle=inspectVillage(c,board),positions=board.flatMap((tile,i)=>c.base[i]==='empty'&&tile!=='empty'?[i]:[]);
  await page.goto(entry);if(language==='vi')await page.locator('#language').click();
  await page.locator('#openHome').click();await page.locator('#homeRules').click();await expect(page.locator('#rules')).toBeVisible();
  await page.locator('.rules-start button').click();await page.locator('#openHome').click();await page.locator('#homePlay').click();
  const first=positions[0];await page.locator(`[data-tile="${board[first]}"]`).click();await page.locator('#board button').nth(first).click();
  await page.locator('#undo').click();await expect(page.locator('#budget')).toHaveText(`${c.budget}/${c.budget}`);
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/empty|trống/);
  await page.locator('#board button').nth(first).click();await page.reload();
  await expect(page.locator('#draftStatus')).toContainText(language==='vi'?'khôi phục':'restored');
  const draft=await page.evaluate(({day})=>JSON.parse(localStorage.getItem(`daily-village:draft:v1:${day}:daily`)),{day:session.day});expect(draft[first]).toBe(board[first]);
  for(const i of positions.slice(1)){await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click()}
  await expect(page.locator('#goals')).toHaveText('3/3');await expect(page.locator('#score')).toHaveText(String(oracle.points));
  await expect(page.locator('#budget')).toHaveText(`${oracle.left}/${c.budget}`);
  await page.locator('#finish').click();await expect(page.locator('#result')).toBeVisible();
  const stored=JSON.parse(await session.storage.redis.hGet(`dv:result:${session.day}`,session.user));expect(stored.board).toEqual(board);expect(stored.score).toBe(oracle.points);
  expect(session.requests.filter(r=>r.method==='POST'&&r.path==='/api/finish')).toHaveLength(1);
  await page.reload();await expect(page.locator('#result')).toBeVisible();await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
  await page.locator('#openCommunity').click();await expect(page.locator('#rankOptIn')).toBeEnabled();await page.locator('#rankOptIn').check();await expect(page.locator('#rankOptIn')).toBeEnabled();
  await expect(page.locator('#rankings tr')).toHaveCount(1);await expect(page.locator('#rankings td').last()).toHaveText(String(oracle.points));
  expect(JSON.parse(await session.storage.redis.hGet(`dv:v1:progress:${session.day}`,session.user)).public).toBe(true);
  await page.keyboard.press('Escape');await page.locator('#openSettings').click();await page.locator('#effectsSetting').check();await page.keyboard.press('Escape');
  await page.locator('#language').click();await page.reload();await expect(page.locator('#sound')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('html')).toHaveAttribute('lang',language==='en'?'vi':'en');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.exactCopiedText=text}}));
  await page.locator('#share').click();expect(await page.evaluate(()=>window.exactCopiedText)).toBe(await page.locator('#sharetext').inputValue());
  expect(await page.locator('#sharetext').inputValue()).not.toMatch(/home|farm|road|🏠|🟫|🌊/);
  await page.locator('#switchMode').click();await expect(page.locator('#result')).toBeHidden();await page.locator('#board button:not([disabled])').first().click();await page.reload();
  // Official result reopens on reload; archived/practice draft stays separate.
  await expect(page.locator('#result')).toBeVisible();await page.locator('#switchMode').click();await expect(page.locator('#draftStatus')).toContainText(/restored|khôi phục/);
  expect(session.requests.filter(r=>r.method==='POST'&&r.path==='/api/finish')).toHaveLength(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});
test('keyboard-only tutorial entry excludes background controls and appears in the Chromium accessibility tree',async({page})=>{
  await page.setViewportSize({width:320,height:844});await page.goto('/');await expect(page.locator('#board button')).toHaveCount(25);
  for(let i=0;i<20&&await page.evaluate(()=>document.activeElement.id)!=='help';i++)await page.keyboard.press('Tab');
  await expect(page.locator('#help')).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('#rules')).toBeVisible();
  const cdp=await page.context().newCDPSession(page),tree=await cdp.send('Accessibility.getFullAXTree');
  expect(tree.nodes.some(n=>!n.ignored&&n.role?.value==='dialog'&&n.name?.value==='How to play')).toBe(true);
  // Native modal tab cycling can briefly give focus to browser chrome (BODY).
  // Assert background exclusion rather than incorrectly treating that as escape.
  for(let i=0;i<30;i++){await page.keyboard.press('Tab');expect(await page.locator('#rules').evaluate(el=>document.activeElement===document.body||el.contains(document.activeElement))).toBe(true)}
  await page.locator('#help').evaluate(el=>el.focus());await expect(page.locator('#help')).not.toBeFocused();
  await page.keyboard.press('Escape');await expect(page.locator('#help')).toBeFocused();await cdp.detach();
});
