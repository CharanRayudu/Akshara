"""Run with the local AnuSM folder present. Keep private test documents in memory."""
import threading
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright
from studio import server, Handler
from legacy import FONTS, layouts

Handler.log_message=lambda *args:None
http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
assert len(FONTS)==105
print({k:len(v) for k,v in layouts().items()})
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    tab=browser.new_page(viewport={'width':1440,'height':960})
    tab.set_default_timeout(7000)
    errors=[]
    tab.on('pageerror',lambda err:errors.append(str(err)))
    tab.on('dialog',lambda d:(print(d.message[:120]),d.dismiss()))
    tab.goto(http.origin)
    tab.wait_for_selector('#anuFont')
    loaded=tab.evaluate("async()=> (await Promise.allSettled([...anu.fonts.values()].map(f=>f.load()))).filter(r=>r.status==='fulfilled').length")
    assert loaded==len(FONTS),loaded
    print('fonts loaded',loaded)
    tab.click('#fresh')
    for layout,letters in [('apple','suaixi'),('doe','lzngig')]:
        tab.select_option('#keys','anu-'+layout)
        tab.click('#addText')
        tab.keyboard.type(letters)
        codes=tab.evaluate('[...current().text].map(c=>c.charCodeAt(0)-0xf000)')
        print(layout,codes)
        assert codes==[96,179,129,176,81,174,176]
        tab.click('#chart')
        tab.click('#help button')
    tab.locator('#sheet .selected .body').screenshot(path='typing-proof.png')
    for file in Path('Telugu typing').glob('sale *.pmd'):
        tab.click('#fresh')
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files(file)
        tab.locator('#pages button').nth(8).wait_for()
        print(tab.inner_text('#status'))
        count=tab.locator('#pages button').count()
        assert count in (17,41)
        assert tab.evaluate('doc.pages.every(p=>p.frames.every(f=>!f.fitRatio||f.fitRatio===1))')
        assert tab.evaluate("""()=>{
          const story=doc.pages.flatMap(p=>p.frames).find(f=>f.headingAlign&&savedComposition.has(f))
          if(!story)return false
          const body=document.createElement('div')
          paintStory(body,story)
          return !!body.querySelector('.nativeLine')&&body.textContent===story.text
        }""")
        if count==17:
            assert tab.evaluate('doc.pages[5].frames.filter(f=>f.cell).length')==28
            assert tab.evaluate("""()=>{
              view.editArt=true
              setTool('pointer')
              go(5)
              const rules=document.querySelectorAll('#sheet .backgroundEdit .artTarget')
              const cells=Array.from(document.querySelectorAll('#sheet .frame[data-i]')).filter(
                node=>page().frames[Number(node.dataset.i)]?.cell)
              const ok=rules.length===7&&cells.length===28&&cells.every(node=>{
                const body=node.querySelector('.body')
                return body.scrollHeight<=body.clientHeight&&body.scrollWidth<=body.clientWidth&&
                  getComputedStyle(body).pointerEvents==='none'
              })
              setTool('text')
              go(0)
              return ok&&!view.editArt
            }""")
        assert tab.evaluate("doc.pages.flatMap(p=>p.frames).filter(f=>!f.pasteboard).length")>=(61 if count==17 else 139)
        assert tab.evaluate("doc.pages.every(p=>p.frames.some(f=>f.pasteboard))")
        assert tab.evaluate("doc.pages.every(p=>p.frames.every(f=>!f.runs||f.runs.map(r=>r.text).join('')===f.text))")
        selected=tab.evaluate("""()=>{
          let total=0
          for(const [i,p] of doc.pages.entries()){
            if(!p.frames.some(f=>f.kind!=='text'))continue
            go(i)
            for(const [j,f] of p.frames.entries()){
              if(f.kind==='text')continue
              artworkPalette()
              document.querySelector('[data-artwork="'+j+'"]').click()
              if(current()!==f||!document.querySelector('#sheet .selected.artTarget[data-i="'+j+'"]'))
                throw Error('Artwork selection failed on page '+(i+1)+' frame '+j)
              total++
            }
          }
          setTool('text')
          go(0)
          return total
        }""")
        print(selected,'drawings selected through the artwork palette')
        tab.evaluate('prepare()')
        assert tab.evaluate('JSON.stringify(doc)===JSON.stringify(lastSaved)')
        tab.emulate_media(media='print')
        assert tab.evaluate("""()=>[...document.querySelectorAll('#output .body')].every(n=>n.scrollHeight<=n.clientHeight+1)""")
        pdf=fitz.open(stream=tab.pdf(prefer_css_page_size=True,print_background=True),filetype='pdf')
        tab.emulate_media(media='screen')
        print('PDF pages',len(pdf),'fonts',sorted({f[3].split('+')[-1] for p in pdf for f in p.get_fonts()}))
        assert len(pdf)==tab.locator('#pages button').count()
        assert [p.number+1 for p in pdf if not p.get_text()]==([7] if len(pdf)==17 else [18])
        if count==17:
            # Check actual printed ink along each interior vertical divider.
            # DOM line counts alone missed transparent strokes in the old importer.
            for number,columns in {6:[199,256,360,436],10:[188,260,355,440],
                                   11:[198,356],12:[198,355],13:[202,349],16:[188,260,355,440]}.items():
                page=pdf[number-1]
                raster=page.get_pixmap(colorspace=fitz.csGRAY)
                top,bottom={6:(400,530),10:(490,585),11:(133,694),12:(190,480),
                            13:(110,710),16:(460,550)}[number]
                for x in columns:
                    dark=sum(min(raster.pixel(j,y)[0] for j in range(x-2,x+3))<200
                             for y in range(top,bottom))
                    assert dark>.9*(bottom-top),(number,x,dark)
            print('PDF grid visibility passed on all six forms')
        body=tab.locator('#sheet .body').filter(has=tab.locator('span')).first
        body.focus()
        tab.keyboard.press('Control+Home')
        tab.keyboard.type('lzngig')
        assert tab.evaluate("current().runs.map(r=>r.text).join('')===current().text && current().text.startsWith(String.fromCharCode(0xf060,0xf0b3))")
        tab.keyboard.press('Control+z')
        # Verify the unedited source survives Save and re-import even with table graphics.
        assert tab.evaluate("JSON.stringify(doc)===JSON.stringify(lastSaved)")
        with tab.expect_download() as download:
            tab.click('#save')
        saved=download.value.path().read_bytes()
        assert saved==file.read_bytes()
        tab.click('#fresh')
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files({'name':'roundtrip.pmd','mimeType':'application/octet-stream','buffer':saved})
        tab.locator('#pages button').nth(8).wait_for()
        assert tab.evaluate("doc.pages.length")==count
        if count==41:
            for _ in range(2):
                assert tab.evaluate("""async()=>{
                    const frames=doc.pages[16].frames,g=frames.find(f=>f.metafile)
                    if(!g?.group)return false
                    const members=frames.filter(f=>f.group===g.group)
                    members.forEach(f=>f.x+=2)
                    g.angle=(g.angle||0)+13
                    const b=await checkedPMD(true)
                    await openPublication(new File([b],'Compass.pmd'))
                    const p=doc.pages[16],m=p.frames.find(f=>f.metafile)
                    return m?.group && m.angle===g.angle && m.src===g.src && members.length===5 &&
                        members.every(t=>p.frames.some(f=>f.group===m.group && f.kind===t.kind &&
                            f.text===t.text && Math.abs(f.x-t.x)<.1 && Math.abs(f.y-t.y)<.1))
                }""")
            print('Two native compass group moves passed')
    assert not errors,errors
    browser.close()
http.shutdown()
