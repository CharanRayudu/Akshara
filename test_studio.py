import threading
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright
from studio import server

http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    tab=browser.new_page(viewport={"width":1366,"height":900})
    tab.set_default_timeout(4000)
    errors=[]
    tab.on("pageerror",lambda e: errors.append(str(e)))
    tab.goto(http.origin)
    tab.evaluate("document.fonts.ready")
    tab.screenshot(path='preview.png')
    def load(path):
        with tab.expect_file_chooser() as dialog:
            tab.click('#openFile')
        dialog.value.set_files(path)
    load('sample.pmd')
    tab.locator('#sheet .body',has_text='Hello').wait_for()
    tab.eval_on_selector('#sheet img','i=>i.decode()')
    assert tab.locator('#sheet .body').first.inner_text()=='Hello'
    assert tab.eval_on_selector('#sheet img','i=>i.naturalWidth')>0
    tab.click('#fresh')
    tab.click('#addText')
    tab.keyboard.type('Hello')
    tab.click('#plus')
    for key,word in [('apple','suaixi'),('doe','lzngig')]:
        tab.select_option('#keys',key)
        tab.click('#addText')
        tab.keyboard.type(word)
        assert tab.locator('#sheet .selected .body').inner_text()=='తెలుగు',key
        tab.fill('#y','200' if key=='apple' else '300')
        tab.locator('#y').blur()
    tab.once("dialog",lambda d:d.accept())
    with tab.expect_download() as save:
        tab.click('#save')
    assert save.value.suggested_filename.endswith('.pmd')
    data=save.value.path().read_bytes()
    tab.click('#fresh')
    load({'name':'test.pmd','mimeType':'application/octet-stream','buffer':data})
    tab.locator('#pages button').nth(1).wait_for()
    tab.click('#pages button:last-child')
    assert tab.evaluate("page().frames.every(f=>f.font==='AnupamaThin'&&f.text===PM.anuTelugu('తెలుగు'))&&page().frames.length===2")
    pdf=fitz.open(stream=tab.pdf(prefer_css_page_size=True,print_background=True),filetype="pdf")
    print(len(pdf),[p.rect for p in pdf])
    assert len(pdf)==2
    assert 'Hello' in pdf[0].get_text()
    tab.click('#fresh')
    tab.click('#addText')
    for key,letter in zip('kan tam mal dev ben guj pun ori asa mar'.split(),'ಕகകकকકਕକকक'):
        tab.select_option('#keys',key)
        tab.keyboard.type('k')
        assert tab.locator('#sheet .selected .body').inner_text().endswith(letter),key
    tab.click('#clone')
    tab.click('#undo')
    assert tab.locator('#sheet .frame').count()==1
    tab.click('#redo')
    assert tab.locator('#sheet .frame').count()==2
    assert not errors,errors
    browser.close()
http.shutdown()
