import {test,expect} from '@playwright/test';
import {uiSession} from '../fixtures/ui-session.mjs';
import {summaryKey} from '../../src/server/progress.mjs';

let session;
test.beforeEach(async({page})=>{session=await uiSession(page)});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'wait'});await session.close()});

test('actual handler summary corruption has localized progress failure and recovers without a fabricated calendar',async({page})=>{
  await session.seed();const key=summaryKey(session.day),raw=await session.storage.redis.hGet(key,session.user);
  session.storage.hashes.get(key).set(session.user,'{broken');
  await page.goto('/');await expect(page.locator('#result')).toBeVisible();await page.locator('#language').click();
  await page.locator('#openProgress').click();await expect(page.locator('#progressStatus')).toContainText('tạm thời không khả dụng');
  await expect(page.locator('#accountStats dd')).toHaveCount(0);await expect(page.locator('#calendar button')).toHaveCount(0);
  expect(await session.storage.redis.hGet(key,session.user)).toBe('{broken');
  session.storage.hashes.get(key).set(session.user,raw);await page.locator('#retryProgress').click();
  await expect(page.locator('#calendar button')).toHaveCount(30);await expect(page.locator('#calendar .completed')).toHaveCount(1);
});
test('actual handler community corruption clears earlier public rows and refresh restores real scores',async({page})=>{
  await session.seed({visible:true});const key=summaryKey(session.day),raw=await session.storage.redis.hGet(key,session.user);
  await page.goto('/');await page.locator('#openCommunity').click();await expect(page.locator('#rankings tr')).toHaveCount(1);
  session.storage.hashes.get(key).set(session.user,JSON.stringify({...JSON.parse(raw),ratingVersion:99}));
  await page.locator('#reloadCommunity').click();await expect(page.locator('#communityStatus')).toContainText('temporarily unavailable');
  await expect(page.locator('#rankings tr')).toHaveCount(0);await expect(page.locator('#communityTotals')).toHaveText('');
  session.storage.hashes.get(key).set(session.user,raw);await page.locator('#reloadCommunity').click();
  await expect(page.locator('#rankings tr')).toHaveCount(1);await expect(page.locator('#rankings')).toContainText(String(JSON.parse(raw).score));
  await expect(page.locator('#rankOptIn')).toBeChecked();
});
