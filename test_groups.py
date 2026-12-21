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
    tool('pointer')
    ev("""()=>{
        page().frames=[
          {...frame('text',100,110,165,38,'Move as one',14,'#000000'),font:'Arial'},
          {...outlineShape('line',0,0,1,1),...segment({x:266,y:216},{x:112,y:168}),strokeType:'dash'},
          outlineShape('circle',290,110,85,85),
          {...outlineShape('box',130,250,90,44),angle:15},
          outlineShape('polygon',345,350,62,68)]
        render()
    }""")
    drag((400,330),(76,80))
    assert ev("selectedFrames().length===4"),ev("selectedFrames().map(f=>f.kind)")
    kb.press('Control+Alt+g')
    assert ev("selectedFrames().every(f=>f.group===current().group&&f.group)")
    def move_handle(dx,dy):
        box=tab.locator('.moveSelection').bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']/2
        mouse.move(x,y)
        mouse.down()
        scale=ev("scale")
        mouse.move(x+dx*scale,y+dy*scale,steps=8)
        mouse.up()
    move_handle(-170,20)
    assert ev("page().frames[0].x<0&&page().frames[4].x===345")
    kb.press('Control+a')
    assert ev("selectedFrames().length===5")
    kb.press('Control+Shift+a')
    assert ev("!selectedFrames().length")
    def cycle():
        return ev("""async()=>{
            const bytes=await checkedPMD(true)
            await openPublication(new File([bytes],'Mixed.pmd'))
            setTool('pointer')
            return page().frames.map(f=>[f.kind,f.x,f.y,f.group||null,f.angle||0])
        }""")
    for n in range(3):
        before=ev("page().frames.map(f=>[f.kind,f.x,f.y,f.group||null,f.angle||0])")
        after=cycle()
        assert len(after)==5 and len(set(f[3] for f in after if f[3]))==1,after
        for kind,x,y,g,angle in before:
            row=next(a for a in after if a[0]==kind)
            assert bool(row[3])==bool(g) and max(abs(row[1]-x),abs(row[2]-y),abs(row[4]-angle))<.12,after
        x,y=ev("()=>{const [a,b]=lineEnds(page().frames.find(f=>f.kind==='line'));return [(a.x+b.x)/2,(a.y+b.y)/2]}")
        drag((x,y),(x+45,y+10))
        assert ev("selectedFrames().length===4"),after
        assert ev("f=>page().frames.every(a=>{const b=f.find(t=>t[0]===a.kind);return Math.abs(a.x-b[1]-(a.group?45:0))<2})",after)
    kb.press('Control+Alt+Shift+g')
    assert not any(row[3] for row in cycle())
    # Build three levels and peel them independently across native saves.
    for count in [2, 3, 5]:
        ev("""n=>{
            const p=page()
            pickFrame(0,false)
            for(let i=1;i<n;i++)if(!selectedFrames().includes(p.frames[i]))pickFrame(i,true)
            groupSelection()
        }""",count)
    for count in [5, 3, 2]:
        cycle()
        ev("pickFrame(0,false)")
        assert ev("selectedFrames().length")==count
        kb.press('Control+Alt+Shift+g')
    assert not any(row[3] for row in cycle())
    # A background rectangle should stay behind the text after an edit.
    ev("""()=>{
        const box=page().frames.find(f=>f.kind==='box')
        box.behindText=true
        box.x+=4
    }""")
    for _ in range(2):
        cycle()
        assert ev("page().frames.find(f=>f.kind==='box').behindText")
        ev("page().frames.find(f=>f.kind==='box').x+=3")
    assert not errors,errors
    print("Mixed selection, pasteboard movement, line drag, nested groups, ungroup and background order passed")
    browser.close()
http.shutdown()
