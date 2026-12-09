import {test,expect} from '@playwright/test';
import {challenge,solve} from '../../public/engine.mjs';

test('Vietnamese language selection survives reload and preserves the board',async({page})=>{
  const day='2026-11-30',c=challenge(day);
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:false}}));
  await page.setViewportSize({width:320,height:800});
  await page.goto('/');
  const first=c.base.findIndex(tile=>tile==='empty');
  await page.locator('#board button').nth(first).click();
  await page.getByRole('button',{name:'Switch language to Vietnamese'}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','vi');
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/Nhà/);
  await expect(page.locator('#tileInfo')).toContainText('Nhà:');
  await expect(page.getByRole('button',{name:'Cách chơi'})).toBeVisible();
  await page.getByRole('button',{name:'Cách chơi'}).click();
  await expect(page.locator('#rules')).toContainText('Mỗi ngày lúc 00:00 UTC');
  await page.getByRole('button',{name:'Bắt đầu xây'}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','vi');
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/Nhà/);
  await page.getByRole('button',{name:'Chuyển ngôn ngữ sang tiếng Anh'}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',/House/);
});

test('Vietnamese practice sharing is localized and does not reveal the board',async({page})=>{
  const day='2026-11-30',c=challenge(day),solution=solve(c);
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:false}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Switch language to Vietnamese'}).click();
  await expect(page.locator('#scoreBreakdown')).toContainText('Điểm thưởng từ tre');
  for(let i=0;i<solution.length;i++){
    if(c.base[i]!=='empty'||solution[i]==='empty')continue;
    await page.locator(`[data-tile="${solution[i]}"]`).click();
    await page.locator('#board button').nth(i).click();
  }
  await page.getByRole('button',{name:'Hoàn tất ngôi làng'}).click();
  await expect(page.locator('#summary')).toContainText('Kết quả chơi thử');
  await expect(page.getByRole('heading',{name:'Thành tích của ngôi làng này'})).toBeVisible();
  await expect(page.locator('#highlights')).toContainText('Người dựng làng');
  await expect(page.locator('#sharetext')).toHaveValue(/điểm làng/);
  expect(await page.locator('#sharetext').inputValue()).not.toContain('🏠');
  await page.getByRole('button',{name:'Chuyển ngôn ngữ sang tiếng Anh'}).click();
  await expect(page.getByRole('heading',{name:'Achievements for this village'})).toBeVisible();
  await expect(page.locator('#highlights')).toContainText('Village builder');
});
