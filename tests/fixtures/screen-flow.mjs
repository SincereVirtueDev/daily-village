import {challenge,solve} from '../../public/engine.mjs';
import {shiftDay} from '../../public/progression.mjs';

export async function seedScreenHistory(session){
  for(let i=3;i>=1;i--){
    await session.seed({date:shiftDay(session.day,-i),visible:i<3});
    // The double never expires keys. These seeds represent separate UTC days,
    // so explicitly expire their two-second opt-in cooldown between dates.
    session.storage.values.delete(`dv:v1:privacy-rate:${session.user}`);
  }
  await session.seed({identity:'t2_other_simulated_village',visible:true});
}

// Every view is reached by real controls. Screens 6/9 share Community; screens
// 7/8 share My village. This does not invent separate routes for those panels.
export async function visitScreens({page,session,entry,language,theme,onScreen}){
  await page.goto(entry);await page.locator('.pick').last().waitFor();
  if(await page.locator('html').getAttribute('lang')!==language)await page.locator('#language').click();
  await page.locator('#openSettings').click();await page.locator('#appearanceSetting').selectOption(theme);await page.keyboard.press('Escape');
  const view=async(name,root,anchor)=>{if(anchor)await page.locator(anchor).scrollIntoViewIfNeeded();await onScreen(name,page.locator(root))};
  await page.locator('#openHome').click();await view('home','#homeDialog');
  await page.locator('#homeRules').click();await view('tutorial','#rules');
  await page.locator('.rules-start button').click();
  await page.locator('#openHome').click();await page.locator('#homePlay').click();
  await page.locator('#reset').click();
  const c=challenge(session.day),solution=solve(c),first=solution.findIndex((t,i)=>c.base[i]==='empty'&&t==='home');
  await page.locator('[data-tile="home"]').click();await page.locator('#board button').nth(first).click();
  await view('daily','main');
  await page.locator('#openHome').click();await page.locator('#homePractice').click();await page.locator('#practicePrev').click();
  await view('practice','main');
  await page.locator('#openHome').click();await page.locator('#homePlay').click();await page.locator('#reset').click();
  for(let i=0;i<25;i++)if(c.base[i]==='empty'&&solution[i]!=='empty'){
    await page.locator(`[data-tile="${solution[i]}"]`).click();await page.locator('#board button').nth(i).click();
  }
  await page.locator('#finish').click();await page.locator('#result').waitFor({state:'visible'});await view('results','#result');
  await page.locator('#openCommunity').click();await page.locator('#rankOptIn').waitFor({state:'visible'});
  await page.waitForFunction(()=>!document.getElementById('rankOptIn').disabled);
  await page.locator('#rankOptIn').check();await page.waitForFunction(()=>!document.getElementById('rankOptIn').disabled);
  await view('community','#communityDialog');
  await page.locator('#weeklyRanking').click();await view('leaderboard','#communityDialog','#weeklyRanking');
  await page.keyboard.press('Escape');await page.locator('#openProgress').click();await page.locator('#calendar button').last().waitFor();
  await view('calendar','#progressDialog');await view('achievements','#progressDialog','#accountAwards');
  await page.keyboard.press('Escape');await page.locator('#openSettings').click();await view('settings','#settingsDialog');
  await page.keyboard.press('Escape');
}
