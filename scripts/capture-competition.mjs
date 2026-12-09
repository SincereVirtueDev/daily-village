// Start MOCK_REDDIT_USER=1 npm run preview first. These are mock screenshots,
// never real Reddit player statistics or deployment evidence.
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {challenge,solve} from '../public/engine.mjs';

const base=process.env.PREVIEW_URL||'http://127.0.0.1:4173';
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw Error('Use a local loopback mock preview only');
const output=fileURLToPath(new URL('../docs/screenshots/',import.meta.url));await mkdir(output,{recursive:true});
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await page.goto(base);await page.locator('#board button').first().waitFor();
  if(!(await page.locator('#mode').innerText()).includes('Local mock'))throw Error('Start the signed-in local mock preview');
  const day=(await page.locator('#date').innerText()).match(/\d{4}-\d{2}-\d{2}/)[0],c=challenge(day),board=solve(c);
  if(!board)throw Error('No solver witness');
  if(!await page.locator('#result').isVisible()){
    for(let i=0;i<25;i++)if(c.base[i]==='empty'&&board[i]!=='empty'){
      await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click();
    }
    await page.locator('#finish').click();await page.locator('#result').waitFor({state:'visible'});
  }
  await page.locator('#openProgress').click();await page.locator('#calendar button').first().waitFor();
  await page.screenshot({path:`${output}/mobile-calendar-mock.png`,animations:'disabled'});
  await page.locator('#progressDialog').getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('#openCommunity').click();await page.locator('#rankOptIn').waitFor();
  await page.locator('#rankOptIn').check();await page.waitForFunction(()=>document.getElementById('personalRank').textContent==='Your rank: 1');
  await page.screenshot({path:`${output}/mobile-community-mock.png`,animations:'disabled'});
  await page.locator('#communityDialog').getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('#language').click();await page.locator('#openSettings').click();
  await page.screenshot({path:`${output}/mobile-settings-vi.png`,animations:'disabled'});
  console.log(`Captured local mock progress, one simulated community completion, and Vietnamese settings for ${day}. No Reddit service was contacted.`);
}finally{await browser.close()}
