import {test,expect} from '@playwright/test';
import {challenge,solve,evaluate} from '../../public/engine.mjs';
import {uiSession} from '../fixtures/ui-session.mjs';

const day='2026-12-31',next='2027-01-01',earlier='2026-12-30';
const untilMidnight=5000;
const midnight=Date.parse(`${next}T00:00:00Z`);
const browserTime=Date.parse('2030-05-19T13:00:00Z');
const draftKey=(date,mode)=>`daily-village:draft:v1:${date}:${mode}`;
let session,serverTime;

test.beforeEach(async({page})=>{
  await page.clock.install({time:browserTime-10000});
  await page.clock.pauseAt(browserTime);
  serverTime=midnight-untilMidnight;
  session=await uiSession(page,{day,getNow:()=>new Date(serverTime)});
});
test.afterEach(async({page})=>{
  await page.unrouteAll({behavior:'wait'});
  await session.close();
});

const requests=(path,method='GET')=>session.requests.filter(r=>r.path===path&&r.method===method);
const firstPlot=date=>challenge(date).base.indexOf('empty');
const plot=(page,index)=>page.locator('#board button').nth(index);
const readDraft=(page,date,mode)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),draftKey(date,mode));
async function passMidnight(page){
  serverTime=midnight+500;
  await page.clock.runFor(untilMidnight+1000);
}

test('countdown uses the server clock, refreshes the built daily puzzle and preserves the previous draft',async({page})=>{
  await page.goto('http://127.0.0.1:4175/game.html');
  const clock=page.getByRole('timer',{name:'Time until the next daily challenge'});
  await expect(clock).toHaveText('00:00:05');
  await expect(page.locator('#date')).toHaveText(`DAILY CHALLENGE · ${day} UTC`);
  expect(requests('/api/daily')).toHaveLength(1);
  await plot(page,firstPlot(day)).click();
  const previous=await readDraft(page,day,'daily');
  expect(previous[firstPlot(day)]).toBe('home');
  await page.clock.runFor(2000);
  await expect(clock).toHaveText('00:00:03');
  expect(requests('/api/daily')).toHaveLength(1);
  await passMidnight(page);
  await expect(page.locator('#date')).toHaveText(`DAILY CHALLENGE · ${next} UTC`);
  await expect(page.locator('#season')).toHaveText(challenge(next).season);
  await expect(page.locator('#budget')).toHaveText(`${challenge(next).budget}/${challenge(next).budget}`);
  await expect(page.locator('#palette button')).toHaveCount(6);
  await expect(page.locator('#dayStatus')).toHaveText('A new daily challenge is ready.');
  expect(await readDraft(page,day,'daily')).toEqual(previous);
  await page.locator('#switchMode').click();
  await page.locator('#practicePrev').click();
  await expect(page.locator('#draftStatus')).toContainText('restored');
  await expect(plot(page,firstPlot(day))).toHaveAttribute('aria-label',/House/);
  expect(await readDraft(page,day,'practice')).toEqual(previous);
  expect(requests('/api/daily')).toHaveLength(2);
  expect(requests('/api/finish','POST')).toHaveLength(0);
});

