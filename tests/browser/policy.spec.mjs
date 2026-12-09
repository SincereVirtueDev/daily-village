import {test,expect} from '@playwright/test';

test('privacy and support are available before the game requests account data',async({page})=>{
  const requests=[],errors=[];
  page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/'))requests.push(request.url())});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4175/index.html');
  await page.getByRole('button',{name:'Privacy, terms & support'}).click();
  await expect(page.getByRole('heading',{name:'Privacy policy'})).toBeVisible();
  await expect(page.locator('main')).toContainText('Message the mods');
  await page.locator('#policyLanguage').click();
  await expect(page.getByRole('heading',{name:'Chính sách quyền riêng tư'})).toBeVisible();
  expect(requests).toEqual([]);expect(errors).toEqual([]);
});

test('players can read data policy, terms and support instructions in either language',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  const settings=page.locator('#settingsDialog');
  await settings.getByText('Privacy policy',{exact:true}).click();
  await expect(settings).toContainText('Practice does not save account progress');
  await expect(settings).toContainText('Deleting a Reddit account does not trigger immediate cleanup');
  await settings.getByText('Game terms',{exact:true}).click();
  await expect(settings).toContainText('Message the mods');
  await expect(settings).toContainText('not sponsored or endorsed by Reddit');
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('#language').click();
  await page.getByRole('button',{name:'Cài đặt',exact:true}).click();
  await expect(settings.getByText('Chính sách quyền riêng tư',{exact:true})).toBeVisible();
  await expect(settings).toContainText('Không gửi mật khẩu');
});

test('backgrounding suspends sound and returning waits for player interaction',async({page})=>{
  await page.addInitScript(()=>{
    window.audioCalls={start:0,resume:0,suspend:0};
    // Instrument the sound output boundary; this does not test audible output.
    window.AudioContext=class{
      currentTime=0;destination={};
      createOscillator(){return {frequency:{},connect(){return {connect(){}}},start(){window.audioCalls.start++},stop(){}}}
      createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}
      resume(){window.audioCalls.resume++;return Promise.resolve()}
      suspend(){window.audioCalls.suspend++;return Promise.resolve()}
    };
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Sound off'}).click();
  expect(await page.evaluate(()=>window.audioCalls)).toEqual({start:1,resume:1,suspend:0});
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
  await page.locator('#board button:not([disabled])').first().click();
  expect(await page.evaluate(()=>window.audioCalls)).toEqual({start:1,resume:1,suspend:1});
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
  expect(await page.evaluate(()=>window.audioCalls.resume)).toBe(1);
  await page.locator('#board button:not([disabled])').last().click();
  expect(await page.evaluate(()=>window.audioCalls.resume)).toBe(2);
  await expect(page.getByRole('button',{name:'Sound on'})).toHaveAttribute('aria-pressed','true');
});
