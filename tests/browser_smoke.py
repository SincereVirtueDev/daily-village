"""Run with Python Playwright and Chromium while npm run preview is active."""
from playwright.sync_api import sync_playwright
import os, json, subprocess
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True)
    page=b.new_page(viewport={'width':800,'height':900});errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(os.getenv('PREVIEW_URL','http://127.0.0.1:4173'))
    page.locator('#board button').first.wait_for()
    assert page.locator('#board button').count()==25
    page.locator('#help').click(); assert page.locator('#rules').is_visible();page.get_by_text("Let's build").click()
    page.locator('#board button:not([disabled])').first.click();assert page.locator('#undo').is_enabled();page.locator('#undo').click();assert page.locator('#undo').is_disabled()
    page.set_viewport_size({'width':375,'height':812});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    day=page.locator('#date').inner_text().split(' · ')[1].split(' ')[0]
    solution=json.loads(subprocess.check_output(['node','--input-type=module','-e',f"import {{challenge,sampleSolution}} from './public/engine.mjs'; const c=challenge('{day}');console.log(JSON.stringify({{base:c.base,board:sampleSolution(c)}}));"],text=True))
    for i,t in enumerate(solution['board']):
        if solution['base'][i]=='empty' and t!='empty':
            page.locator(f'[data-tile={t}]').click();page.locator('#board button').nth(i).click()
    assert page.locator('#finish').is_enabled();page.locator('#finish').click();assert page.locator('#result').is_visible();assert 'village points' in page.locator('#sharetext').input_value();assert not errors,errors
    print('Browser smoke passed')
    b.close()
