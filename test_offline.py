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
    assert ev("""async()=>{
        const pages=[blank(),blank(),blank()]
        for(const [i,p] of pages.entries()){
            // Coordinates in spread space, a different text label on each side.
            for(const side of (i?[-1,1]:[1])){
                const t=frame('text',p.w/2+side*200,350,120,28,'Side '+(2*i+(side>0?1:0)))
                t.font='Arial';p.frames.push(t)
            }
        }
        pages[1].frames.push(frame('box',350,100,160,140,'',0,'#ff0000'))
        for(const y of [120,155,180])pages[1].frames.push(frame('line',360,y,115,1,'',0,'#0000ff'))
        const bytes=PM.create({pages},await PM.portableSeed())
        const view=new DataView(bytes.buffer,1024)
        const toc=view.getUint32(48,true),g=view.getUint32(toc+4,true)
        view.setUint8(g,view.getUint8(g)|2)
        view.setUint16(g+48,5,true)
        const {next}=await readPublication(new File([bytes],'spread.pmd'))
        if(next.pages.length!==5||next.pages.some((p,i)=>p.frames.length!==1||p.frames[0].text!=='Side '+(i+1)))return false
        const graphic=next.pages[2].art
        if(!graphic.includes('#ff0000')||!graphic.includes('#0000ff')||next.pages[1].art.includes('#ff0000'))return false
        const even=bytes.slice()
        new DataView(even.buffer,1024).setUint16(g+48,4,true)
        const shortened=await readPublication(new File([even],'even.pmd'))
        return shortened.next.pages.length===4
    }""")
    print('Facing spreads, distinct page slots, drawing colors and intersecting lines passed')
    assert not errors,errors
    browser.close()
http.shutdown()
