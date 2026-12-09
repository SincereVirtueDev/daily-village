import { test, expect } from '@playwright/test';
import { challenge, evaluate, solve, neighbors } from '../../public/engine.mjs';

test('mobile practice completes without revealing its solution', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator('#board button')).toHaveCount(25);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('#rules')).toBeVisible();
  await page.getByRole('button', { name: "Let's build" }).click();
  const day = (await page.locator('#date').innerText()).match(/\d{4}-\d{2}-\d{2}/)[0];
  const c = challenge(day), solution = solve(c);
  expect(solution).not.toBeNull();
  for (let i = 0; i < solution.length; i++) {
    if (c.base[i] !== 'empty' || solution[i] === 'empty') continue;
    await page.locator(`[data-tile="${solution[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await expect(page.locator('#finish')).toBeEnabled();
  const value=evaluate(c,solution),base=value.ready.home*6+value.ready.farm*5+value.ready.tree*3;
  await expect(page.locator('#scoreBreakdown dt')).toHaveText(['Buildings','Bamboo bonus','Total score']);
  await expect(page.locator('#scoreBreakdown dd')).toHaveText([String(base),`+${value.score-base}`,String(value.score)]);
  await page.locator('#finish').click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#sharetext')).toHaveValue(/village points/);
  expect(await page.locator('#sharetext').inputValue()).not.toContain('🏠');
});

test('keyboard placement can be undone and reset', async ({ page }) => {
  await page.goto('/');
  const tile = page.locator('#board button:not([disabled])').first();
  await tile.focus();
  await page.keyboard.press('Enter');
  await expect(tile).toBeFocused();
  await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('#undo').click();
  await expect(page.locator('#undo')).toBeDisabled();
  await tile.click();
  await page.locator('#reset').click();
  await expect(page.locator('#undo')).toBeEnabled();
});

test('sound starts off and can be toggled with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const sound = page.getByRole('button', { name: 'Sound off' });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(page.getByRole('button', { name: 'Sound on' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sound on' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Sound on' }).click();
  await expect(page.getByRole('button', { name: 'Sound off' })).toHaveAttribute('aria-pressed', 'false');
});

test('construction feedback respects reduced motion',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  const tile=page.locator('#board button:not([disabled])').first();
  await tile.click();
  await expect(tile).toHaveClass(/placed/);
  const duration=await tile.locator('svg').evaluate(element=>getComputedStyle(element).animationDuration);
  expect(parseFloat(duration)).toBeLessThan(0.001);
});

// These intercept the API to test the client only; they do not exercise Reddit or Redis.
test('saved official result reloads and locks the board', async ({ page }) => {
  const day='2026-11-30', c=challenge(day), board=solve(c);
  await page.route('**/api/daily', route=>route.fulfill({json:{day,official:true,result:{board,score:42}}}));
  await page.goto('/');
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#summary')).toContainText('42 village points');
  await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#delete')).toBeVisible();
});

test('official submission errors leave the board editable', async ({ page }) => {
  const day='2026-11-30', c=challenge(day), board=solve(c);
  await page.route('**/api/daily', route=>route.fulfill({json:{day,official:true,result:null}}));
  await page.route('**/api/finish', route=>route.fulfill({status:409,json:{error:'The daily challenge changed. Reload to play today.'}}));
  await page.goto('/');
  for (let i=0;i<board.length;i++) {
    if (c.base[i]!=='empty'||board[i]==='empty') continue;
    await page.locator(`[data-tile="${board[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();
  await expect(page.locator('#feedback')).toContainText('daily challenge changed');
  await expect(page.locator('#finish')).toBeEnabled();
  await expect(page.locator('#result')).toBeHidden();
});

test('official submission locks mode switching until the response completes',async({page})=>{
  const day='2026-11-30',c=challenge(day),board=solve(c);
  let release,started;
  const pending=new Promise(resolve=>{release=resolve});
  const submitted=new Promise(resolve=>{started=resolve});
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:true,result:null}}));
  await page.route('**/api/finish',async route=>{
    started();await pending;
    await route.fulfill({json:{board,score:evaluate(c,board).score}});
  });
  await page.goto('/');
  for(let i=0;i<board.length;i++){
    if(c.base[i]!=='empty'||board[i]==='empty')continue;
    await page.locator(`[data-tile="${board[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();
  await submitted;
  await expect(page.getByRole('button',{name:'Try practice'})).toBeDisabled();
  await expect(page.locator('#delete')).toBeDisabled();
  release();
  await expect(page.locator('#summary')).toContainText('Reddit daily result');
  await expect(page.getByRole('button',{name:'Try practice'})).toBeEnabled();
  await page.getByRole('button',{name:'Try practice'}).click();
  await expect(page.locator('#mode')).toContainText('Practice');
});

test('layout fits narrow and tablet widths', async ({ page }) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({width,height:850});
    await page.goto('/');
    await expect(page.locator('#board button')).toHaveCount(25);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('desktop practice can complete a puzzle using accessible controls', async ({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  const day=(await page.locator('#date').innerText()).match(/\d{4}-\d{2}-\d{2}/)[0];
  const c=challenge(day), board=solve(c);
  await expect(page.getByRole('button',{name:'How to play'})).toBeVisible();
  for(let i=0;i<board.length;i++){
    if(c.base[i]!=='empty'||board[i]==='empty') continue;
    await page.locator(`[data-tile="${board[i]}"]`).click();
    const square=page.locator('#board button').nth(i);
    await expect(square).toHaveAttribute('aria-label',/./);
    await square.focus();
    await page.keyboard.press('Enter');
  }
  await page.locator('#finish').click();
  await expect(page.locator('#summary')).toContainText('Practice result');
});

test('practice completion is not described as saved', async ({ page }) => {
  const day='2026-11-30', c=challenge(day), board=solve(c);
  await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
  await page.route('**/api/daily', route=>route.fulfill({json:{day,official:false}}));
  await page.goto('/');
  for (let i=0;i<board.length;i++) {
    if (c.base[i]!=='empty'||board[i]==='empty') continue;
    await page.locator(`[data-tile="${board[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();
  await expect(page.locator('#feedback')).toHaveText('Practice complete.');
  await expect(page.locator('#summary')).toContainText('Practice result');
  await expect(page.locator('#sharetext')).toHaveValue(/Practice/);
  await expect(page.locator('#streak')).toContainText('1-day streak · on this device');
  await page.locator('#clearStreak').click();
  await expect(page.locator('#streak')).toBeHidden();
});

test('local signed-in mock saves, reloads and deletes through the real preview API', async ({ page }) => {
  await page.goto('http://127.0.0.1:4174/');
  await expect(page.locator('#mode')).toContainText('Local mock');
  const day=(await page.locator('#date').innerText()).match(/\d{4}-\d{2}-\d{2}/)[0];
  const c=challenge(day),board=solve(c);
  for (let i=0;i<board.length;i++) {
    if (c.base[i]!=='empty'||board[i]==='empty') continue;
    await page.locator(`[data-tile="${board[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();
  await expect(page.locator('#summary')).toContainText('Local mock result');
  await page.reload();
  await expect(page.locator('#summary')).toContainText('Local mock result');
  await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
  await expect(page.locator('#delete')).toHaveAccessibleName('Delete Daily Village progress');
  let prompt;
  page.once('dialog',async dialog=>{prompt=dialog.message();await dialog.dismiss()});
  await page.locator('#delete').click();
  expect(prompt).toContain('Daily Village scores, boards and ranking entries');
  expect(prompt).toContain('If you already submitted today');
  await expect(page.locator('#summary')).toContainText('Local mock result');
  page.once('dialog', dialog=>dialog.accept());
  await page.locator('#delete').click();
  await expect(page.locator('#result')).toBeHidden();
  await expect(page.locator('#feedback')).toContainText('Official play returns at 00:00 UTC');
  await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
  await page.locator('#switchMode').click();
  await expect(page.locator('#mode')).toContainText('Practice');
  await expect(page.locator('#board button:not([disabled])').first()).toBeVisible();
});


test('quick start can be dismissed and the choice is remembered', async ({page})=>{
  await page.goto('/');
  await expect(page.locator('#guide')).toBeVisible();
  await page.getByRole('button',{name:'Dismiss quick start'}).click();
  await page.reload();
  await expect(page.locator('#guide')).toBeHidden();
});

test('quick start responds to building selection and first placement',async({page})=>{
  const day='2026-12-02',c=challenge(day);
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:false}}));
  await page.goto('/');
  await expect(page.locator('#guideText')).toContainText('Choose a building');
  await page.locator('[data-tile="farm"]').click();
  await expect(page.locator('#guideText')).toContainText('tap an empty square');
  await expect(page.locator('#tileInfo')).toContainText('pond or well');
  const dry=c.base.findIndex((tile,i)=>tile==='empty'&&!neighbors(i).some(j=>c.base[j]==='pond'));
  expect(dry).toBeGreaterThanOrEqual(0);
  await page.locator('#board button').nth(dry).click();
  await expect(page.locator('#guideText')).toContainText('Find problem');
  await page.locator('[data-tile="tree"]').click();
  await expect(page.locator('#tileInfo')).toContainText('house bonus');
});


test('arrow keys move focus between editable squares without wrapping',async({page})=>{
  await page.goto('/');
  const buttons=page.locator('#board button');
  await expect(buttons).toHaveCount(25);
  const pair=await buttons.evaluateAll(items=>{
    for(let y=0;y<5;y++){const open=[];for(let x=0;x<5;x++)if(!items[y*5+x].disabled)open.push(y*5+x);if(open.length>1)return open.slice(0,2)}
    return null;
  });
  expect(pair).not.toBeNull();
  await buttons.nth(pair[0]).focus();
  await page.keyboard.press('ArrowRight');
  await expect(buttons.nth(pair[1])).toBeFocused();
});

test('an incompatible saved result does not crash or permit a new submission',async({page})=>{
  await page.route('**/api/daily',route=>route.fulfill({json:{day:'2026-11-30',official:true,result:{board:Array(25).fill('empty'),score:10}}}));
  await page.goto('/');
  await expect(page.locator('#feedback')).toContainText('saved village is from a different puzzle');
  await expect(page.locator('#finish')).toBeDisabled();
  await expect(page.locator('#delete')).toBeVisible();
  await expect(page.locator('#result')).toBeHidden();
});


test('mobile toolkit remains available while placing a lower-row tile',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.locator('#board button').first().waitFor();
  await page.locator('#board').evaluate(element=>window.scrollTo(0,element.getBoundingClientRect().top+window.scrollY-90));
  const toolkit=page.locator('.toolkit');
  await expect(toolkit).toBeVisible();
  const box=await toolkit.boundingBox();
  expect(box.y+box.height).toBeLessThanOrEqual(844);
  await page.locator('[data-tile="tree"]').click();
  const target=page.locator('#board button:not([disabled])').last();
  await target.click();
  await expect(target).toHaveAttribute('aria-label',/Bamboo/);
});
