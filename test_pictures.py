"""Round-trip single-block and segmented masked pictures through native PMDs."""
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
    for kind in ('circle','box','polygon'):
        ev("""kind=>{
            newTab({name:'Test',pages:[blank()]})
            setTool('pointer')
            const c=document.createElement('canvas')
            c.width=kind==='polygon'?240:120
            c.height=c.width*2/3
            const ctx=c.getContext('2d')
            ctx.fillStyle='#125577'
            ctx.fillRect(0,0,c.width,c.height)
            ctx.fillStyle='#ffaa00'
            ctx.fillRect(c.width/6,c.height/4,c.width*2/3,c.height/2)
            page().frames=[{...frame('image',100,100,240,160),src:c.toDataURL()},outlineShape(kind,140,120,160,120)]
            render()
            selectObjects()
            maskSelection()
            add(outlineShape('box',375,145,60,55))
            selectObjects()
            groupSelection()
        }""",kind)
        for x in (100,110):
            result=ev("""async()=>{
                const b=await checkedPMD(true)
                await openPublication(new File([b],'Cycle.pmd'))
                setTool('pointer')
                pickFrame(page().frames.findIndex(f=>f.src),false)
                const f=current(), img=new Image()
                img.src=f.src
                await img.decode()
                const c=document.createElement('canvas'),ctx=c.getContext('2d')
                ctx.drawImage(img,0,0,60,40)
                const rgb=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3)
                return [selectedFrames().length,f.mask?.outline.kind,f.x,rgb(2,2),rgb(30,20),img.naturalWidth]
            }""")
            assert result==[2,kind,x,[18,85,119],[255,170,0],240 if kind=='polygon' else 120],result
            kb.press('Shift+ArrowRight')
        kb.press('Control+Alt+Shift+g')
        ev('()=>{pickFrame(page().frames.findIndex(f=>f.src),false);maskSelection(true)}')
        result=ev("""async()=>{
            const b=await checkedPMD(true)
            await openPublication(new File([b],'Unmasked.pmd'))
            return page().frames.map(f=>[f.kind,f.x,!!f.mask])
        }""")
        assert ['image',120,False] in result and [kind,160,False] in result,result
        assert ev('''async kind=>{
            const src=page().frames.find(f=>f.src).src
            newTab({name:'Placed',pages:[blank()]})
            page().frames=[{...outlineShape('image',50,50,240,160),shape:kind,src}]
            const b=await checkedPMD(true)
            await openPublication(new File([b],'PlacedAgain.pmd'))
            const f=page().frames[0]
            return !!f.src && f.mask?.outline.kind===kind && f.mask.w===1 && f.mask.h===1
        }''',kind),kind
        print(kind,'picture cycles and unmask passed')
    assert not errors,errors
    browser.close()
http.shutdown()
