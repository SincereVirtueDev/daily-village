import {test,expect} from '@playwright/test';

const entries=['http://127.0.0.1:4173/','http://127.0.0.1:4175/game.html'];
async function language(page,value){
  if(await page.locator('html').getAttribute('lang')!==value)await page.locator('#language').click();
  await expect(page.locator('html')).toHaveAttribute('lang',value);
}
// Measure rendered glyphs, excluding the separately positioned decorative arrow.
async function centeredLabel(locator){
  const geometry=await locator.evaluate(el=>{
    const rect=(el.closest('button')||el).getBoundingClientRect(),walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),lines=[];
    while(walker.nextNode()){
      const node=walker.currentNode;if(node.parentElement.closest('[aria-hidden=true]')||!node.textContent.trim())continue;
      const range=document.createRange(),start=node.textContent.search(/\S/),end=node.textContent.trimEnd().length;
      range.setStart(node,start);range.setEnd(node,end);lines.push(...[...range.getClientRects()].filter(r=>r.width>0).map(r=>({x:r.x,width:r.width,top:r.top,bottom:r.bottom})));
    }
    return {center:rect.x+rect.width/2,left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,lines,overflow:el.scrollWidth>el.clientWidth+1};
  });
  expect(geometry.lines.length).toBeGreaterThan(0);expect(geometry.overflow).toBe(false);
  for(const line of geometry.lines){
    expect(Math.abs(line.x+line.width/2-geometry.center)).toBeLessThan(2);
    expect(line.x).toBeGreaterThanOrEqual(geometry.left);expect(line.x+line.width).toBeLessThanOrEqual(geometry.right);
    expect(line.top).toBeGreaterThanOrEqual(geometry.top);expect(line.bottom).toBeLessThanOrEqual(geometry.bottom);
  }
}

test('primary action labels stay truly centered with arrows across responsive bilingual layouts',async({page})=>{
  for(const entry of entries)for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});await page.goto(entry);await expect(page.locator('.pick')).toHaveCount(6);
    for(const lang of ['en','vi']){
      await language(page,lang);await centeredLabel(page.locator('#finish'));
      await page.locator('#openHome').click();
      for(const id of ['homePlay','homePractice','homeRules'])await centeredLabel(page.locator(`#${id}`));
      await page.keyboard.press('Escape');await page.locator('#help').click();await centeredLabel(page.locator('.rules-start button'));
      await page.keyboard.press('Escape');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  }
});

test('tool artwork, names and costs center within each button without clipping or undersized plots',async({page})=>{
  for(const entry of entries)for(const width of [320,360,390,650,651,768,1440]){
    await page.setViewportSize({width,height:568});await page.goto(entry);await expect(page.locator('.pick')).toHaveCount(6);
    for(const lang of ['en','vi']){
      await language(page,lang);
      const tools=await page.locator('.pick').evaluateAll(items=>items.map(el=>{
        const b=el.getBoundingClientRect(),icon=el.querySelector('svg').getBoundingClientRect();
        return {center:b.x+b.width/2,icon:icon.x+icon.width/2,clipped:el.scrollWidth>el.clientWidth+1,height:b.height};
      }));
      for(let i=0;i<tools.length;i++){
        expect(Math.abs(tools[i].icon-tools[i].center)).toBeLessThan(1);expect(tools[i].clipped).toBe(false);expect(tools[i].height).toBeGreaterThanOrEqual(44);
        await centeredLabel(page.locator('.pick').nth(i).locator('b'));await centeredLabel(page.locator('.pick').nth(i).locator('small'));
      }
      if(width<=650){
        await page.locator('[data-tile="home"]').click();
        const grid=await page.locator('#board').boundingBox(),dock=await page.locator('.toolkit').boundingBox(),tile=await page.locator('#board button').first().boundingBox();
        expect(grid.y).toBeGreaterThanOrEqual(0);expect(grid.y+grid.height).toBeLessThanOrEqual(dock.y);expect(tile.width).toBeGreaterThanOrEqual(44);
      }
    }
  }
});

test('launcher actions scale together and keep bilingual text centered inside short inline posts',async({page})=>{
  for(const entry of ['http://127.0.0.1:4173/launch.html','http://127.0.0.1:4175/index.html'])for(const viewport of [{width:320,height:300},{width:375,height:500},{width:768,height:500}]){
    await page.setViewportSize(viewport);await page.goto(entry);await expect(page.locator('#launchPlay')).toBeEnabled();
    for(const lang of ['en','vi']){
      if(await page.locator('html').getAttribute('lang')!==lang)await page.locator('#launchLanguage').click();
      await expect(page.locator('html')).toHaveAttribute('lang',lang);
      for(const id of ['launchPlay','launchPolicy']){
        const button=page.locator(`#${id}`);await centeredLabel(button);const rect=await button.boundingBox();
        expect(Math.abs(rect.x+rect.width/2-viewport.width/2)).toBeLessThan(1);
        expect(rect.height).toBeGreaterThanOrEqual(44);expect(rect.y).toBeGreaterThanOrEqual(0);expect(rect.y+rect.height).toBeLessThanOrEqual(viewport.height);
      }
      const a=await page.locator('#launchPlay').boundingBox(),b=await page.locator('#launchPolicy').boundingBox();expect(a.width).toBe(b.width);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight)).toBe(true);
    }
  }
});
