import {test,expect} from '@playwright/test';
import {challenge,solve,evaluate,neighbors} from '../../public/engine.mjs';
import {starTargets} from '../../public/progression.mjs';

function daily(page,day,official=false){return page.route('**/api/daily',route=>route.fulfill({json:{day,official,result:null,ratingVersion:day<'2026-12-02'?1:2}}))}
async function build(page,c,board){
  for(let i=0;i<25;i++)if(c.base[i]==='empty'&&board[i]!=='empty'){
    await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click();
  }
}
test('coincident historical targets explain the missing two-star interval in both languages',async({page})=>{
  await daily(page,'2026-12-01');await page.goto('/');
  await expect(page.locator('#starTargets [data-stars="2"]')).toHaveCount(0);
  await expect(page.locator('#starTargets [data-stars="3"]')).toContainText('≥ 42 Points');
  await expect(page.locator('#legacyRatingNote')).toBeVisible();
  await expect(page.locator('#legacyRatingNote')).toContainText('no separate 2-star level');
  await page.locator('#language').click();
  await expect(page.locator('#legacyRatingNote')).toContainText('không có mức 2 sao riêng biệt');
  await expect(page.locator('#ratingTitle')).toHaveText('Mục tiêu sao');
});
test('new target cards explain the higher-points alternative and preview the earned rating',async({page})=>{
  const day='2026-12-02',c=challenge(day),target=starTargets(c,2);
  await daily(page,day);await page.goto('/');
  await expect(page.locator('#starTargets .rating-tier')).toHaveCount(3);
  await expect(page.locator('#ratingPreview')).toHaveText('Complete the village first');
  await expect(page.locator('#starTargets [data-stars="2"]')).toContainText('or any higher point score');
  await expect(page.locator('#legacyRatingNote')).toBeHidden();
  await build(page,c,target.witnesses.two);
  await expect(page.locator('#ratingPreview')).toContainText('2/3 stars · if finished now');
  await expect(page.locator('#starTargets .earned')).toHaveCount(2);
  await expect(page.locator('#finishHint')).toContainText('still improve');
  await page.locator('#language').click();
  await expect(page.locator('#starTargets [data-stars="2"]')).toContainText('hoặc đạt số điểm cao hơn');
  await expect(page.locator('#ratingPreview')).toContainText('nếu hoàn tất ngay');
});
test('building guide opens from the dock, explains actual rules, fits 320px and restores focus',async({page})=>{
  await page.setViewportSize({width:320,height:740});await daily(page,'2026-12-01');await page.goto('/');
  await page.locator('#buildingRules').click();
  const rules=page.locator('#rules');await expect(rules).toBeVisible();
  await expect(rules.locator('.rule-buildings li')).toHaveCount(5);
  await expect(rules).toContainText('Diagonals never count');
  await expect(rules).toContainText('Fields do not pass water');
  await expect(rules).toContainText('Houses do not connect other houses');
  await expect(page.locator('#rulesGoals')).toContainText('2 Houses · 3 Rice fields · 3 Bamboo');
  expect(await rules.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');await expect(page.locator('#buildingRules')).toBeFocused();
  await page.locator('#language').click();await page.locator('#buildingRules').click();
  await expect(rules).toContainText('Ô chéo không được tính');
  await expect(rules).toContainText('Giếng không cần nối đường');
  expect(await rules.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  await rules.getByRole('button',{name:'Bắt đầu xây'}).click();await expect(rules).toBeHidden();
});
test('an unready placement does not count and Find problem focuses an unobscured plot',async({page})=>{
  const day='2026-12-01',c=challenge(day),i=c.base.findIndex((tile,index)=>tile==='empty'&&!neighbors(index).some(j=>['pond','well'].includes(c.base[j])));
  await page.setViewportSize({width:320,height:740});await daily(page,day);await page.goto('/');
  await page.locator('[data-tile="farm"]').click();await page.locator('#board button').nth(i).click();
  await expect(page.locator('#feedback')).toHaveText('Rice needs adjacent water');
  await expect(page.locator('#objectives')).toContainText('0/3');
  await expect(page.locator('#finish')).toBeDisabled();
  await page.locator('#focusIssue').click();await expect(page.locator('#board button').nth(i)).toBeFocused();
  const plot=await page.locator('#board button').nth(i).boundingBox(),dock=await page.locator('.toolkit').boundingBox();
  expect(plot.y).toBeGreaterThanOrEqual(0);expect(plot.y+plot.height).toBeLessThanOrEqual(dock.y);
  await expect(page.locator('#guideText')).toContainText('Find problem');
  await page.locator('#undo').click();await expect(page.locator('#focusIssue')).toBeHidden();
});
test('completion focuses the result, keeps practice distinct and leaves the score unchanged',async({page})=>{
  const day='2026-12-01',c=challenge(day),board=solve(c);
  await page.setViewportSize({width:390,height:844});await daily(page,day);await page.goto('/');
  await expect(page.locator('#submissionNote')).toContainText('does not enter the leaderboard');
  await build(page,c,board);await page.locator('#finish').click();
  await expect(page.locator('#result')).toBeFocused();await expect(page.locator('#result')).toBeInViewport();
  await expect(page.locator('#summary')).toContainText(`${evaluate(c,board).score} village points`);
  await expect(page.locator('#ratingPreview')).toContainText('Final rating');
  await expect(page.locator('.toolkit')).toBeHidden();
});
test('localized dock and short landscape layout remain usable without horizontal overflow',async({page})=>{
  await daily(page,'2026-12-02');
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:640,height:375},{width:1280,height:900}]){
    await page.setViewportSize(viewport);await page.goto('/');
    if(await page.locator('html').getAttribute('lang')!=='vi')await page.locator('#language').click();
    await page.locator('[data-tile="tree"]').click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const dock=page.locator('.toolkit');await expect(dock).toBeVisible();
    if(viewport.width<=650&&viewport.height>480){
      const box=await dock.boundingBox(),position=await dock.evaluate(element=>getComputedStyle(element).position);
      if(position==='fixed'){expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(viewport.height)}
      else{
        expect(position).toBe('static');const grid=await page.locator('#board').boundingBox();expect(grid.y+grid.height).toBeLessThan(box.y);
        for(const button of await page.locator('.pick').all()){await button.scrollIntoViewIfNeeded();await expect(button).toBeInViewport()}
      }
      expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toolkit-height')))).toBeGreaterThan(100);
    }
    if(viewport.height<=480)expect(await dock.evaluate(element=>getComputedStyle(element).position)).toBe('static');
  }
});
test('choosing a building brings the mobile grid into view from the welcome area',async({page})=>{
  await daily(page,'2026-12-01');await page.setViewportSize({width:320,height:568});await page.goto('/');
  await page.locator('#language').click();
  await page.locator('[data-tile="home"]').click();
  const grid=await page.locator('#board').boundingBox(),dock=await page.locator('.toolkit').boundingBox();
  expect(grid.y).toBeGreaterThanOrEqual(0);expect(grid.y+grid.height).toBeLessThanOrEqual(dock.y);
  await expect(page.locator('[data-tile="home"]')).toBeFocused();
  await expect(page.locator('#guideText')).toContainText('ô trống');
});
