import {test,expect} from '@playwright/test';
import {challenge,solve,evaluate} from '../../public/engine.mjs';

const scheme=async(page,value)=>expect(page.locator('html')).toHaveAttribute('data-theme',value);
const background=page=>page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);

test('Reddit/system theme changes affect source and production game, launcher and policy',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  for(const url of ['http://127.0.0.1:4173/launch.html','http://127.0.0.1:4173/','http://127.0.0.1:4173/policy.html','http://127.0.0.1:4175/index.html','http://127.0.0.1:4175/game.html','http://127.0.0.1:4175/policy.html']){
    await page.emulateMedia({colorScheme:'light'});await page.goto(url);await scheme(page,'light');
    const light=await background(page);
    await page.emulateMedia({colorScheme:'dark'});await scheme(page,'dark');
    await expect.poll(()=>background(page)).not.toBe(light);
    expect(await page.locator('html').evaluate(el=>getComputedStyle(el).colorScheme)).toBe('dark');
    await page.emulateMedia({colorScheme:'light'});await scheme(page,'light');
  }
  expect(errors).toEqual([]);
});
test('explicit appearance persists, beats the system and applies across built entrypoints',async({page})=>{
  await page.emulateMedia({colorScheme:'dark'});await page.goto('http://127.0.0.1:4175/game.html');
  await scheme(page,'dark');await page.locator('#openSettings').click();
  await expect(page.getByLabel('Appearance',{exact:true})).toHaveValue('system');
  await page.getByLabel('Appearance',{exact:true}).selectOption('light');await scheme(page,'light');
  await expect(page.locator('#appearanceStatus')).toHaveText('Appearance saved on this device.');
  await page.reload();await scheme(page,'light');
  for(const path of ['index.html','policy.html','game.html']){await page.goto(`http://127.0.0.1:4175/${path}`);await scheme(page,'light')}
  await page.locator('#openSettings').click();await page.getByLabel('Appearance',{exact:true}).selectOption('system');await scheme(page,'dark');
  await page.emulateMedia({colorScheme:'light'});await scheme(page,'light');
});
test('the reported Vietnamese home layout has consistent actions and a separate close column',async({page})=>{
  for(const colorScheme of ['light','dark']){
    await page.emulateMedia({colorScheme});await page.setViewportSize({width:363,height:439});await page.goto('/');
    if(await page.locator('html').getAttribute('lang')!=='vi')await page.locator('#language').click();
    await page.locator('#openHome').click();const home=page.locator('#homeDialog');
    await expect(home).toBeVisible();
    const heading=await home.locator('h2').boundingBox(),close=await home.getByRole('button',{name:'Đóng',exact:true}).boundingBox();
    expect(heading.x+heading.width).toBeLessThanOrEqual(close.x);expect(close.width).toBeGreaterThanOrEqual(44);
    const actions=await home.locator('.dialog-actions>button').evaluateAll(items=>items.map(el=>({x:el.getBoundingClientRect().x,width:el.getBoundingClientRect().width,align:getComputedStyle(el).textAlign})));
    expect(actions).toHaveLength(3);
    for(const action of actions){expect(action.x).toBe(actions[0].x);expect(action.width).toBe(actions[0].width);expect(action.align).toBe('center')}
    expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    const bounds=await home.boundingBox();expect(bounds.y).toBeGreaterThanOrEqual(0);expect(bounds.y+bounds.height).toBeLessThanOrEqual(439);
    await home.getByRole('button',{name:'Tìm hiểu luật chơi'}).click();await expect(page.locator('#rules')).toBeVisible();
    await page.keyboard.press('Escape');
  }
});
test('all small-screen dialog headers avoid close overlap and restore keyboard focus',async({page})=>{
  await page.setViewportSize({width:320,height:568});await page.emulateMedia({colorScheme:'dark'});await page.goto('/');await page.locator('#language').click();
  for(const [button,dialog] of [['openHome','homeDialog'],['openProgress','progressDialog'],['openCommunity','communityDialog'],['openSettings','settingsDialog'],['buildingRules','rules']]){
    await page.locator(`#${button}`).click();const modal=page.locator(`#${dialog}`);await expect(modal).toBeVisible();
    const title=await modal.locator('.dialog-header h2').boundingBox(),close=await modal.getByRole('button',{name:'Đóng',exact:true}).boundingBox();
    expect(title.x+title.width).toBeLessThanOrEqual(close.x);expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');await expect(page.locator(`#${button}`)).toBeFocused();
  }
});
test('appearance switching preserves the board and dark gameplay still computes the same result',async({page})=>{
  const day='2026-12-01',c=challenge(day),board=solve(c);
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:false,result:null}}));await page.goto('/');
  const first=board.findIndex((tile,i)=>c.base[i]==='empty'&&tile!=='empty');
  await page.locator(`[data-tile="${board[first]}"]`).click();await page.locator('#board button').nth(first).click();
  const label=await page.locator('#board button').nth(first).getAttribute('aria-label');
  await page.locator('#openSettings').click();await page.getByLabel('Appearance',{exact:true}).selectOption('dark');
  await page.keyboard.press('Escape');await expect(page.locator('#board button').nth(first)).toHaveAttribute('aria-label',label);
  for(let i=0;i<25;i++)if(i!==first&&c.base[i]==='empty'&&board[i]!=='empty'){
    await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();await expect(page.locator('#summary')).toContainText(`${evaluate(c,board).score} village points`);
  await scheme(page,'dark');await expect(page.locator('#result')).toBeFocused();
});
test('blocked storage still allows a session theme choice and truthful status',async({page})=>{
  await page.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError')}})});
  await page.goto('/');await page.locator('#openSettings').click();await page.getByLabel('Appearance',{exact:true}).selectOption('dark');
  await scheme(page,'dark');await expect(page.locator('#appearanceStatus')).toContainText('device storage is unavailable');
  await page.keyboard.press('Escape');await page.locator('#language').click();await page.locator('#openSettings').click();
  await expect(page.locator('#appearanceStatus')).toContainText('không thể lưu trên thiết bị');
});
test('device appearance synchronizes to another open view without account APIs',async({page})=>{
  await page.goto('/');const other=await page.context().newPage();
  try{
    const calls=[];other.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/'))calls.push(request.url())});
    await other.goto('http://127.0.0.1:4173/policy.html');await page.locator('#openSettings').click();
    await page.getByLabel('Appearance',{exact:true}).selectOption('dark');await scheme(other,'dark');
    await page.getByLabel('Appearance',{exact:true}).selectOption('light');await scheme(other,'light');
    expect(calls).toEqual([]);
  }finally{await other.close()}
});
test('policy follows dark media without JavaScript and sampled dialog text has sufficient contrast',async({browser,page})=>{
  const context=await browser.newContext({javaScriptEnabled:false,colorScheme:'dark'});
  try{
    const noJS=await context.newPage();await noJS.goto('http://127.0.0.1:4175/policy.html');
    expect(await noJS.locator('html').evaluate(el=>getComputedStyle(el).colorScheme)).toBe('dark');
  }finally{await context.close()}
  for(const colorScheme of ['light','dark']){
    await page.emulateMedia({colorScheme});await page.goto('/');await page.locator('#openHome').click();
    const ratios=await page.locator('#homeDialog').evaluate(dialog=>{
      const lum=color=>{
        const rgb=color.match(/[\d.]+/g).slice(0,3).map(Number).map(value=>{const v=value/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});
        return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
      };
      const bg=getComputedStyle(dialog).backgroundColor;
      return [...dialog.querySelectorAll('h2,p,.dialog-actions>button')].map(el=>{
        const css=getComputedStyle(el),back=css.backgroundColor==='rgba(0, 0, 0, 0)'?bg:css.backgroundColor;
        const a=lum(css.color),b=lum(back);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      });
    });
    for(const ratio of ratios)expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
});
