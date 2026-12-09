import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {uiSession} from '../fixtures/ui-session.mjs';
import {translate} from '../../public/locales.mjs';

let session;
test.beforeEach(async({page})=>{session=await uiSession(page)});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'wait'});await session.close()});

test('all thirty calendar dates navigate to the matching practice without official writes',async({page})=>{
  await session.seed();await page.goto('/');
  for(let i=0;i<30;i++){
    await page.locator('#openProgress').click();await expect(page.locator('#calendar button')).toHaveCount(30);
    const button=page.locator('#calendar button').nth(i),date=(await button.getAttribute('aria-label')).slice(0,10);
    await button.click();await expect(page.locator('#practiceDate')).toHaveText(date);await expect(page.locator('#mode')).toContainText('Practice');
  }
  expect(session.requests.filter(r=>r.method==='POST')).toEqual([]);
  expect(await session.storage.redis.hLen(`dv:result:${session.day}`)).toBe(1);
});
test('copy waits truthfully and falls back to selected spoiler-safe text when clipboard is denied',async({page})=>{
  await session.seed();await page.goto('/');await expect(page.locator('#result')).toBeVisible();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>new Promise(resolve=>{window.copiedText=value;window.releaseCopy=resolve})}}));
  await page.locator('#share').click();await expect(page.locator('#share')).toBeDisabled();await expect(page.locator('#shareStatus')).toHaveText('Copying…');
  const text=await page.locator('#sharetext').inputValue();expect(await page.evaluate(()=>window.copiedText)).toBe(text);expect(text).not.toMatch(/🏠|🟫|🌊/);
  await page.evaluate(()=>window.releaseCopy());await expect(page.locator('#shareStatus')).toContainText('Copied!');await expect(page.locator('#share')).toBeEnabled();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new DOMException('denied','NotAllowedError'))}}));
  await page.locator('#share').click();await expect(page.locator('#sharetext')).toBeFocused();
  expect(await page.locator('#sharetext').evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([0,text.length]);
  await page.locator('#language').click();await expect(page.locator('#shareStatus')).toContainText('sao chép kết quả thủ công');
});
test('device erase supports cancel, preserves unrelated storage and never erases the account',async({page})=>{
  await session.seed();await page.goto('/');await page.evaluate(()=>{localStorage.setItem('daily-village:test-fixture','local');localStorage.setItem('other-app:keep','untouched')});
  await page.locator('#openSettings').click();page.once('dialog',dialog=>dialog.dismiss());await page.locator('#eraseDevice').click();
  expect(await page.evaluate(()=>localStorage.getItem('daily-village:test-fixture'))).toBe('local');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#eraseDevice').click();await expect(page.locator('#result')).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('daily-village:')))).toEqual([]);
  expect(await page.evaluate(()=>localStorage.getItem('other-app:keep'))).toBe('untouched');
  expect(session.requests.filter(r=>r.path==='/api/delete-result')).toEqual([]);
  expect(await session.storage.redis.hLen(`dv:result:${session.day}`)).toBe(1);
});
test('audio and motion settings persist independently and no audio starts on reload',async({page})=>{
  await page.addInitScript(()=>{const Context=window.AudioContext;window.audioStarts=0;window.AudioContext=class extends Context{createOscillator(){window.audioStarts++;return super.createOscillator()}}});
  await page.goto('/');expect(await page.evaluate(()=>window.audioStarts)).toBe(0);
  await page.locator('#openSettings').click();await page.locator('#effectsSetting').check();await page.locator('#motionSetting').check();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed','true');await page.reload();
  expect(await page.evaluate(()=>window.audioStarts)).toBe(0);await expect(page.locator('html')).toHaveAttribute('data-motion','reduce');
  await page.locator('#openSettings').click();await expect(page.locator('#effectsSetting')).toBeChecked();await expect(page.locator('#motionSetting')).toBeChecked();
  await page.locator('#effectsSetting').uncheck();await page.keyboard.press('Escape');await page.locator('#board button:not([disabled])').first().click();
  expect(await page.evaluate(()=>window.audioStarts)).toBe(0);await page.reload();await expect(page.locator('#sound')).toHaveAttribute('aria-pressed','false');
});
test('blocked preference storage reports session-only changes instead of claiming persistence',async({page})=>{
  await page.addInitScript(()=>{Storage.prototype.setItem=()=>{throw new DOMException('blocked','SecurityError')}});
  await page.goto('/');await page.locator('#openSettings').click();await page.locator('#effectsSetting').check();
  await expect(page.locator('#settingsStatus')).toContainText('storage is unavailable');
  await page.locator('#motionSetting').check();await expect(page.locator('#settingsStatus')).toContainText('storage is unavailable');
  await page.reload();await expect(page.locator('#sound')).toHaveAttribute('aria-pressed','false');
});
test('keyboard navigation opens every dialog, reaches disclosure rules and restores focus',async({page})=>{
  await page.goto('/');
  for(const id of ['openHome','help','openProgress','openCommunity','openSettings']){
    const trigger=page.locator('#'+id);await trigger.focus();await page.keyboard.press('Enter');await expect(page.locator('dialog[open]')).toHaveCount(1);
    await page.keyboard.press('Escape');await expect(trigger).toBeFocused();
  }
  await page.locator('#openHome').click();await page.locator('#homePlay').focus();await page.keyboard.press('Tab');await expect(page.locator('#homePractice')).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.locator('#homeRules')).toBeFocused();await page.keyboard.press('Enter');
  const summary=page.locator('#rules details').last().locator('summary');await summary.focus();await page.keyboard.press('Enter');
  await expect(page.locator('#rules details').last()).toHaveAttribute('open','');await page.locator('.rules-start button').focus();await page.keyboard.press('Enter');await expect(page.locator('#rules')).toBeHidden();
});
test('every authored screen text and accessible label has a Vietnamese translation',async({page})=>{
  const html=await readFile(new URL('../../src/client/game.html',import.meta.url),'utf8');
  await page.goto('/');
  const keys=await page.evaluate(html=>{
    const doc=new DOMParser().parseFromString(html,'text/html'),walker=doc.createTreeWalker(doc.body,NodeFilter.SHOW_TEXT),keys=[];
    while(walker.nextNode())if(!walker.currentNode.parentElement.closest('svg,script,style'))keys.push(walker.currentNode.textContent.trim());
    keys.push(...[...doc.querySelectorAll('[aria-label]')].map(el=>el.getAttribute('aria-label')));return [...new Set(keys)].filter(v=>/[A-Za-z]{3}/.test(v));
  },html);
  expect(keys.filter(key=>key!=='daily village'&&translate(key,'vi')===key)).toEqual([]);
});
test('keyboard tool selection brings a visible editable plot into focus when the toolbar uses document flow',async({page})=>{
  await page.setViewportSize({width:320,height:500});await page.goto('/');
  const tool=page.locator('[data-tile="farm"]');await tool.focus();await page.keyboard.press('Enter');
  const focused=page.locator('#board button:focus');await expect(focused).toHaveCount(1);await expect(focused).toBeInViewport();
  await expect(focused).toHaveAttribute('aria-description',/placement/);
});
test('mobile building keeps the canonical resource balance visible in the toolkit',async({page})=>{
  await page.setViewportSize({width:320,height:844});await page.goto('/');await page.locator('[data-tile="home"]').click();
  const budget=page.locator('#budget'),dock=page.locator('#dockBudget');await expect(dock).toBeInViewport();
  await expect(dock).toContainText(await budget.innerText());
  await page.locator('#board button:not([disabled])').first().click();await expect(dock).toContainText(await budget.innerText());
  await page.locator('#undo').click();await expect(dock).toContainText(await budget.innerText());
  await page.locator('#language').click();await expect(dock).toContainText('tài nguyên còn');await expect(dock).toContainText(await budget.innerText());
});
