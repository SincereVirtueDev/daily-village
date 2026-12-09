import {test,expect} from '@playwright/test';
import {uiSession} from '../fixtures/ui-session.mjs';
import {seedScreenHistory,visitScreens} from '../fixtures/screen-flow.mjs';

const entries=['http://127.0.0.1:4173/','http://127.0.0.1:4175/game.html'];
async function geometry(page,root){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const failures=await root.locator('button:visible,select:visible,summary:visible,input[type=checkbox]:visible').evaluateAll(items=>items.flatMap(el=>{
    if(el.disabled)return [];
    const target=el.matches('input')?el.closest('label')||el:el,r=target.getBoundingClientRect();
    const problems=[];
    if(r.width<43.9||r.height<43.9)problems.push(`target ${el.id||el.textContent.trim()}: ${r.width.toFixed(1)}×${r.height.toFixed(1)}`);
    if(!el.matches('input')&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))problems.push(`clipped ${el.id||el.textContent.trim()}`);
    if(!el.matches('input,select,summary')&&!el.getAttribute('aria-label')&&!el.textContent.trim())problems.push(`unnamed ${el.id}`);
    return problems;
  }));
  expect(failures).toEqual([]);
  const textFailures=await root.locator('h1:visible,h2:visible,h3:visible,h4:visible,p:visible,dt:visible,dd:visible,th:visible,td:visible,.brand strong:visible').evaluateAll(items=>items.flatMap(el=>{
    const box=el.matches('.brand strong')?el.parentElement:el;
    return box.scrollWidth>box.clientWidth+1?[`${el.tagName}: ${el.textContent.trim()}`]:[];
  }));expect(textFailures).toEqual([]);
  const close=root.locator('.dialog-close button');
  if(await close.count()){
    await expect(close).toBeInViewport();
    const title=await root.locator('.dialog-header>div').boundingBox(),button=await close.boundingBox();
    expect(title.x+title.width).toBeLessThanOrEqual(button.x+1);
  }
}
for(const width of [320,375,390,768,1024,1440])for(const language of ['en','vi'])test(`ten screens fit ${width}px ${language} in source and production`,async({page})=>{
  test.setTimeout(90000);await page.setViewportSize({width,height:width<700?844:900});await page.emulateMedia({reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const entry of entries){
    const session=await uiSession(page);try{
      await seedScreenHistory(session);const visited=[];
      await visitScreens({page,session,entry,language,theme:language==='en'?'light':'dark',onScreen:async(name,root)=>{
        await test.step(name,async()=>{
          await expect(page.locator('html')).toHaveAttribute('lang',language);await expect(page.locator('html')).toHaveAttribute('data-theme',language==='en'?'light':'dark');
          visited.push(name);await geometry(page,root);
          if(name==='calendar'){
            const profile=(await session.call(session.user,session.day,'GET','/api/progress')).body;
            await expect(page.locator('#accountStats dd')).toHaveText([String(profile.days),String(profile.streak),String(profile.best)]);
            await expect(page.locator('#calendar button')).toHaveCount(30);await expect(page.locator('#calendar .completed')).toHaveCount(profile.days);
          }
          if(name==='leaderboard'){
            const data=(await session.call(session.user,session.day,'GET','/api/community')).body;
            await expect(page.locator('#weeklyRanking')).toHaveAttribute('aria-pressed','true');
            await expect(page.locator('#rankings tr')).toHaveCount(data.weekly.entries.length);
            const shown=await page.locator('#rankings tr').allTextContents();
            data.weekly.entries.forEach((r,i)=>{expect(shown[i]).toContain(r.village);expect(shown[i]).toContain(String(r.score))});
            expect(await root.innerText()).not.toContain(session.user);
          }
          if(name==='results'){
            await expect(page.locator('#sharetext')).toHaveValue(/Daily Village/);
            expect(await page.locator('#sharetext').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
            await expect(page.locator('#highlights')).toContainText(language==='en'?'Village builder':'Người dựng làng');
          }
        });
      }});
      expect(visited).toHaveLength(10);
    }finally{await page.unrouteAll({behavior:'wait'});await session.close()}
  }
  expect(errors).toEqual([]);
});
