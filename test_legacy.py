"""Run with the local AnuSM folder present. Keep private test documents in memory."""
import threading
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright
from studio import server, Handler
from legacy import FONTS, layouts

Handler.log_message=lambda *args:None
http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
assert len(FONTS)==105
print({k:len(v) for k,v in layouts().items()})
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    tab=browser.new_page(viewport={'width':1440,'height':960})
    tab.set_default_timeout(7000)
    errors=[]
    tab.on('pageerror',lambda err:errors.append(str(err)))
    tab.on('dialog',lambda d:(print(d.message[:120]),d.dismiss()))
    tab.goto(http.origin)
    tab.wait_for_selector('#anuFont')
    loaded=tab.evaluate("async()=> (await Promise.allSettled([...anu.fonts.values()].map(f=>f.load()))).filter(r=>r.status==='fulfilled').length")
    assert loaded==len(FONTS),loaded
    print('fonts loaded',loaded)
    tab.click('#fresh')
    for layout,letters in [('apple','suaixi'),('doe','lzngig')]:
        tab.select_option('#keys','anu-'+layout)
        tab.click('#addText')
        tab.keyboard.type(letters)
        codes=tab.evaluate('[...current().text].map(c=>c.charCodeAt(0)-0xf000)')
        print(layout,codes)
        assert codes==[96,179,129,176,81,174,176]
        tab.click('#chart')
        tab.click('#help button')
    tab.locator('#sheet .selected .body').screenshot(path='typing-proof.png')
    for file in Path('Telugu typing').glob('sale *.pmd'):
        tab.click('#fresh')
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files(file)
        tab.locator('#pages button').nth(8).wait_for()
        print(tab.inner_text('#status'))
        count=tab.locator('#pages button').count()
        assert count in (17,41)
        if count==17:
            assert tab.evaluate('doc.pages[5].frames.filter(f=>f.cell).length')==28
        assert tab.evaluate("doc.pages.flatMap(p=>p.frames).filter(f=>!f.pasteboard).length")>=(61 if count==17 else 139)
        assert tab.evaluate("doc.pages.every(p=>p.frames.some(f=>f.pasteboard))")
        assert tab.evaluate("doc.pages.every(p=>p.frames.every(f=>!f.runs||f.runs.map(r=>r.text).join('')===f.text))")
        tab.evaluate('prepare()')
        tab.emulate_media(media='print')
        assert tab.evaluate("""()=>[...document.querySelectorAll('#output .body')].every(n=>n.scrollHeight<=n.clientHeight+1)""")
        pdf=fitz.open(stream=tab.pdf(prefer_css_page_size=True,print_background=True),filetype='pdf')
        tab.emulate_media(media='screen')
        print('PDF pages',len(pdf),'fonts',sorted({f[3].split('+')[-1] for p in pdf for f in p.get_fonts()}))
        assert len(pdf)==tab.locator('#pages button').count()
        assert [p.number+1 for p in pdf if not p.get_text()]==([7] if len(pdf)==17 else [18])
        body=tab.locator('#sheet .body').filter(has=tab.locator('span')).first
        body.focus()
        tab.keyboard.press('Control+Home')
        tab.keyboard.type('lzngig')
        assert tab.evaluate("current().runs.map(r=>r.text).join('')===current().text && current().text.startsWith(String.fromCharCode(0xf060,0xf0b3))")
        tab.keyboard.press('Control+z')
        # Verify the unedited source survives Save and re-import even with table graphics.
        tab.evaluate("doc=structuredClone(sourcePMD.original);render()")
        with tab.expect_download() as download:
            tab.click('#save')
        saved=download.value.path().read_bytes()
        assert saved==file.read_bytes()
        tab.click('#fresh')
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files({'name':'roundtrip.pmd','mimeType':'application/octet-stream','buffer':saved})
        tab.locator('#pages button').nth(8).wait_for()
        assert tab.evaluate("doc.pages.length")==count
    assert not errors,errors
    browser.close()
http.shutdown()
