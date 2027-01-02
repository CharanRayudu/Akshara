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
    mouse=tab.mouse
    ev("newTab({name:'Drawing',pages:[blank()]})")
    def at(x,y):
        return ev("([x,y])=>{const r=$('sheet').getBoundingClientRect();return [r.left+x*scale,r.top+y*scale]}",[x,y])
    def drag(a,b):
        mouse.move(*at(*a))
        mouse.down()
        mouse.move(*at(*b),steps=6)
        mouse.up()
    def tool(name):
        tab.click('#tools [data-tool='+name+']')
    tool('line')
    drag((120,130),(320,230))
    assert ev("current().kind==='line'&&Math.abs(current().angle-26.565)<.2")
    mouse.click(*at(321,230))
    mouse.move(*at(180,300))
    assert ev("!!draftLine&&!!document.querySelector('.segmentPreview')")
    mouse.click(*at(180,300))
    assert ev("Math.abs(current().x-lineEnds(page().frames[0])[1].x)<.01")
    tool('pointer')
    assert tab.locator('.selected .edgeGrip').count()==2
    drag((180,300),(210,150))
    assert ev("current().angle<0&&Math.abs(current().x-320)<1")
    drag((320,230),(140,210))
    assert ev("Math.abs(lineEnds(current())[1].x-210)<1&&Math.abs(current().x-140)<1")
    ev("change(()=>Object.assign(current(),{stroke:'#dd3322',strokeWidth:3,strokeType:'dash'}))")
    kb.press('Control+c')
    kb.press('Control+v')
    assert ev("""()=>{const f=current(),n=document.querySelector('.selected .frameStroke line')
        return page().frames.length===3&&f.stroke==='#dd3322'&&f.strokeWidth===3&&f.strokeType==='dash'&&
        n.getAttribute('stroke')===f.stroke&&n.getAttribute('fill')==='none'&&n.hasAttribute('stroke-dasharray')}""")
    tool('straight')
    drag((100,360),(310,353))
    assert ev("current().angle===0")
    tool('box')
    drag((75,320),(385,425))
    assert ev("current().fill==='transparent'&&current().strokeWidth===1")
    tool('pointer')
    mouse.click(*at(220,360))
    assert ev("current()?.kind==='line'")
    tool('circle')
    drag((80,450),(280,550))
    assert tab.locator('.selected .edgeGrip').count()==4
    tool('pointer')
    kb.down('Shift')
    drag((280,500),(230,500))
    kb.up('Shift')
    assert ev("current().kind==='circle'&&current().w===current().h&&Math.abs(current().w-150)<1")
    drag((155,425),(155,415))
    assert ev("current().h>current().w")
    kb.down('Shift')
    tool('circle')
    drag((315,470),(400,515))
    kb.up('Shift')
    assert ev("current().w===current().h&&current().fill==='transparent'")
    tool('line')
    mouse.click(*at(150,180))
    kb.press('Escape')
    assert ev("!draftLine&&!document.querySelector('.segmentPreview')")
    tool('box-frame')
    drag((100,530),(250,590))
    assert ev("current().kind==='image'&&current().shape==='box'&&current().strokeWidth===1")
    ev("toggleEmptyFrame()")
    assert ev("current().kind==='box'&&!current().shape")
    ev("toggleEmptyFrame()")
    assert ev("current().kind==='image'&&current().shape==='box'")
    print('Both endpoints, click snapping, constraint, stroke paste, hollow hit testing and circle grips passed')
    ev("""()=>{newTab({name:'Scripts',pages:[blank()]})
        add({...frame('text',80,80,400,110,'(A+B)2 H2O 12th 5 1/2 11/2',18,'#000000'),font:'Arial'})}""")
    for a,b,cmd in [(5,6,'super'),(8,9,'sub'),(13,15,'super'),(16,21,'fraction'),(22,26,'fraction')]:
        ev("([a,b])=>{const n=document.querySelector('.selected .body');selectRange(n,a,b);capture(n,true)}",[a,b])
        tab.click('#'+cmd)
    assert ev("""async()=>{
        const f=current(),file=new File([await checkedPMD()],'Scripts.pmd')
        const {next}=await readPublication(file)
        const t=next.pages[0].frames[0]
        const expected=['super','sub','super','super',undefined,'sub','super','super','sub']
        if(t.text!==f.text||![5,8,13,18,19,20,22,23,25].every((k,i)=>styleAt(t,k).script===expected[i]))
            throw Error(JSON.stringify(runsOf(t)))
        doc=structuredClone(next)
        const u=doc.pages[0].frames[0]
        putRuns(u,runsOf(u).map(r=>r.text==='th'?{...r,script:'sub'}:r))
        const updated=await reviseSource({file,original:next},doc)
        const result=await readPublication(new File([updated],file.name))
        return styleAt(result.next.pages[0].frames[0],13).script==='sub'
    }""")
    print('Superscript, subscript, ordinals and fractions survived PMD creation and revision')
    ev("""()=>{newTab({name:'Grow',pages:[blank()]})
        add({...frame('text',80,80,105,32,'First',12,'#000000'),angle:24,font:'Arial'})
        const n=document.querySelector('#sheet .selected .body')
        selectRange(n,5,5);capture(n,true)}""")
    for line in ['Second','Third','Fourth']:
        kb.press('Enter')
        before=ev("current().h")
        kb.insert_text(line)
        assert ev("current().h") == before
    assert ev(r"""()=>{
        const f=current(),node=document.querySelector('#sheet .selected .body')
        const theta=f.angle*Math.PI/180,delta=(f.h-32)/2
        return f.text==='First\nSecond\nThird\nFourth'&&f.h>=67&&
         Math.abs(f.x-80+Math.sin(theta)*delta)<.01&&Math.abs(f.y-80+(1-Math.cos(theta))*delta)<.01&&
         node.scrollHeight<=node.clientHeight&&node.scrollTop===0
    }""")
    print('Enter expands a rotated frame once per line, with its top edge fixed')
    ev("newTab({name:'Overlay',pages:[blank()]});page().frames.push(frame('text',100,100,380,230,'Keep this text',14));render()")
    for shape in ('box','circle','polygon','box-frame','circle-frame','polygon-frame','line','straight'):
        tool(shape)
        drag((155,160),(305,245))
        assert ev("page().frames.length===2"),shape
        tab.locator('.selected .deleteFrame').click()
        assert ev("page().frames.length===1&&page().frames[0].text==='Keep this text'"),shape
    print('Drawing over text and deleting each overlay passed')
    assert not errors,errors
    browser.close()
http.shutdown()
