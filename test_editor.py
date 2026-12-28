"""Exercise the editor through visible UI with browser keyboard and mouse input."""
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from studio import Handler,server
import fitz

Handler.log_message=lambda *a: None
http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    tab=browser.new_page(viewport={"width":1440,"height":960})
    tab.set_default_timeout(5000)
    errors=[]
    tab.on('pageerror',lambda e:errors.append(str(e)))
    tab.goto(http.origin)
    tab.wait_for_selector('#anuFont')
    def load(path):
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files(path)
        tab.locator('#pages button').nth(8).wait_for()
    kb=tab.keyboard
    tab.click('#fresh')
    tab.select_option('#keys','system')
    tab.click('#addText')
    kb.type('Hello World')
    kb.press('Home')
    kb.press('Shift+ArrowRight')
    tab.fill('#barFont','Georgia')
    kb.press('Enter')
    tab.locator('#barFont').blur()
    assert tab.evaluate("current().runs.map(r=>[r.text,r.font])")==[['H','Georgia'],['ello World','Noto Serif Telugu']]
    tab.locator('#sheet .body span').last.click()
    kb.press('End')
    tab.select_option('#keys','anu-apple')
    kb.type('suaixi')
    assert tab.evaluate("current().runs.at(-1).font==='AnupamaThin' && current().text.length===18")
    tab.select_option('#keys','system')
    kb.type('abc')
    assert tab.evaluate("current().runs.at(-1).text==='abc' && current().runs.at(-1).font==='Arial'")
    kb.press('Control+a')
    kb.press('Control+c')
    original=tab.evaluate('current().text')
    tab.click('#plus')
    tab.click('#addText')
    kb.press('Control+v')
    assert tab.evaluate('current().text')==original
    assert tab.evaluate("current().runs[0].font==='Georgia'&&current().runs.at(-1).font==='Arial'")
    kb.press('Control+a')
    kb.press('Control+x')
    assert tab.evaluate("current().text===''")
    kb.press('Control+v')
    assert tab.evaluate('current().text')==original
    kb.press('PageUp')
    assert tab.evaluate('index')==0
    kb.press('PageDown')
    assert tab.evaluate('index')==1
    kb.press('Control+g')
    tab.fill('#pageNumber','1')
    tab.press('#pageNumber','Enter')
    assert tab.evaluate('index')==0
    tab.click('#margins')
    tab.fill('input[name=top]','65')
    tab.check('input[name=all]')
    tab.click('.marginDialog button')
    assert tab.evaluate('doc.pages.every(p=>p.margins.top===65)')
    grip=tab.locator('#grip')
    point=grip.bounding_box()
    tab.mouse.move(point['x']+10,point['y']+9)
    tab.mouse.down()
    tab.mouse.move(220,110,steps=10)
    tab.mouse.up()
    assert tab.locator('#controlBar.floating').count()==1
    grip.dblclick()
    assert tab.locator('#controlBar.floating').count()==0
    tab.locator('#sheet .body').first.click()
    print('Clipboard, navigation, margins and palette passed')
    print('Mixed type and caret input passed')
    tab.click('[data-tool="pointer"]:is(button)')
    area=tab.locator('#sheet .frame').first.bounding_box()
    tab.fill('#w','180')
    tab.locator('#w').blur()
    x,y=area['x']+20,area['y']+30
    tab.mouse.move(x,y);tab.mouse.down();tab.mouse.move(x-225,y,steps=8);tab.mouse.up()
    assert tab.evaluate('current().x+current().w<0')
    assert tab.locator('#sheet .selected').is_in_viewport() if hasattr(tab.locator('#sheet'),'is_in_viewport') else tab.evaluate("document.querySelector('#sheet .selected').getBoundingClientRect().left>0")
    proof=fitz.open(stream=tab.pdf(prefer_css_page_size=True,print_background=True),filetype='pdf')
    assert not proof[0].get_text().strip()
    kb.press('Control+z')
    assert tab.evaluate('current().x===45')
    print('Pasteboard drag and undo passed')
    tab.click('button[data-tool=text]')
    import os
    if not os.environ.get('AKSHARA_TABLE_FIXTURE'):
        browser.close()
        print('Set AKSHARA_TABLE_FIXTURE to run the private table test')
        raise SystemExit(0)
    load(Path(os.environ['AKSHARA_TABLE_FIXTURE']))
    span=tab.locator('#sheet .body span').first
    span.click()
    assert tab.evaluate("document.activeElement.isContentEditable")
    n=tab.evaluate('current().text.length')
    kb.type('suaixi')
    assert tab.evaluate('current().text.length')==n+7
    kb.press('Control+z')
    tab.locator('#pages button').nth(5).click()
    cell=tab.locator('#sheet .frame').nth(2).locator('.body')
    cell.click()
    assert tab.evaluate("current().cell")
    kb.press('Control+Home')
    kb.press('Shift+ArrowRight')
    tab.select_option('#anuFont','AnupamaBold')
    assert tab.evaluate("current().runs[0].text.length===1&&current().runs[0].font==='AnupamaBold'&&current().runs[1].font!=='AnupamaBold'")
    print('PMD mouse click, keyboard input and cell selection passed')
    assert not errors,errors
    browser.close()
http.shutdown()
