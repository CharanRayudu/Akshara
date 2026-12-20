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
    ev=tab.evaluate
    tab.click('#box')
    tab.click('#paintFrame')
    tab.fill('[name=weight]','3')
    tab.select_option('[name=pattern]','dash')
    tab.fill('[name=paint]','#23cc75')
    tab.click('.publicationSettings button')
    assert ev("current().fill==='#23cc75'&&current().strokeWidth===3")
    ev('prepare()')
    assert tab.locator('#output .frameStroke rect').first.get_attribute('stroke-dasharray')=='15 4.5'
    ev("""()=>{doc.pages=[blank(),blank()];index=sel=0;
        page().frames=[frame('text',20,20,140,55,'alpha bravo hello world second line flowing over',14)]
        doc.pages[1].frames=[frame('text',20,20,210,110,'',14)]
        render()}""")
    original=ev('current().text')
    tab.click('#linkFrame')
    tab.click('.publicationSettings button')
    assert ev("doc.pages[1].frames[0].text.length>0")
    assert ev("chainOf(current()).map(t=>t.frame.text).join('')")==original
    ev("selectRange($('sheet').querySelector('.selected .body'),0,3);characterDialog()")
    tab.fill('[name=tracking]','100')
    tab.click('.publicationSettings button')
    assert ev('current().runs[0].tracking===100 && current().runs[0].text==="alp"')
    kb.type('New')
    assert ev("chainOf(current()).map(t=>t.frame.text).join('')")=='New'+original[3:]
    ev("textFlowDialog(true)")
    tab.click('.publicationSettings button')
    ev("selectRange($('sheet').querySelector('.selected .body'),0)")
    kb.insert_text('word '*300)
    assert ev("doc.pages.length>2 && chainOf(current()).map(t=>t.frame.text).join('')")==('word '*300)+'New'+original[3:]
    assert ev("async()=>{const data=JSON.stringify(doc);await openPublication(new File([data],'flow.akshara'));return JSON.stringify(doc)===data}")
    print('Stroke, fill, tracking, flow, typing and save/reopen passed')
    with tab.expect_file_chooser() as fc:
        tab.click('#openFile')
    fc.value.set_files('sample.pmd')
    for _ in range(80):
        if ev("doc.name==='sample'"):break
        tab.wait_for_timeout(100)
    assert ev("""async()=>{
        const f=page().frames[0];updateStoryText(f,'Hallo')
        const bytes=await checkedPMD()
        const result=await readPublication(new File([bytes],'sample.pmd'))
        return result.next.pages[0].frames[0].text==='Hallo'
    }""")
    assert ev("""async()=>{page().frames[0].nonprinting=true;try{await checkedPMD();return false}catch{return true}}""")
    print('PMD text correction and layout rejection passed')
    # Real native records, without relying on a sidecar or the original tab.
    assert ev("""async()=>{
        newTab({name:'Structure',pages:[blank(),blank()]})
        for(const [i,p] of doc.pages.entries()){
            p.frames.push({...frame('text',60,80,200,60,i?'bravo':'alpha ',14,'#000000'),
                font:'Arial',chain:'story',order:i})
        }
        for(const [i,kind] of ['box','circle'].entries()){
            doc.pages[0].frames.push({...outlineShape(kind,80+100*i,250,60,50),group:'art'})
        }
        for(let i=0;i<2;i++){
            const bytes=await checkedPMD(true)
            await openPublication(new File([bytes],'structure.pmd'))
            const [a,b]=doc.pages.map(p=>p.frames.find(f=>f.chain))
            const art=doc.pages[0].frames.filter(f=>f.group)
            if(!a||!b||a.chain!==b.chain||a.order!==0||b.order!==1||
               a.text!=='alpha '||b.text!==(i?'delta':'bravo')||art.length!==2||
               art[0].group!==art[1].group||Math.abs(art[0].x-80-i*4)>.1)return false
            updateStoryText(b,'delta')
            for(const f of art)f.x+=4
        }
        return true
    }""")
    print('Two-page linked story and moving group passed')
    for file in Path('Telugu typing').glob('sale *.pmd'):
        with tab.expect_file_chooser() as fc:
            tab.click('#openFile')
        fc.value.set_files(file)
        for _ in range(1200):
            if ev('doc.name')==file.stem:break
            tab.wait_for_timeout(100)
        assert ev('doc.name')==file.stem
        result=ev("""async()=>{
            const candidates=doc.pages.flatMap(p=>p.frames).filter(f=>f.kind==='text'&&!f.cell&&f.text.length>5&&/[0-9]/.test(f.text))
            for(const f of candidates.slice(0,6)){
                const text=f.text
                updateStoryText(f,text.replace(/[0-9]/,x=>x==='8'?'9':'8'))
                try{
                    const data=await checkedPMD()
                    if(!sourcePMD.native)return data.length===(sourcePMD.unmodified||sourcePMD.file).size
                    const expanded=PM.relationships(data,doc,true)
                    if(!expanded)return false
                    const {next}=await readPublication(new File([expanded.bytes],'correction.pmd'))
                    return next.pages.some(p=>p.frames.some(t=>t.text===f.text))
                }
                catch(e){updateStoryText(f,text)}
            }
            return false
        }""")
        print('In-memory correction,',ev('doc.pages.length'),'pages',result)
        assert result
        if ev('doc.pages.some(p=>p.frames.some(f=>f.cell))'):
            assert ev("""async()=>{
                const cells=()=>doc.pages.flatMap(p=>p.frames.filter(f=>f.cell))
                const before=cells().map(f=>f.text)
                for(let i=0;i<2;i++){
                    for(const f of cells()){
                        const runs=runsOf(f).map(r=>({...r}))
                        runs[0].text=i?runs[0].text.slice(1):runs[0].text[0]+runs[0].text
                        putRuns(f,runs)
                    }
                    const data=await checkedPMD(true)
                    await openPublication(new File([data],'cells.pmd'))
                    if(cells().length!==before.length||cells().some((f,j)=>
                        f.text!==(i?before[j]:before[j][0]+before[j])))return false
                }
                return true
            }""")
            print('Variable-length table cells passed')
        if ev('doc.pages.length')==41:
            ev("""()=>{
                doc=structuredClone(sourcePMD.expanded||sourcePMD.snapshot||sourcePMD.original)
                go(40)
                add(frame('text',112,390,350,100,'తెలుగు\\nతెలుగు',18,'#000000'))
                add({...frame('text',112,550,350,80,'Second box',18,'#000000'),font:'Arial'})
            }""")
            with tab.expect_download(timeout=30000) as download:
                kb.press('Control+Shift+s')
            saved=download.value.path().read_bytes()
            assert saved[:8]==bytes.fromhex('d0cf11e0a1b11ae1')
            with tab.expect_file_chooser() as fc:
                tab.click('#openFile')
            fc.value.set_files({'name':'added.pmd','mimeType':'application/octet-stream','buffer':saved})
            for _ in range(1200):
                if ev("doc.name==='added'"):break
                tab.wait_for_timeout(100)
            assert ev("doc.name==='added'")
            assert ev(r"""()=>{
                const frames=doc.pages[40].frames
                return frames.some(f=>f.text===PM.anuTelugu('తెలుగు')+'\n'+PM.anuTelugu('తెలుగు'))&&
                 frames.some(f=>f.text==='Second box')&&frames.filter(f=>f.pasteboard).length===4
            }""")
            print('Save As and reopen with two appended frames passed')
    assert not errors,errors
    browser.close()
http.shutdown()
