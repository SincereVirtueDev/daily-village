import {test,expect} from '@playwright/test';
import {challenge,evaluate} from '../../public/engine.mjs';
import {starTargets,starsFor} from '../../public/progression.mjs';

test('new daily practice explains link ties and awards three attainable rating levels',async({page})=>{
  const day='2026-12-02',c=challenge(day),target=starTargets(c,2);
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:false,result:null,ratingVersion:2}}));
  for(const [name,stars] of [['one',1],['two',2],['three',3]]){
    await page.goto('/');await expect(page.locator('#ratingGuide')).toContainText('If points tie');
    const board=target.witnesses[name];
    for(let i=0;i<25;i++)if(c.base[i]==='empty'&&board[i]!=='empty'){
      await page.locator(`[data-tile="${board[i]}"]`).click();await page.locator('#board button').nth(i).click();
    }
    await page.locator('#finish').click();
    await expect(page.locator('#starRating')).toContainText(`${stars}/3 stars`);
    await expect(page.locator('#summary')).toContainText(String(evaluate(c,board).score));
  }
});
test('a pre-upgrade official result keeps its recorded rating rules',async({page})=>{
  const day='2026-12-02',c=challenge(day),board=starTargets(c,1).witness;
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official:true,result:{board,score:evaluate(c,board).score},ratingVersion:1}}));
  for(const width of [320,1440]){
    await page.setViewportSize({width,height:844});
    await page.goto('/');
    await expect(page.locator('#starRating')).toContainText(`${starsFor(c,board,1)}/3 stars`);
    await expect(page.locator('#summary')).toContainText(`${evaluate(c,board).score} village points`);
    await expect(page.locator('#ratingGuide')).toBeHidden();
    const [score,stars]=await page.locator('#summary,#starRating').evaluateAll(
      items=>items.map(item=>item.getBoundingClientRect().toJSON())
    );
    expect(score.width).toBeCloseTo(stars.width,0);
    expect(score.y).toBeCloseTo(stars.y,0);
    expect(score.height).toBeCloseTo(stars.height,0);
    expect(score.x+score.width).toBeLessThan(stars.x);
  }
});
