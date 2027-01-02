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
    assert tab.input_value('#keys')=='anu-apple'
    tab.click('#addText')
    assert ev('current().font')=='AnupamaThin'
    kb.type('kYjici')
    assert ev("current().text===PM.anuTelugu('రక్షకుడు')")
    assert ev("[...PM.anuTelugu('క్ష')].map(c=>c.charCodeAt(0)&255)")==[72,155,198]
    assert ev("PM.repairKsha(PM.anuTelugu('క')+'\\uf0c2')===PM.anuTelugu('క్ష')")
    for keys,word in [(';shkg','పత్రం'),('bidhk','ముద్ర'),('bjhke','మక్రా'),('bjehk','మక్రా'),('b%je','మక్రా'),('b;hkr','మప్రి'),('bFhkw','మశ్రీ'),('bFwhk','మశ్రీ'),('sjhk','తక్ర')]:
        kb.type(' '+keys)
        assert ev("word=>current().text.endsWith(' '+PM.anuTelugu(word))",word),keys
    for key,sign in zip('erwipuo[ty]HWE','ాిీుూెేైొోౌ్ృౄ'):
        kb.type(' Y'+key)
        assert ev("sign=>current().text.endsWith(' '+PM.anuTelugu('క్ష'+sign))",sign),key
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
        kb.type(' fehk Fwhk' if layout=='apple' else ' bedj Mrdj')
        assert ev("current().text.endsWith(' \\uf0a2\\uf022\\uf08c \\uf04e')"),ev("[...current().text].map(c=>c.charCodeAt(0)&255)")
        assert ev("PM.anuTelugu('వ్రా')==='\\uf0a2\\uf022\\uf08c' && PM.anuTelugu('శ్రీ')==='\\uf04e'")
        assert ev("PM.repairRa('\\uf022\\uf08c\\uf0e3')===PM.anuTelugu('వ్రా')")
        ev("insert(activeState(),' \\uf022\\uf08c\\uf0e3')")
        tab.locator('summary').get_by_text('Type',exact=True).click()
        tab.get_by_text('Fix Telugu ర ఒత్తు',exact=True).click()
        assert ev("current().text.endsWith(' '+PM.anuTelugu('వ్రా'))")
        # Replace only the first encoded piece of the last ka in ప్రత్యేక.
        # The trailing mark must not remain on the next letter.
        ev("insert(activeState(),' '+PM.anuTelugu('ప్రత్యేక')+' '+PM.anuTelugu('ప్రణాళిక'))")
        ev("""()=>{const s=activeState(),i=s.f.text.lastIndexOf(' ')-2
          selectRange(s.body,i,i+1)}""")
        kb.type('a' if layout=='apple' else 'n')
        assert ev("current().text.endsWith(PM.anuTelugu('ప్రత్యేల')+' '+PM.anuTelugu('ప్రణాళిక'))"),ev("[...current().text].map(c=>c.charCodeAt(0)&255)")
        ev("selectRange(activeState().body,current().text.length)")
        kb.press('ArrowLeft')
        assert ev('readRange(activeState().body).start===current().text.length-2')
        kb.press('Shift+ArrowRight')
        assert ev("getSelection().toString()===PM.anuTelugu('క')")
        kb.press('ArrowRight')
        kb.press('Backspace')
        assert ev("current().text.endsWith(PM.anuTelugu('ప్రణాళి'))")
        ev("insert(activeState(),PM.anuTelugu('క'))")
        ev("selectRange(activeState().body,current().text.lastIndexOf(' ')+1)")
        kb.press('Delete')
        assert ev("current().text.endsWith(' '+PM.anuTelugu('ణాళిక'))")
        ev("insert(activeState(),PM.anuTelugu('ప్ర'))")
        assert ev("current().text.endsWith(PM.anuTelugu('ప్రణాళిక'))")
        ev('selectRange(activeState().body,current().text.length)')
        kb.type(' jh"' if layout=='apple' else ' kd<')
        assert ev("current().text.endsWith(' '+PM.anuTelugu('క్ష'))")
        before=ev('current().text')
        result=ev("""async()=>{
            const b=await checkedPMD(true)
            await openPublication(new File([b],'Fonts.pmd'))
            return page().frames.filter(f=>f.text).map(f=>f.font)
        }""")
        assert ev("page().frames.find(f=>f.text).text")==before
        assert result==[font],result
        print(layout,font,'passed')
    assert not errors,errors
    browser.close()
http.shutdown()
