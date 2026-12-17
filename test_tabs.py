"""Exercise the editor through visible UI with browser keyboard and mouse input."""
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from studio import Handler,server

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
    ev=tab.evaluate
    kb=tab.keyboard
    for count in (1,2):
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files('sample.pmd')
        for _ in range(100):
            if ev(f"doc.name==='sample' && tabStates.length==={count}"): break
            tab.wait_for_timeout(50)
    assert tab.locator('.publications button').count()==4
    ev("setTool('pointer');select(0)")
    n=ev('page().frames.length')
    kb.press('Control+c')
    tab.locator('.publications button').first.click()
    kb.press('Control+v')
    assert ev('page().frames.length')==n+1
    tab.mouse.move(550,350)
    assert ev("['hRule','vRule'].every(id=>$(id).style.getPropertyValue('--cursor'))")
    pin=tab.locator('.indentPin.leftIndent').bounding_box()
    x,y=pin['x']+5,pin['y']+5
    tab.mouse.move(x,y)
    tab.mouse.down()
    tab.mouse.move(x+10,y,steps=5)
    tab.mouse.up()
    assert ev('current().leftIndent>0')
    tab.click('.deleteFrame')
    assert ev('page().frames.length')==n
    kb.press('Control+z')
    assert ev('page().frames.length')==n+1
    ev("setTool('text');select(0);selectRange($('sheet').querySelector('.selected .body'),0,3)")
    kb.press('Control+c')
    tab.locator('.publications button').nth(2).click()
    assert ev('page().frames.length')==n and ev('past.length')==0
    ev("setTool('text');select(0);selectRange($('sheet').querySelector('.selected .body'),0,0)")
    kb.press('Control+v')
    assert ev("current().text.startsWith('HelHello')"),ev('current().text')
    assert not errors,errors
    print('Two same-name PMDs, frame and text paste, undo, delete, ruler marks and indent drag passed')
    browser.close()
http.shutdown()
