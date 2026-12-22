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
    for layout,letters,font in [('apple','suaixi','AnupamaThin'),('doe','lzngig','AnupamaBold')]:
        ev("newTab({name:'Fonts',pages:[blank()]})")
        tab.select_option('#keys',layout)
        tab.click('#addText')
        assert tab.input_value('#anuFont')==''
        assert tab.input_value('#barFont')=='Noto Serif Telugu'
        tab.select_option('#anuFont',font)
        assert tab.input_value('#keys')=='anu-'+layout
        tab.click('#addText')
        for control in ['#font','#barFont','#anuFont']:
            assert tab.input_value(control)==font,(control,tab.input_value(control))
        kb.type(letters)
        assert ev('[...current().text].map(c=>c.charCodeAt(0)-0xf000)')==[96,179,129,176,81,174,176]
        result=ev("""async()=>{
            const b=await checkedPMD(true)
            await openPublication(new File([b],'Fonts.pmd'))
            return page().frames.filter(f=>f.text).map(f=>f.font)
        }""")
        assert result==[font],result
        print(layout,font,'passed')
    assert not errors,errors
    browser.close()
http.shutdown()
