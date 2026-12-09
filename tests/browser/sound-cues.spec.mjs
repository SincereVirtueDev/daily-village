import {test,expect} from '@playwright/test';
import {challenge,evaluate,solve} from '../../public/engine.mjs';
import {uiSession} from '../fixtures/ui-session.mjs';

test('all five gameplay cues render audio after opt-in',async({page})=>{
  const day='2026-12-02',c=challenge(day),witness=solve(c);
  expect(evaluate(c,witness).remaining).toBe(1);
  await page.addInitScript(()=>{
    const {createOscillator,createGain}=AudioContext.prototype;
    const cues=[];
    window.testCues=cues;
    AudioContext.prototype.createGain=function(){
      const gain=createGain.call(this),analyser=this.createAnalyser();
      analyser.fftSize=8192;
      gain.connect(analyser);
      gain.testAnalyser=analyser;
      return gain;
    };
    AudioContext.prototype.createOscillator=function(){
      const oscillator=createOscillator.call(this),{connect}=oscillator;
      oscillator.connect=function(gain){
        oscillator.addEventListener('ended',()=>{
          const samples=new Float32Array(gain.testAnalyser.fftSize);
          gain.testAnalyser.getFloatTimeDomainData(samples);
          cues.push({hz:oscillator.frequency.value,peak:Math.max(...samples)});
        },{once:true});
        return connect.call(this,gain);
      };
      return oscillator;
    };
  });
  const session=await uiSession(page,{day,user:null});
  try{
    await page.goto('http://127.0.0.1:4175/');
    const plot=i=>page.locator('#board button').nth(i),sound=page.locator('#sound');
    const moves=witness.flatMap((tile,i)=>c.base[i]==='empty'&&tile!=='empty'?[{i,tile}]:[]);
    const place=async({i,tile})=>{
      await page.locator(`[data-tile="${tile}"]`).click();
      await plot(i).click();
    };
    const cues=()=>page.evaluate(()=>window.testCues);
    await expect(sound).toHaveAttribute('aria-pressed','false');
    await place(moves[0]);
    const readBudget=page.locator('#budget');
    await expect(readBudget).not.toHaveText(`${c.budget}/${c.budget}`);
    await page.locator('#undo').click();
    await sound.click();
    await expect.poll(cues).toHaveLength(1);
    expect((await cues())[0]).toMatchObject({hz:440});
    await page.evaluate(()=>window.testCues.splice(0));

    for(const move of moves)await place(move);
    await expect(page.locator('#finish')).toBeEnabled();
    await place({i:witness.indexOf('empty'),tile:'home'});
    await expect(page.locator('#feedback')).toContainText('Not enough resources');
    await expect(readBudget).toHaveText(`1/${c.budget}`);
    await page.locator('#finish').click();
    await expect(page.locator('#summary')).toContainText('Practice result');
    await expect(page.locator('#highlights')).toContainText('Careful builder');
    await expect.poll(async()=>[...new Set((await cues()).map(({hz})=>hz))].sort((a,b)=>a-b))
      .toEqual([190,440,590,740,880]);
    for(const {peak} of await cues())expect(peak).toBeGreaterThan(0.001);
  }finally{
    await page.unrouteAll({behavior:'wait'});
    await session.close();
  }
});
