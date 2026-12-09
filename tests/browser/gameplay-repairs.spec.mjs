import {test,expect} from '@playwright/test';
import {challenge,evaluate,solve,neighbors} from '../../public/engine.mjs';

const day='2026-12-02';
async function daily(page,{official=false,result=null,...extra}={}){
  await page.route('**/api/daily',route=>route.fulfill({json:{day,official,result,...extra}}));
}
async function place(page,index,tile){
  await page.locator(`[data-tile="${tile}"]`).click();await page.locator('#board button').nth(index).click();
}
async function build(page,c,board){for(let i=0;i<25;i++)if(c.base[i]==='empty'&&board[i]!=='empty')await place(page,i,board[i])}

test('repeating a placement or erasing an empty plot does not create an undo step',async({page})=>{
  const c=challenge(day),i=c.base.indexOf('empty');await daily(page);await page.goto('/');
  await place(page,i,'erase');await expect(page.locator('#undo')).toBeDisabled();
  await place(page,i,'home');await place(page,i,'home');
  await page.locator('#undo').click();
  await expect(page.locator('#board button').nth(i)).toHaveAttribute('aria-label',/empty/);
  await expect(page.locator('#undo')).toBeDisabled();
  await expect(page.locator('#budget')).toHaveText(`${c.budget}/${c.budget}`);
});
test('resetting the empty village does not add history, and undoing a real reset restores all resources and tiles',async({page})=>{
  const c=challenge(day),i=c.base.indexOf('empty');await daily(page);await page.goto('/');
  await page.locator('#reset').click();await expect(page.locator('#undo')).toBeDisabled();
  await place(page,i,'well');await page.locator('#reset').click();
  await expect(page.locator('#budget')).toHaveText(`${c.budget}/${c.budget}`);
  await page.locator('#undo').click();
  await expect(page.locator('#board button').nth(i)).toHaveAttribute('aria-label',/Well/);
  await expect(page.locator('#budget')).toHaveText(`${c.budget-2}/${c.budget}`);
  await page.reload();await expect(page.locator('#board button').nth(i)).toHaveAttribute('aria-label',/Well/);
});
test('zero-resource preview rejects overspending; replacement, erase and undo refund exactly',async({page})=>{
  const hardDay='2026-12-05',c=challenge(hardDay),board=solve(c),v=evaluate(c,board);
  expect(v.remaining).toBe(0);
  await page.route('**/api/daily',r=>r.fulfill({json:{day:hardDay,official:false}}));
  await page.addInitScript(({day,board})=>localStorage.setItem(`daily-village:draft:v1:${day}:practice`,JSON.stringify(board)),{day:hardDay,board});
  await page.goto('/');const i=board.indexOf('tree'),plot=page.locator('#board button').nth(i);
  await page.locator('[data-tile="home"]').click();await plot.focus();
  await expect(plot).toHaveClass(/preview-invalid/);await plot.click();
  await expect(page.locator('#feedback')).toContainText('Not enough resources');
  await expect(plot).toHaveAttribute('aria-label',/Bamboo/);await expect(page.locator('#budget')).toHaveText(`0/${c.budget}`);
  await expect(page.locator('#undo')).toBeDisabled();
  await place(page,i,'erase');await expect(page.locator('#budget')).toHaveText(`1/${c.budget}`);
  await expect(page.locator('#finish')).toBeDisabled();
  await page.locator('#undo').click();await expect(page.locator('#budget')).toHaveText(`0/${c.budget}`);
  await expect(page.locator('#finish')).toBeEnabled();
  const home=board.indexOf('home');await place(page,home,'road');
  await expect(page.locator('#budget')).toHaveText(`1/${c.budget}`);await expect(page.locator('#finish')).toBeDisabled();
});
test('a built well irrigates direct fields in the actual UI and undo removes that irrigation',async({page})=>{
  const c=challenge(day),well=c.base.findIndex((t,i)=>t==='empty'&&neighbors(i).filter(j=>c.base[j]==='empty'&&!neighbors(j).some(k=>c.base[k]==='pond')).length>=2);
  expect(well).toBeGreaterThanOrEqual(0);
  const fields=neighbors(well).filter(j=>c.base[j]==='empty'&&!neighbors(j).some(k=>c.base[k]==='pond')).slice(0,2);
  await daily(page);await page.goto('/');
  for(const i of fields)await place(page,i,'farm');
  for(const i of fields)await expect(page.locator('#board button').nth(i)).toHaveClass(/invalid/);
  await place(page,well,'well');
  for(const i of fields)await expect(page.locator('#board button').nth(i)).not.toHaveClass(/invalid/);
  await expect(page.locator('#score')).toHaveText('10');
  await page.locator('#undo').click();await expect(page.locator('#score')).toHaveText('0');
  for(const i of fields)await expect(page.locator('#board button').nth(i)).toHaveClass(/invalid/);
});
test('a newly connected path serves a house; undoing the path restores its problem state',async({page})=>{
  const c=challenge(day);let pair;
  for(let road=0;road<25&&!pair;road++)if(c.base[road]==='empty'&&neighbors(road).some(j=>c.base[j]==='road')){
    const home=neighbors(road).find(j=>c.base[j]==='empty'&&!neighbors(j).some(k=>c.base[k]==='road'));
    if(home!==undefined)pair={road,home};
  }
  expect(pair).toBeTruthy();await daily(page);await page.goto('/');
  await place(page,pair.home,'home');await expect(page.locator('#score')).toHaveText('0');
  await place(page,pair.road,'road');await expect(page.locator('#score')).toHaveText('6');
  await page.locator('#undo').click();await expect(page.locator('#score')).toHaveText('0');
  await expect(page.locator('#board button').nth(pair.home)).toHaveClass(/invalid/);
});
test('corrupt saved official scores or rating versions never render a completed result or crash practice',async({page})=>{
  const c=challenge(day),board=solve(c),score=evaluate(c,board).score;const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const result of [{board,score:score+999},{board,score,ratingVersion:99},{board:null,score},'corrupt',0,false,'']){
    await page.unroute('**/api/daily');await daily(page,{official:true,result});await page.goto('/');
    await expect(page.locator('#result')).toBeHidden();await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
    await expect(page.locator('#feedback')).toContainText('different puzzle');
    await page.locator('#switchMode').click();await expect(page.locator('#board button:not([disabled])').first()).toBeEnabled();
  }
  expect(errors).toEqual([]);
});
test('a server-reported corrupt record locks official play while leaving practice available',async({page})=>{
  await daily(page,{official:true,submissionLocked:true,resultError:'Invalid saved record'});await page.goto('/');
  await expect(page.locator('#feedback')).toContainText('different puzzle');
  await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);
  await page.locator('#switchMode').click();await expect(page.locator('#board button:not([disabled])').first()).toBeEnabled();
});
test('an invalid successful submission response preserves the editable draft and shows no false completion',async({page})=>{
  const c=challenge(day),board=solve(c);await daily(page,{official:true});
  await page.route('**/api/finish',r=>r.fulfill({json:{board,score:9999,ratingVersion:2}}));
  await page.goto('/');await build(page,c,board);await page.locator('#finish').click();
  await expect(page.locator('#result')).toBeHidden();await expect(page.locator('#feedback')).toContainText('different puzzle');
  await expect(page.locator('#finish')).toBeEnabled();await expect(page.locator('#switchMode')).toBeEnabled();
  await page.reload();await expect(page.locator('#draftStatus')).toContainText('restored');
});
test('malformed drafts are ignored, while a valid unfinished village resumes with its rule warnings',async({page})=>{
  const c=challenge(day),dry=c.base.findIndex((t,i)=>t==='empty'&&!neighbors(i).some(j=>c.base[j]==='pond'));
  await daily(page);await page.goto('/');
  for(const draft of ['{broken','null','{}',JSON.stringify(Array(25)),JSON.stringify(Array(25).fill('constructor'))]){
    await page.evaluate(({key,value})=>localStorage.setItem(key,value),{key:`daily-village:draft:v1:${day}:practice`,value:draft});
    await page.reload();await expect(page.locator('#budget')).toHaveText(`${c.budget}/${c.budget}`);
    await expect(page.locator('#result')).toBeHidden();
  }
  await place(page,dry,'farm');
  await page.reload();await expect(page.locator('#draftStatus')).toContainText('restored');
  await expect(page.locator('#board button').nth(dry)).toHaveClass(/invalid/);
  await expect(page.locator('#finish')).toBeDisabled();
});
test('logged-out Home daily play returns to today after visiting an older practice draft',async({page})=>{
  await daily(page);await page.goto('/');await page.locator('#practicePrev').click();
  await expect(page.locator('#practiceDate')).toHaveText('2026-12-01');
  const previous=challenge('2026-12-01'),i=previous.base.indexOf('empty');await place(page,i,'home');
  await page.locator('#openHome').click();await page.locator('#homePlay').click();
  await expect(page.locator('#date')).toContainText(day);await expect(page.locator('#practiceDate')).toHaveText(day);
  await page.locator('#practicePrev').click();await expect(page.locator('#board button').nth(i)).toHaveAttribute('aria-label',/House/);
});
test('the production Vite client completes the same canonical puzzle and score',async({page})=>{
  const c=challenge(day),board=solve(c),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await daily(page);await page.goto('http://127.0.0.1:4175/');
  await build(page,c,board);await expect(page.locator('#score')).toHaveText(String(evaluate(c,board).score));
  await page.locator('#finish').click();await expect(page.locator('#summary')).toContainText('Practice result');
  await expect(page.locator('#summary')).toContainText(`${evaluate(c,board).score} village points`);
  await expect(page.locator('#board button:not([disabled])')).toHaveCount(0);expect(errors).toEqual([]);
});
