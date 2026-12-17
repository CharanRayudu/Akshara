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
    tab.route("https://**",lambda route:route.abort())
    ev("""()=>{doc.name='Exchange';const f=frame('text',60,80,380,70,'Akshara PMD offline',18,'#000000')
        Object.assign(f,{font:'Times New Roman',leftIndent:12,firstLine:6})
        page().frames.push(f,frame('box',80,160,120,60,'',0,'#ff0000'))
        doc.pages.push(blank())
        doc.pages[1].frames.push({...f,text:'Page two'})
        dirty=true;render()}""")
    ev('async()=>{await checkedPMD()}')
    for key in ('Control+s','Control+Shift+s'):
        with tab.expect_download() as dl:
            kb.press(key)
        assert dl.value.suggested_filename=='Exchange.pmd'
        data=dl.value.path().read_bytes()
        assert data[:8]==bytes.fromhex('d0cf11e0a1b11ae1')
        import sys
        if len(sys.argv)>1 and key=='Control+s':
            with open(sys.argv[1],'xb') as out:out.write(data)
        print(key, len(data),'native PMD bytes')
    assert ev("""async()=>{
        newTab({name:'Empty',pages:[blank()]})
        const b=await checkedPMD()
        return b.length>0
    }""")
    assert not errors,errors
    browser.close()
http.shutdown()
