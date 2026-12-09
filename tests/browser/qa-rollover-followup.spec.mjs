import {test, expect} from '@playwright/test';
import {challenge, solve} from '../../public/engine.mjs';
import {inspectVillage} from '../fixtures/independent-rules.mjs';
import {uiSession} from '../fixtures/ui-session.mjs';

const currentDay='2026-12-31';
const nextDay='2027-01-01';
const midnight=Date.parse(`${nextDay}T00:00:00Z`);
const browserTime=Date.parse('2030-05-19T13:00:00Z');
const builtOrigin='http://127.0.0.1:4175';

test.describe('server-aligned game clock',()=>{
  let session,serverTime;
  test.beforeEach(async({page})=>{
    await page.clock.install({time:browserTime-10000});
    await page.clock.pauseAt(browserTime);
    serverTime=midnight-5000;
    session=await uiSession(page,{day:currentDay,getNow:()=>new Date(serverTime)});
  });
  test.afterEach(async({page})=>{
    await page.unrouteAll({behavior:'wait'});
    await session.close();
  });

  test('moving the device clock back during play does not delay the server UTC reset',async({page})=>{
    await page.goto('/');
    const timer=page.getByRole('timer');
    await expect(timer).toHaveText('00:00:05');
    await page.clock.setSystemTime(browserTime-60*60*1000);
    await page.clock.runFor(2000);
    await expect(timer).toHaveText('00:00:03');
    expect(session.requests.filter(r=>r.path==='/api/daily')).toHaveLength(1);
    serverTime=midnight;
    await page.clock.runFor(3500);
    await expect(page.locator('#date')).toContainText(nextDay);
    expect(session.requests.filter(r=>r.path==='/api/daily')).toHaveLength(2);
  });

  test('initial device streak uses the same UTC day as the loaded village',async({page})=>{
    await page.addInitScript(()=>{
      localStorage.setItem('daily-village:device-streak:v1',JSON.stringify({lastDay:'2026-12-30',count:3}));
    });
    await page.goto('/');
    await expect(page.locator('#date')).toContainText(currentDay);
    await expect(page.locator('#streak')).toHaveText('✳ 3-day streak · on this device');
  });
});

test('built guest journey uses real preview HTTP, device drafts, Web Audio activation and the Chromium clipboard',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:builtOrigin});
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(()=>{
    const NativeAudio=window.AudioContext;
    window.qaOscillators=0;
    window.AudioContext=class extends NativeAudio{
      createOscillator(){window.qaOscillators++;return super.createOscillator()}
    };
  });
  const writes=[],errors=[];
  page.on('request',request=>{if(request.method()==='POST')writes.push(new URL(request.url()).pathname)});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${builtOrigin}/index.html`);
  await expect(page.getByRole('button',{name:'Play daily village'})).toBeEnabled();
  await page.locator('#launchLanguage').click();
  const daily=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/daily'&&response.ok());
  await page.getByRole('button',{name:'Chơi thử thách ngày'}).click();
  const {day,official}=await (await daily).json();
  expect(official).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('lang','vi');
  await expect(page.locator('#date')).toContainText(day);
  await page.locator('#openHome').click();
  await page.locator('#homeRules').click();
  await expect(page.locator('#rules')).toBeVisible();
  await page.locator('.rules-start button').click();

  const puzzle=challenge(day),solution=solve(puzzle),oracle=inspectVillage(puzzle,solution);
  const moves=solution.flatMap((tile,index)=>puzzle.base[index]==='empty'&&tile!=='empty'?[[index,tile]]:[]);
  const build=async([index,tile])=>{
    await page.locator(`[data-tile="${tile}"]`).click();
    await page.locator('#board button').nth(index).click();
  };
  const initialBudget=`${puzzle.budget}/${puzzle.budget}`;
  await build(moves[0]);
  await expect(page.locator('#budget')).not.toHaveText(initialBudget);
  await page.locator('#undo').click();
  await expect(page.locator('#budget')).toHaveText(initialBudget);
  await build(moves[0]);
  await page.reload();
  await expect(page.locator('#draftStatus')).toContainText('khôi phục');
  await expect(page.locator('#budget')).not.toHaveText(initialBudget);
  expect(await page.evaluate(()=>window.qaOscillators)).toBe(0);

  await page.locator('#openSettings').click();
  await page.locator('#effectsSetting').check();
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.evaluate(()=>window.qaOscillators)).toBeGreaterThan(0);
  await page.locator('#language').click();
  for(const move of moves.slice(1))await build(move);
  await expect(page.locator('#score')).toHaveText(String(oracle.points));
  await expect(page.locator('#goals')).toHaveText('3/3');
  await page.locator('#finish').click();
  await expect(page.locator('#summary')).toContainText('Practice result');
  const expected=`Daily Village • ${day} · Practice\n${oracle.points} village points\n🌾 Village complete!\nOne village. One puzzle. Every day.`;
  await expect(page.locator('#sharetext')).toHaveValue(expected);
  await page.evaluate(()=>navigator.clipboard.writeText('qa marker before sharing'));
  await page.locator('#share').click();
  await expect(page.locator('#shareStatus')).toContainText('Copied!');
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(expected);
  await page.reload();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  expect(await page.evaluate(()=>window.qaOscillators)).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
