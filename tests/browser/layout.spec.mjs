import {test,expect} from '@playwright/test';

const entries=['http://127.0.0.1:4173/','http://127.0.0.1:4175/game.html'];
async function language(page,value){
  if(await page.locator('html').getAttribute('lang')!==value)await page.locator('#language').click();
  await expect(page.locator('html')).toHaveAttribute('lang',value);
}
async function fits(page){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}

test('stat values stay aligned when translated labels wrap in source and built layouts',async({page})=>{
  for(const entry of entries)for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});await page.goto(entry);await expect(page.locator('#budget')).not.toHaveText('—');
    for(const lang of ['en','vi']){
      await language(page,lang);
      const rows=await page.locator('.stats>div').evaluateAll(items=>items.map(el=>{
        const value=el.querySelector('b').getBoundingClientRect(),label=el.querySelector('small').getBoundingClientRect();
        return {top:value.top,bottom:value.bottom,labelBottom:label.bottom};
      }));
      expect(Math.max(...rows.map(row=>row.top))-Math.min(...rows.map(row=>row.top))).toBeLessThan(1);
      for(const row of rows)expect(row.labelBottom).toBeLessThanOrEqual(row.top);
      await fits(page);
    }
  }
});

test('score breakdown and star goals share a full-width panel in both languages',async({page})=>{
  await page.route('**/api/daily',route=>route.fulfill({json:{day:'2026-12-02',official:false}}));
  for(const entry of entries)for(const width of [768,320,375,390,560,1024,1440]){
    await page.setViewportSize({width,height:844});await page.goto(entry);
    await expect(page.locator('#starTargets .rating-tier')).toHaveCount(3);
    for(const lang of ['en','vi']){
      await language(page,lang);
      const game=await page.locator('.game').boundingBox(),finish=await page.locator('.finish-card').boundingBox();
      expect(Math.abs(game.x-finish.x)).toBeLessThan(1);
      expect(Math.abs(game.width-finish.width)).toBeLessThan(1);
      const tiles=await page.locator('#scoreBreakdown > div').evaluateAll(items=>items.map(item=>{
        const box=item.getBoundingClientRect(),value=item.querySelector('dd').getBoundingClientRect();
        return {width:box.width,top:value.top,left:box.left,right:box.right};
      }));
      expect(tiles).toHaveLength(3);
      expect(Math.max(...tiles.map(tile=>tile.width))-Math.min(...tiles.map(tile=>tile.width))).toBeLessThan(1);
      expect(Math.max(...tiles.map(tile=>tile.top))-Math.min(...tiles.map(tile=>tile.top))).toBeLessThan(1);
      const cards=await page.locator('.rating-tier').evaluateAll(items=>items.map(card=>{
        const box=card.getBoundingClientRect(),badge=card.querySelector('b'),range=document.createRange();
        range.selectNodeContents(badge);
        return {x:box.x,y:box.y,right:box.right,bottom:box.bottom,width:box.width,lines:range.getClientRects().length,fits:card.scrollWidth<=card.clientWidth};
      }));
      expect(Math.max(...cards.map(card=>card.width))-Math.min(...cards.map(card=>card.width))).toBeLessThan(1);
      for(const card of cards){expect(card.fits).toBe(true);expect(card.lines).toBe(1)}
      for(let i=1;i<cards.length;i++){
        if(width>=560){expect(cards[i].y).toBeCloseTo(cards[0].y,0);expect(cards[i].x).toBeGreaterThan(cards[i-1].right)}
        else{expect(cards[i].x).toBeCloseTo(cards[0].x,0);expect(cards[i].y).toBeGreaterThan(cards[i-1].bottom)}
      }
      await fits(page);
    }
  }
});

test('narrow mobile tools keep costs on one line, equal rows and an unobscured playable grid',async({page})=>{
  for(const entry of entries)for(const width of [320,360,380,390,650]){
    await page.setViewportSize({width,height:568});await page.goto(entry);await expect(page.locator('.pick')).toHaveCount(6);
    for(const lang of ['en','vi']){
      await language(page,lang);
      for(const tool of ['home','farm']){
        await page.locator(`[data-tile="${tool}"]`).click();
        const tools=await page.locator('.pick').evaluateAll(items=>items.map(el=>{
          const r=el.getBoundingClientRect(),cost=el.querySelector('small'),range=document.createRange();range.selectNodeContents(cost);
          const lines=[...range.getClientRects()].filter(r=>r.width>0),c=cost.getBoundingClientRect();
          return {height:r.height,costLines:lines.length,left:c.left,right:c.right,buttonLeft:r.left,buttonRight:r.right};
        }));
        expect(Math.max(...tools.map(tool=>tool.height))-Math.min(...tools.map(tool=>tool.height))).toBeLessThan(1);
        for(const tool of tools){expect(tool.costLines).toBe(1);expect(tool.left).toBeGreaterThanOrEqual(tool.buttonLeft);expect(tool.right).toBeLessThanOrEqual(tool.buttonRight)}
        const grid=await page.locator('#board').boundingBox(),dock=await page.locator('.toolkit').boundingBox();
        expect(grid.y).toBeGreaterThanOrEqual(0);expect(grid.y+grid.height).toBeLessThanOrEqual(dock.y);
        const tile=await page.locator('#board button').first().boundingBox();expect(tile.width).toBeGreaterThanOrEqual(44);
        await expect(page.locator(`[data-tile="${tool}"]`)).toBeFocused();await fits(page);
      }
    }
  }
});

