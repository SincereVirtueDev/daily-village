// Capture real local practice gameplay. Start `npm run preview` first.
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {challenge,solve} from '../public/engine.mjs';

const base=process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local preview URL only');
const output=fileURLToPath(new URL('../docs/screenshots/',import.meta.url));
await mkdir(output,{recursive:true});
const browser=await chromium.launch();
try{
  const launch=await browser.newPage({viewport:{width:375,height:500},deviceScaleFactor:1,colorScheme:'light'});
  await launch.goto(new URL('/launch.html',base).href);
  await launch.getByRole('button',{name:'Play daily village'}).waitFor();
  await launch.screenshot({path:`${output}/mobile-launch-local.png`,animations:'disabled'});
  console.log('mobile-launch-local.png: local inline launcher, mocked Reddit APIs');
  await launch.close();
  for(const view of [
    {name:'mobile-gameplay.png',viewport:{width:390,height:844},moves:5},
    {name:'desktop-complete.png',viewport:{width:1280,height:900},moves:Infinity},
    {name:'mobile-gameplay-dark.png',viewport:{width:390,height:844},moves:5,colorScheme:'dark'},
  ]){
    const page=await browser.newPage({viewport:view.viewport,deviceScaleFactor:1,reducedMotion:'reduce',colorScheme:view.colorScheme||'light'});
    await page.goto(base);
    await page.locator('#board button').first().waitFor();
    const day=(await page.locator('#date').innerText()).match(/\d{4}-\d{2}-\d{2}/)[0];
    const c=challenge(day),board=solve(c);
    if(!board)throw Error(`No solver witness for ${day}`);
    let placed=0;
    for(let i=0;i<board.length && placed<view.moves;i++){
      if(c.base[i]!=='empty'||board[i]==='empty')continue;
      await page.locator(`[data-tile="${board[i]}"]`).click();
      await page.locator('#board button').nth(i).click();placed++;
    }
    if(view.moves===Infinity){await page.locator('#finish').click();await page.locator('#result').waitFor({state:'visible'});}
    else await page.locator('#board').evaluate(element=>window.scrollTo(0,element.getBoundingClientRect().top+window.scrollY-90));
    await page.screenshot({path:`${output}/${view.name}`,fullPage:view.moves===Infinity,animations:'disabled'});
    console.log(`${view.name}: ${day}, ${placed} placements${view.moves===Infinity?', completed practice':''}`);
    await page.close();
  }
  const rules=await browser.newPage({viewport:{width:320,height:800},deviceScaleFactor:1,reducedMotion:'reduce',colorScheme:'light'});
  await rules.goto(base);await rules.locator('#board button').first().waitFor();
  await rules.locator('#language').click();
  await rules.screenshot({path:`${output}/mobile-start-vi.png`,animations:'disabled'});
  await rules.locator('#buildingRules').click();await rules.locator('#rules').waitFor({state:'visible'});
  await rules.screenshot({path:`${output}/mobile-rules-vi.png`,animations:'disabled'});
  console.log('mobile-start-vi.png and mobile-rules-vi.png: 320px local Vietnamese preview, no Reddit session');
  await rules.close();
  for(const colorScheme of ['light','dark']){
    const home=await browser.newPage({viewport:{width:363,height:640},deviceScaleFactor:1,colorScheme,reducedMotion:'reduce'});
    await home.goto(base);await home.locator('#board button').first().waitFor();
    await home.locator('#language').click();await home.locator('#openHome').click();
    await home.screenshot({path:`${output}/mobile-home-vi-${colorScheme}.png`,animations:'disabled'});
    console.log(`mobile-home-vi-${colorScheme}.png: actual local Vietnamese Home dialog, simulated color preference`);
    await home.close();
  }
}finally{await browser.close()}
