import { test, expect } from '@playwright/test';
import { challenge, solve } from '../../public/engine.mjs';

test('daily and practice drafts restore independently without submitting practice', async ({ page }) => {
  const day='2026-11-30', c=challenge(day), solution=solve(c);
  let submissions=0;
  await page.route('**/api/daily', route=>route.fulfill({json:{day,official:true,result:null}}));
  await page.route('**/api/finish', route=>{submissions++;return route.fulfill({status:500,json:{error:'Unexpected submission'}})});
  await page.goto('/');
  const first=c.base.findIndex(tile=>tile==='empty');
  await page.locator('#board button').nth(first).click();
  await expect(page.locator('#draftStatus')).toContainText('saved on this device');
  await page.getByRole('button',{name:'Try practice'}).click();
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/empty/);
  for(let i=0;i<solution.length;i++){
    if(c.base[i]!=='empty'||solution[i]==='empty')continue;
    await page.locator(`[data-tile="${solution[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();
  await expect(page.locator('#summary')).toContainText('Practice result');
  expect(submissions).toBe(0);
  await page.getByRole('button',{name:'Back to daily'}).click();
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/House/);
  await page.reload();
  await expect(page.locator('#draftStatus')).toContainText('restored from this device');
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/House/);
});

test('a malformed or illegal saved draft is ignored', async ({page})=>{
  const day='2026-11-30',c=challenge(day);
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:false}}));
  await page.addInitScript(({day})=>{
    localStorage.setItem(`daily-village:draft:v1:${day}:practice`,JSON.stringify(Array(25).fill('home')));
    localStorage.setItem('daily-village:draft:v1:2020-01-01:daily','old');
  },{day});
  await page.goto('/');
  await expect(page.locator('#board button')).toHaveCount(25);
  await expect(page.locator('#budget')).toHaveText(`${c.budget}/${c.budget}`);
  await expect(page.locator('#draftStatus')).toBeEmpty();
  expect(await page.evaluate(()=>localStorage.getItem('daily-village:draft:v1:2020-01-01:daily'))).toBeNull();
});

test('practice can revisit earlier villages without changing today’s official puzzle',async({page})=>{
  const day='2026-11-30',previous='2026-11-29';
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:true,result:null}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Try practice'}).click();
  await expect(page.getByRole('button',{name:'Later →'})).toBeDisabled();
  await page.getByRole('button',{name:'← Earlier'}).click();
  await expect(page.locator('#practiceDate')).toHaveText(previous);
  await expect(page.locator('#budget')).toHaveText(`${challenge(previous).budget}/${challenge(previous).budget}`);
  const first=challenge(previous).base.findIndex(tile=>tile==='empty');
  await page.locator('#board button').nth(first).click();
  await page.getByRole('button',{name:'Back to daily'}).click();
  await expect(page.locator('#date')).toContainText(day);
  await page.getByRole('button',{name:'Try practice'}).click();
  await expect(page.locator('#practiceDate')).toHaveText(previous);
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/House/);
  await page.reload();
  await page.getByRole('button',{name:'Try practice'}).click();
  await expect(page.locator('#practiceDate')).toHaveText(previous);
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/House/);
});
