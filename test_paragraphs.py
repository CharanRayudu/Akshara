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
    tab.mouse.move(540,350)
    first=ev("[$('x').value,$('y').value]")
    tab.mouse.move(600,396)
    assert all(ev("[$('x').value,$('y').value]")[i]!=first[i] for i in range(2)),first
    tab.click('#addText')
    kb.type('Left')
    kb.press('Enter')
    kb.type('Right')
    kb.press('Enter')
    kb.type('Center')
    assert ev("current().text")=='Left\nRight\nCenter'
    for offset,align in [(7,'right'),(12,'center')]:
        ev(f"""()=>{{let b=$('sheet').querySelector('.selected .body')
            selectRange(b,{offset});capture(b,true)}}""")
        tab.select_option('#align',align)
    assert ev("paragraphAlignments(current())")==['left','right','center'],ev('current()')
    assert ev("Array.from($('sheet').querySelectorAll('.storyParagraph'),p=>getComputedStyle(p).textAlign)")==['left','right','center']
    kb.type('X')
    assert ev("current().text")=='Left\nRight\nCXenter',ev('current().text')
    kb.press('Control+z')
    assert ev("""async()=>{
        const b=await checkedPMD()
        const p=await readPublication(new File([b],'lines.pmd'))
        return paragraphAlignments(p.next.pages[0].frames[0]).join()==='left,right,center'
    }""")
    print('Live palette coordinates and per-paragraph alignment save/reopen passed')
    import sys
    if len(sys.argv)>1:
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files(sys.argv[1])
        tab.locator('#pages button').nth(16).wait_for(timeout=30000)
        assert ev("doc.pages.length") == 17
        for n in (10,11,12,13,17):
            tab.locator('#pages button').nth(n-1).click()
            print(n,ev("""[page().frames.length,page().art.length,page().frames.filter(f=>f.pasteboard).length]"""))
            assert ev("page().frames.some(f=>f.pasteboard&&f.x>page().w&&f.text.length===848)")
            if n!=17:assert ev("new DOMParser().parseFromString(page().art,'image/svg+xml').getElementsByTagNameNS('*','line').length>=3")
            if n==11:
                assert ev("page().frames.length===11")
                assert ev("page().frames.filter(f=>f.text.includes('WITNESS')).length>=3")
        assert ev("""async()=>{const b=await checkedPMD();return b.length===sourcePMD.file.size}""")
        assert ev("""async()=>{
            const f=doc.pages[3].frames[0]
            f.lineAlign=paragraphAlignments(f)
            f.lineAlign[1]='right'
            const b=await checkedPMD()
            const p=await readPublication(new File([b],'edited.pmd'))
            return p.next.pages.length===17&&paragraphAlignments(p.next.pages[3].frames[0])[1]==='right'&&p.next.pages[10].frames.some(f=>f.pasteboard)
        }""")
        print('17 pages, page 11 witnesses, table art, shared pasteboard and native save passed')
    assert not errors,errors
    browser.close()
http.shutdown()
