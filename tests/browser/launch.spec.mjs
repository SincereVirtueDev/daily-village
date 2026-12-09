import {test,expect} from '@playwright/test';

for(const [width,height] of [[320,300],[375,500],[768,500]]){
  test(`inline launcher fits ${width}×${height} without scrolling or capturing wheel events`,async({page})=>{
    await page.setViewportSize({width,height});
    await page.goto('http://127.0.0.1:4175/index.html');
    const play=page.getByRole('button',{name:'Play daily village'});
    await expect(play).toBeEnabled();
    const bounds=await play.boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(0);expect(bounds.y+bounds.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(()=>({x:document.documentElement.scrollWidth<=innerWidth,y:document.documentElement.scrollHeight<=innerHeight}))).toEqual({x:true,y:true});
    expect(await page.evaluate(()=>document.dispatchEvent(new WheelEvent('wheel',{deltaY:100,cancelable:true})))).toBe(true);
    await expect(page.locator('#board')).toHaveCount(0);
    await page.locator('#launchLanguage').click();
    await expect(page.locator('html')).toHaveAttribute('lang','vi');
    await page.getByRole('button',{name:'Chơi thử thách ngày'}).click();
    await expect(page.locator('#board button')).toHaveCount(25);
    await expect(page.locator('html')).toHaveAttribute('lang','vi');
  });
}

test('official SDK emits expansion only after a trusted keyboard click',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // A simulated Devvit host validates the real bundled client API, not Reddit delivery.
  await page.addInitScript(()=>{
    globalThis.devvit={entrypoints:{game:'https://example.invalid/game.html',policy:'https://example.invalid/policy.html'},webViewMode:1};
    window.expansions=[];
    addEventListener('message',event=>{if(event.data?.type==='devvit-internal'&&event.data.immersiveMode)window.expansions.push(event.data.immersiveMode)});
  });
  await page.goto('http://127.0.0.1:4175/index.html');
  const play=page.getByRole('button',{name:'Play daily village'});
  await expect(play).toBeEnabled();
  expect(await page.evaluate(()=>window.expansions)).toEqual([]);
  await play.focus();await page.keyboard.press('Enter');
  await expect.poll(()=>page.evaluate(()=>window.expansions.length)).toBe(1);
  expect(await page.evaluate(()=>window.expansions[0])).toEqual({entryUrl:'https://example.invalid/game.html',immersiveMode:2,title:'Daily Village'});
  await page.getByRole('button',{name:'Privacy, terms & support'}).click();
  await expect.poll(()=>page.evaluate(()=>window.expansions.length)).toBe(2);
  expect(await page.evaluate(()=>window.expansions[1].entryUrl)).toBe('https://example.invalid/policy.html');
  await expect(page.locator('#board')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('failed expansion offers a truthful error without starting a scrolling inline game',async({page})=>{
  await page.addInitScript(()=>{globalThis.devvit={entrypoints:{},webViewMode:1}});
  await page.goto('http://127.0.0.1:4175/index.html');
  await page.getByRole('button',{name:'Play daily village'}).click();
  await expect(page.getByRole('status')).toContainText('Could not open the game');
  await expect(page.locator('#board')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Play daily village'})).toBeEnabled();
  await page.locator('#launchLanguage').click();
  await expect(page.getByRole('status')).toContainText('Không thể mở trò chơi');
});

test('standalone source preview launches the game without importing the Reddit bridge',async({page})=>{
  const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('request',request=>requests.push(request.url()));
  await page.goto('/launch.html');
  await expect(page.getByRole('status')).toContainText('Local preview');
  await page.getByRole('button',{name:'Play daily village'}).click();
  await expect(page.locator('#board button')).toHaveCount(25);
  expect(requests.some(url=>url.includes('reddit-launch'))).toBe(false);
  expect(errors).toEqual([]);
});

test('wheel scrolling over the inline iframe continues through the containing feed',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.setContent('<main style="height:1800px;padding-top:80px"><iframe title="Daily Village post" src="http://127.0.0.1:4175/index.html" style="width:100%;height:500px;border:0"></iframe></main>');
  await expect(page.frameLocator('iframe').getByRole('button',{name:'Play daily village'})).toBeEnabled();
  await page.mouse.move(180,280);await page.mouse.wheel(0,400);
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(0);
});
