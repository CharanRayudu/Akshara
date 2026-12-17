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
    tab.click('#addText')
    ev=tab.evaluate
    def check(condition):
        for _ in range(100):
            if ev(condition):
                return
            tab.wait_for_timeout(20)
        raise AssertionError((condition,ev('current()?.text'),errors))
    kb.type('Sample')
    def percent():
        return round(ev('scale*75'),2)
    for key,want in [('Control+1',100),('Control+=',125),('Control+Shift+=',150),('Control+-',125),('Control+NumpadAdd',150),('Control+NumpadSubtract',125)]:
        kb.press(key)
        assert percent()==want,(key,percent())
    kb.type('XYZ')
    assert ev('current().text')=='SampleXYZ'
    kb.press('Control+0')
    assert ev("zoomMenu.value==='0'")
    tab.select_option('#zoom','1')
    assert percent()==75
    pos='''()=>{const b=$('sheet').getBoundingClientRect();return [(500-b.left)/scale,(400-b.top)/scale]}'''
    before=ev(pos)
    tab.mouse.move(500,400)
    kb.down('Control')
    tab.mouse.wheel(0,-100)
    check('scale>1')
    kb.up('Control')
    assert max(abs(x-y) for x,y in zip(before,ev(pos)))<1
    cdp=tab.context.new_cdp_session(tab)
    for amount in (1.4,.7):
        old=percent()
        cdp.send('Input.synthesizePinchGesture',dict(x=500,y=400,scaleFactor=amount,gestureSourceType='mouse'))
        tab.wait_for_timeout(300)
        assert (percent()-old)*(amount-1)>0,(old,percent())
        assert ev('visualViewport.scale')==1
    kb.press('Control+0')
    print('Zoom, typing, pointer anchor, touchpad simulation passed')
    tab.context.grant_permissions(['clipboard-read','clipboard-write'])
    def choose(menu,label):
        group=tab.locator('#menus details').filter(has=tab.locator('summary',has_text=menu))
        group.locator('summary').click()
        group.locator('button').filter(has_text=label).first.click()
    kb.press('Home')
    kb.press('Shift+ArrowRight')
    choose('Edit','Copy')
    choose('Edit','Clear')
    assert ev('current().text')=='ampleXYZ'
    choose('Edit','Paste')
    check("current().text==='SampleXYZ'")
    ev("navigator.clipboard.writeText('new')")
    choose('Edit','Paste')
    check("current().text==='SnewampleXYZ'")
    choose('Edit','Select All')
    choose('Edit','Cut')
    assert ev('current().text')==''
    choose('Edit','Paste')
    check("current().text==='SnewampleXYZ'")
    ev("""()=>{
        window.print=()=>window.printed=true
        window.prompt=q=>q.startsWith('Find')?'abc':q.startsWith('Replace')?'DEF':'2'
        window.fixture=()=>{
            doc={name:'Test',pages:[blank(),blank()]}
            index=0;sel=0;setTool('text')
            page().frames=[frame('text',90,80,290,80,'abc abc'),frame('box',70,230,60,60)]
            render()
            const b=$('sheet').querySelector('.selected .body')
            selectRange(b,0,3);capture(b,true)
        }
    }""")
    inventory=ev('Object.entries(menus).flatMap(([menu,items],i)=>items.map(([name],j)=>[menu,name,i,j]))')
    tab.on('filechooser',lambda f:f.set_files([]))
    for menu,name,i,j in inventory:
        ev('fixture()')
        group=tab.locator('#menus details').nth(i)
        group.locator('summary').click()
        group.locator('button').nth(j).click()
        if menu=='File' and name.startswith('Save'):
            check('!savingPMD')
            assert not ev("document.querySelector('#popup').open"),ev("document.querySelector('#contents').textContent")
        if ev('!flyout.hidden'):
            assert tab.locator('.flyout button').count()>0,name
            ev('closeMenus()')
        assert not errors,(menu,name,errors)
        if name.startswith('Change All'):
            assert ev('current().text')=='DEF DEF'
        if name.startswith('Sort Pages'):
            assert ev('index===1 && page().frames.length===2')
        if name.startswith('Print'):
            check('window.printed')
        ev("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        if menu=='Window' and name.startswith('Show / Hide'):
            group.locator('summary').click()
            group.locator('button').nth(j).click()
    print(len(inventory),'commands invoked across nine menus')
    ev("view.masters=true;zoomAt(0)")
    def drag(x,y,dx,dy):
        tab.mouse.move(x,y)
        tab.mouse.down()
        tab.mouse.move(x+dx,y+dy,steps=5)
        tab.mouse.up()
    for tool in ev("[...$('tools').querySelectorAll('[data-tool]')].map(b=>b.dataset.tool)"):
        ev('fixture()')
        tab.click('#tools [data-tool="'+tool+'"]')
        assert ev('tool')==tool
        x,y,z=ev("()=>{let r=$('sheet').getBoundingClientRect();return [r.x,r.y,scale]}")
        if tool=='zoom':
            tab.mouse.click(x+280*z,y+400*z)
            assert ev('scale')>z
        elif tool=='hand':
            old=ev('desk.scrollTop')
            drag(x+280*z,y+400*z,45,40)
            assert ev('desk.scrollTop')!=old
        elif tool=='pointer':
            drag(x+150*z,y+110*z,50,20)
            assert ev('current().x')>90
        elif tool=='rotate':
            drag(x+150*z,y+110*z,0,40)
            assert ev('!!current().angle')
        elif tool=='crop':
            ev("""()=>{page().frames[1]={...page().frames[1],kind:'image',src:document.createElement('canvas').toDataURL()}; render()}""")
            drag(x+100*z,y+260*z,12,10)
            assert ev('!!current().crop')
            choose('Element','Reset crop')
            assert ev('!current().crop')
        else:
            drag(x+210*z,y+370*z,100,60)
            assert ev('page().frames.length')==3,tool
    print('14 toolbox actions passed')
    ev("fixture();window.prompt=()=> 'A';current().text='No. {{page}}';page().columns=3")
    choose('Layout','Save Page as Master')
    kb.press('PageDown')
    choose('Layout','Apply Master Pages')
    tab.click('.masterForm .primary')
    choose('Layout','Copy Master Guides')
    assert ev('page().columns')==3
    assert tab.locator('#sheet .masterLayer .body').first.text_content()=='No. 2'
    ev("async()=>{const file=new File([JSON.stringify(doc)],'master.akshara');await openPublication(file);prepare()}")
    assert tab.locator('#output .masterLayer .body').first.text_content()=='No. 2'
    assert ev('doc.pages[1].frames.length')==0
    print('Master assignment, guide copy, numbering, reopen and print layout passed')
    assert not errors,errors
    browser.close()
http.shutdown()