test('returning from a hidden tab refreshes the clock and keeps archived practice and Undo on 320px Vietnamese',async({page})=>{
  await page.setViewportSize({width:320,height:780});
  await page.goto('/');
  await page.locator('#language').click();
  await page.locator('#switchMode').click();
  await page.locator('#practicePrev').click();
  await plot(page,firstPlot(earlier)).click();
  await page.evaluate(()=>{
    window.testHidden=true;
    Object.defineProperty(document,'hidden',{get:()=>window.testHidden,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await passMidnight(page);
  expect(requests('/api/daily')).toHaveLength(1);
  await page.evaluate(()=>{
    window.testHidden=false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label','Thời gian còn lại đến thử thách ngày mới');
  await expect(page.locator('#dayStatus')).toContainText('Mở Trang chủ');
  await expect(page.locator('#date')).toContainText(earlier);
  await expect(plot(page,firstPlot(earlier))).toHaveAttribute('aria-label',/Nhà/);
  await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('#undo').click();
  await expect(plot(page,firstPlot(earlier))).toHaveAttribute('aria-label',/trống/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#openHome').click();
  await page.locator('#homePlay').click();
  await expect(page.locator('#date')).toContainText(next);
});

test('a pending official finish stays on the original date at midnight and only the old result is stored',async({page})=>{
  let enter,release;
  const entered=new Promise(resolve=>{enter=resolve});
  const wait=new Promise(resolve=>{release=resolve});
  session.storage.redis.beforeCommit=async()=>{enter();await wait};
  await page.goto('/');
  const puzzle=challenge(day),board=solve(puzzle);
  for(const [i,tile] of board.entries()){
    if(tile==='empty'||puzzle.base[i]!=='empty')continue;
    await page.locator(`[data-tile="${tile}"]`).click();
    await plot(page,i).click();
  }
  try{
    await page.locator('#finish').click();
    await entered;
    await passMidnight(page);
    await expect(page.locator('#date')).toContainText(day);
    expect(requests('/api/daily')).toHaveLength(1);
    await expect(page.locator('#finish')).toBeDisabled();
  }finally{release()}
  await expect(page.locator('#result')).toBeVisible();
  expect(JSON.parse(await session.storage.redis.hGet(`dv:result:${day}`,session.user)).score).toBe(evaluate(puzzle,board).score);
  await page.clock.runFor(1000);
  await expect(page.locator('#date')).toContainText(next);
  await expect(page.locator('#result')).toBeHidden();
  expect(await session.storage.redis.hLen(`dv:result:${next}`)).toBe(0);
  expect(requests('/api/finish','POST')).toHaveLength(1);
});

test('a failed UTC refresh retains the original board and retries with a server-confirmed date',async({page})=>{
  await page.goto('/');
  await plot(page,firstPlot(day)).click();
  let failures=0;
  const failRefresh=route=>{
    failures++;
    return route.fulfill({status:503,json:{error:'Unavailable'}});
  };
  await page.route('**/api/daily',failRefresh);
  await passMidnight(page);
  await expect(page.locator('#dayStatus')).toContainText('Retrying shortly');
  await expect(page.locator('#date')).toContainText(day);
  await expect(plot(page,firstPlot(day))).toHaveAttribute('aria-label',/House/);
  await page.clock.runFor(10000);
  expect(failures).toBe(1);
  await page.unroute('**/api/daily',failRefresh);
  // Advance through the retry deadline without crossing the fetch timeout in
  // the same virtual-clock jump. Let the loopback response settle normally.
  await page.clock.runFor(21000);
  await expect.poll(()=>requests('/api/daily').length).toBe(2);
  await expect(page.locator('#date')).toContainText(next);
  await expect(page.locator('#dayStatus')).toHaveText('A new daily challenge is ready.');
});

test('if device storage rejects writes, rollover keeps unsaved construction as practice',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error('unavailable')}});
  await plot(page,firstPlot(day)).click();
  await expect(page.locator('#draftStatus')).toContainText('not saved');
  await passMidnight(page);
  await expect(page.locator('#date')).toHaveText(`PRACTICE VILLAGE · ${day} UTC`);
  await expect(plot(page,firstPlot(day))).toHaveAttribute('aria-label',/House/);
  await expect(page.locator('#undo')).toBeEnabled();
  await expect(page.locator('#dayStatus')).toContainText('Open Home');
  await page.locator('#switchMode').click();
  await expect(page.locator('#date')).toHaveText(`DAILY CHALLENGE · ${next} UTC`);
});

test('offline midnight waits for reconnection before advancing logged-out practice',async({page,context})=>{
  await page.route('**/api/daily',async route=>{
    const response=await route.fetch({url:session.address+'/api/daily'});
    await route.fulfill({json:{...await response.json(),official:false}});
  });
  await page.goto('/');
  await expect(page.locator('#date')).toHaveText(`PRACTICE VILLAGE · ${day} UTC`);
  await context.setOffline(true);
  await passMidnight(page);
  await expect(page.locator('#dayStatus')).toHaveText('Reconnect to load the new daily challenge.');
  await expect(page.locator('#date')).toContainText(day);
  await context.setOffline(false);
  await expect(page.locator('#date')).toHaveText(`PRACTICE VILLAGE · ${next} UTC`);
  expect(requests('/api/finish','POST')).toHaveLength(0);
});

test('a premature check cannot change the puzzle before the server advances its day',async({page})=>{
  await page.goto('/');
  await plot(page,firstPlot(day)).click();
  serverTime=midnight-2000;
  await page.clock.runFor(untilMidnight);
  await expect(page.getByRole('timer')).toHaveText('00:00:02');
  await expect(page.locator('#date')).toContainText(day);
  await expect(plot(page,firstPlot(day))).toHaveAttribute('aria-label',/House/);
  expect(requests('/api/daily')).toHaveLength(2);
  serverTime=midnight;
  await page.clock.runFor(2500);
  await expect(page.locator('#date')).toContainText(next);
  expect(requests('/api/daily')).toHaveLength(3);
});
