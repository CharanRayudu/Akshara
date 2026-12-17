"""Use an isolated Chrome instance for Akshara workspace regression tests."""
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from studio import Handler,server

Handler.log_message=lambda *a:None
http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    tab=browser.new_page(viewport={"width":1366,"height":768})
    tab.set_default_timeout(4000)
    errors=[]
    tab.on('pageerror',lambda e: errors.append(str(e)))
    ev=tab.evaluate
    tab.goto(http.origin)
    tab.wait_for_selector('.commandIcon')
    tab.screenshot(path='Review/workspace-ui.png')
    assert tab.locator('header .commandIcon').count()==29
    def menu(top,name,child=None):
        tab.locator('summary').filter(has_text=top).first.click()
        tab.locator('details[open] button[title="'+name+'"]').first.click()
        if child:
            tab.locator('.flyout button[title="'+child+'"]').click()
    def icon(name):
        tab.locator('header [title="'+name+'"]').click()
    def apply():
        tab.locator('.publicationSettings .primary').click()
    tab.click('#addText')
    tab.keyboard.type('Hello World')
    assert ev('current().text')=='Hello World'
    for _ in range(6):tab.keyboard.press('Backspace')
    tab.keyboard.press('Enter')
    tab.keyboard.type('World')
    ev("()=>{const b=$('sheet').querySelector('.body');selectRange(b,0,2);capture(b,true)}")
    menu('Type','Size','36 pt')
    assert ev("current().runs[0].size===36 && current().runs[0].text==='He' && current().runs[1].size!==36")
    icon('Increase Font Size')
    assert ev('current().runs[0].size===37')
    icon('Paragraph Specs')
    tab.fill('[name="leftIndent"]','16')
    apply()
    icon('Indent')
    assert ev("current().leftIndent===28 && $('sheet').querySelector('.body').style.paddingLeft==='28px'")
    icon('Outdent')
    icon('Bullets and Numbering')
    tab.select_option('[name="mode"]','2')
    apply()
    assert ev('current().text')=='1.\tHello\n2.\tWorld'
    ev('changeList(0)')
    assert ev('current().text')=='Hello\nWorld'
    menu('Type','Horizontal Scale','80%')
    assert ev('current().horizontalScale')==80
    tab.click('#plus')
    tab.click('#plus')
    tab.click('#pages button:first-child')
    tab.keyboard.press('Control+PageUp')
    assert ev('index')==2
    tab.keyboard.press('Control+PageDown')
    assert ev('index')==0
    tab.click('#box')
    menu('Element','Lock Position')
    x=ev('current().x')
    tab.keyboard.press('ArrowRight')
    assert ev('current().x')==x
    menu('Element','Unlock')
    menu('Element','Stroke','4 pt')
    assert ev('current().strokeWidth')==4
    menu('Element','Non-Printing')
    ev('prepare()')
    assert ev("$('output').querySelectorAll('.frame').length") == 1
    menu('View','Entire Pasteboard')
    assert ev("scale*page().w < desk.clientWidth/2")
    tab.click('[data-tool="pointer"]')
    for button in ['middle','left']:
        old=ev('desk.scrollTop')
        if button=='left':tab.keyboard.down('Space')
        tab.mouse.move(550,365)
        tab.mouse.down(button=button)
        tab.mouse.move(600,415)
        tab.mouse.up(button=button)
        if button=='left':tab.keyboard.up('Space')
        assert ev('desk.scrollTop')<old,button
    assert ev("page().frames.length===2 && current().x")==x
    with tab.expect_download() as request:
        icon('HTML Export')
    html=request.value.path().read_text(encoding='utf8')
    assert 'Hello' in html.replace('</span>','').split('<body>')[-1] or 'World' in html
    assert '<script' not in html
    ev('''()=>{
       doc={name:'Details',pages:[blank()]};index=0;sel=0
       page().frames=[frame('image',10,10,200,200),frame('circle',60,60,100,100)]
       render();setTool('pointer');pickFrame(0,false);pickFrame(1,true)
    }''')
    menu('Element','Mask')
    assert ev("page().frames.length===1 && $('sheet').querySelector('.body').style.clipPath.startsWith('ellipse')")
    menu('Element','Unmask')
    assert ev("page().frames.length===2 && page().frames[1].x===60")
    menu('Window','Show Layers…')
    tab.locator('.layerRow button').first.click()
    assert ev("!$('sheet').querySelector('.frame:not([hidden])')")
    tab.locator('.layerRow button').first.click()
    tab.keyboard.press('Escape')
    ev('select(0)')
    menu('Window','Show Hyperlinks…')
    tab.fill('#contents input','https://example.org')
    tab.locator('#contents button').first.click()
    assert ev("current().href==='https://example.org'")
    assert not errors,errors
    print('Toolbar, character ranges, paragraphs, lists, history, lock, stroke, print visibility, pasteboard drag and HTML passed')
    browser.close()
http.shutdown()
