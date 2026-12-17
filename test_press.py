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
    tab.set_default_timeout(15000)
    errors=[]
    tab.on('pageerror',lambda e:errors.append(str(e)))
    tab.goto(http.origin)
    tab.wait_for_selector('#anuFont')
    kb=tab.keyboard
    tab.click('#fresh')
    ev=tab.evaluate
    ev("""()=>{
        page().frames=[frame('box',70,100,70,60,'',12,'#00ffff'),frame('circle',200,100,70,60,'',12,'#000000'),frame('box',300,100,70,60,'',12,'#e51c78')]
        render();setTool('pointer')
    }""")
    nodes=tab.locator('#sheet .frame')
    nodes.nth(0).click()
    nodes.nth(1).click(modifiers=['Shift'])
    kb.press('Control+Alt+g')
    assert ev('!!current().group && page().frames[0].group===page().frames[1].group')
    kb.press('ArrowRight')
    assert ev('page().frames.map(f=>f.x)')==[71,201,300]
    tab.click('#clone')
    assert ev('page().frames.length===5 && page().frames[3].group===page().frames[4].group && current().group!==page().frames[0].group')
    kb.press('Control+Alt+Shift+g')
    assert ev('!current().group')
    kb.press('Control+z')
    kb.press('Control+z')
    assert ev('page().frames.length===3')
    print('Group, nudge, duplicate, ungroup and undo passed')
    ev("""async()=>{
        separationActive=true
        await renderPlates({pages:[[0,page()]],channels:[0,1,2,3,4],spot:'#e51c78',marks:true})
    }""")
    pdf=fitz.open(stream=tab.pdf(prefer_css_page_size=True,print_background=True),filetype='pdf')
    assert len(pdf)==5,len(pdf)
    for i,p in enumerate(pdf):
        pix=p.get_pixmap()
        assert abs(p.rect.width-655)<1 and abs(p.rect.height-902)<1,p.rect
        for x,channel in [(130,0),(260,3),(355,4)]:
            assert (pix.pixel(x,160)[0]<20)==(i==channel),(i,x,pix.pixel(x,160))
    print('CMYK and spot PDF knockout, sheet count and registration margins passed')
    ev("""()=>{
        window.onafterprint()
        page().frames=[frame('text',60,100,400,350,'Text wraps here. '.repeat(18),14),{...frame('circle',60,100,120,100),wrap:{mode:'contour',side:'right',gap:6}}]
        render()
    }""")
    assert ev("""()=>{const b=$('sheet').querySelector('.body'),r=document.createRange();r.setStart(b.lastChild,0);r.setEnd(b.lastChild,1);return (r.getBoundingClientRect().left-b.getBoundingClientRect().left)/scale>60}""")
    assert ev("page().frames[0].text===$('sheet').querySelector('.body').textContent")
    print('Contour wrap passed')
    assert ev("""async()=>{
      const f=frame('text',40,50,200,100,'Hello world',12,'#e01a5b')
      f.font='Arial'
      page().frames=[f,frame('box',90,240,70,60,'',12,'#009945')]
      doc.pages.push(structuredClone(page()))
      doc.pages[1].frames[0].text='A second page'
      const bytes=PM.create(doc)
      const r=await readPublication(new File([bytes],'test.pmd'))
      return r.next.pages.length===2 && r.next.pages[0].art.includes('#009945')
    }""")
    assert ev("async()=>!!(await checkedPMD())")
    assert ev("""async()=>{
        const c=document.createElement('canvas');c.width=180;c.height=180
        const ctx=c.getContext('2d');ctx.fillStyle='#123456';ctx.fillRect(0,0,180,180)
        const image={...frame('image',30,200,180,180),src:c.toDataURL()}
        page().frames.push(image)
        return (await checkedPMD()).length>95000
    }""")
    print('Native multi-page, color and picture export passed')
    with tab.expect_file_chooser() as fc:
        tab.click('#openFile')
    fc.value.set_files('sample.pmd')
    for _ in range(80):
        if ev("doc.name==='sample'"):break
        tab.wait_for_timeout(100)
    assert ev("""async()=>{page().frames[0].text='Hello World';return (await checkedPMD()).length>4096}""")
    for path in Path('Telugu typing').glob('sale *.pmd'):
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files(path)
        for _ in range(180):
            if ev("doc.name")==path.stem:break
            tab.wait_for_timeout(100)
        assert ev('doc.name')==path.stem
        result=ev("""async()=>{
           let reasons=new Set()
           for(const p of doc.pages)for(const f of p.frames){
              if(f.cell||!f.text||f.text.length<8)continue
              const before=structuredClone(f)
              const list=structuredClone(runsOf(f))
              const run=list.find(r=>/[0-9]/.test(r.text))
              if(!run)continue
              run.text=run.text.replace(/[0-9]/,'345')
              putRuns(f,list)
              try{
                 const result=await checkedPMD()
                 return [true,result.length]
              }catch(e){reasons.add(e.message)}
              p.frames[p.frames.indexOf(f)]=before
           }
           return [false,[...reasons].slice(0,4)]
        }""")
        print('Longer text on imported PMD',ev('doc.pages.length'),result)
        assert result[0]
    assert not errors,errors
    browser.close()
http.shutdown()
