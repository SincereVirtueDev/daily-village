// Local layout evidence only. Start `npm run preview` first.
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const base=process.env.PREVIEW_URL||'http://127.0.0.1:4173';
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw Error('Use a loopback preview only');
const output=fileURLToPath(new URL('../docs/screenshots/',import.meta.url));await mkdir(output,{recursive:true});
const browser=await chromium.launch();
try{
  for(const view of [
    {viewport:{width:360,height:568},scheme:'dark',name:'mobile-tools-vi-compact.png',tool:'farm'},
    {viewport:{width:320,height:900},scheme:'light',name:'mobile-stats-vi.png',stats:true},
    {viewport:{width:768,height:1024},scheme:'light',name:'tablet-toolkit-vi.png',fullPage:true},
    {viewport:{width:320,height:568},scheme:'light',name:'mobile-rules-aligned.png',rules:true},
    {viewport:{width:320,height:568},scheme:'light',name:'mobile-buttons-vi.png',home:true},
    {viewport:{width:1280,height:900},scheme:'light',name:'desktop-buttons-vi.png',fullPage:true},
    {viewport:{width:375,height:500},scheme:'light',name:'mobile-launch-local.png',launch:true},
  ]){
    const page=await browser.newPage({viewport:view.viewport,colorScheme:view.scheme,reducedMotion:'reduce'});
    await page.goto(view.launch?`${base}/launch.html`:base);
    if(view.launch){await page.locator('#launchPlay').waitFor();await page.locator('#launchLanguage').click()}
    else{await page.locator('.pick').last().waitFor();await page.locator('#language').click()}
    await page.waitForFunction(()=>document.documentElement.lang==='vi');
    if(view.tool)await page.locator(`[data-tile="${view.tool}"]`).click();
    if(view.rules){await page.locator('#help').click();await page.locator('#rules').waitFor({state:'visible'})}
    if(view.home){await page.locator('#openHome').click();await page.locator('#homeDialog').waitFor({state:'visible'})}
    const path=`${output}/${view.name}`;
    if(view.stats)await page.locator('.stats').screenshot({path,animations:'disabled'});
    else await page.screenshot({path,fullPage:!!view.fullPage,animations:'disabled'});
    console.log(`${view.name}: ${view.viewport.width}x${view.viewport.height}, ${view.scheme}, Vietnamese local preview`);
    await page.close();
  }
}finally{await browser.close()}