test('short viewports keep tools in normal flow and retain usable plot targets',async({page})=>{
  await page.emulateMedia({colorScheme:'dark'});
  for(const entry of entries)for(const viewport of [{width:320,height:500},{width:390,height:559},{width:640,height:375}]){
    await page.setViewportSize(viewport);await page.goto(entry);await language(page,'vi');await expect(page.locator('.pick')).toHaveCount(6);
    expect(await page.locator('.toolkit').evaluate(el=>getComputedStyle(el).position)).toBe('static');
    const board=await page.locator('#board').boundingBox(),tools=await page.locator('.toolkit').boundingBox(),tile=await page.locator('#board button').first().boundingBox();
    expect(board.y+board.height).toBeLessThan(tools.y);expect(tile.width).toBeGreaterThanOrEqual(44);await fits(page);
  }
});

test('side-by-side board and toolkit share top and bottom edges',async({page})=>{
  await page.route('**/api/daily',route=>route.fulfill({json:{day:'2026-12-08',official:false}}));
  for(const entry of entries)for(const width of [698,651,768,1024,1440]){
    await page.setViewportSize({width,height:900});await page.goto(entry);
    await expect(page.locator('#board button')).toHaveCount(25);
    await expect(page.locator('#feedback')).not.toBeEmpty();
    for(const lang of ['en','vi']){
      await language(page,lang);
      const [board,toolkit,actions,feedback,score]=await page.evaluate(()=>
        ['.boardcard','.toolkit','.boardcard .tools','.placement-feedback','.finish-card']
          .map(selector=>document.querySelector(selector).getBoundingClientRect().toJSON())
      );
      expect(toolkit.left).toBeGreaterThan(board.right);
      expect(board.top).toBeCloseTo(toolkit.top,0);
      expect(board.bottom).toBeCloseTo(toolkit.bottom,0);
      expect(board.bottom-actions.bottom).toBeCloseTo(toolkit.bottom-feedback.bottom,0);
      expect(score.top).toBeGreaterThan(board.bottom);
      await fits(page);
    }
  }
});

test('tablet toolkit heading and rules action have room without overlap or clipped text',async({page})=>{
  for(const entry of entries)for(const width of [651,768,900,1280]){
    await page.setViewportSize({width,height:900});await page.goto(entry);await expect(page.locator('.pick')).toHaveCount(6);
    for(const lang of ['en','vi']){
      await language(page,lang);
      const title=await page.locator('#toolkitTitle').boundingBox(),button=await page.locator('#buildingRules').boundingBox();
      const beside=title.x+title.width<=button.x,below=title.y+title.height<=button.y;
      expect(beside||below).toBe(true);
      const text=await page.locator('#toolkitTitle').evaluate(el=>{
        const range=document.createRange();range.selectNodeContents(el);const rects=[...range.getClientRects()],box=el.getBoundingClientRect();
        return {lines:rects.length,fits:rects.every(r=>r.left>=box.left-.5&&r.right<=box.right+.5)};
      });
      expect(text.lines).toBeLessThanOrEqual(2);expect(text.fits).toBe(true);await fits(page);
    }
  }
});

test('rules action shares the content edges, keeps a bottom inset and reaches the full guide',async({page})=>{
  for(const entry of entries)for(const viewport of [{width:320,height:568},{width:640,height:375},{width:1280,height:900}]){
    await page.setViewportSize(viewport);await page.goto(entry);await language(page,'vi');await page.locator('#help').click();
    const rules=page.locator('#rules'),action=rules.locator('.rules-start button');await expect(rules).toBeVisible();
    for(const end of [false,true]){
      if(end)await rules.evaluate(el=>{el.scrollTop=el.scrollHeight});
      const content=await page.locator('#rulesGoals').boundingBox(),button=await action.boundingBox(),dialog=await rules.boundingBox();
      expect(Math.abs(content.x-button.x)).toBeLessThan(1);expect(Math.abs(content.width-button.width)).toBeLessThan(1);
      expect(button.y).toBeGreaterThanOrEqual(dialog.y);expect(button.y+button.height).toBeLessThan(dialog.y+dialog.height-8);
      expect(await rules.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    }
    await action.click();await expect(rules).toBeHidden();await expect(page.locator('#help')).toBeFocused();
  }
});
