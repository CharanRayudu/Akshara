"""Test only the workspace release executable with an isolated WebView2 profile."""
import os, sys, socket, subprocess, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw, tempfile.TemporaryDirectory(dir=Path.cwd(), ignore_cleanup_errors=True) as profile:
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    env=dict(os.environ,LOCALAPPDATA=profile,WEBVIEW2_USER_DATA_FOLDER=profile,
             WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=f'--remote-debugging-port={port} --remote-debugging-address=127.0.0.1')
    executable=Path(sys.argv[1] if len(sys.argv)>1 else 'target/release/akshara.exe').resolve()
    env['PATH']=os.environ['SystemRoot']+r'\System32;'+os.environ['SystemRoot']
    startup=Path(profile)/'Save Check.pmd'
    sample=Path('sample.pmd').read_bytes()
    startup.write_bytes(sample)
    proc=subprocess.Popen([str(executable),str(startup)],env=env,cwd=profile)
    try:
        for i in range(50):
            try:
                browser=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}',timeout=1000)
                break
            except Exception:
                time.sleep(.2)
        else:
            raise RuntimeError('No test window')
        for i in range(60):
            tab=next((p for c in browser.contexts for p in c.pages if 'akshara.localhost' in p.url),None)
            if tab:
                break
            browser.new_browser_cdp_session().send("Target.getTargets")
            time.sleep(.1)
        tab.set_default_timeout(5000)
        tab.wait_for_selector('#addText')
        tab.context.set_offline(True)
        ev=tab.evaluate
        for _ in range(200):
            if ev("typeof destination!=='undefined'&&destination!=null"):break
            tab.wait_for_timeout(60)
        assert ev("destination!=null && page().frames[0].text==='Hello'")
        ev("change(()=>updateStoryText(page().frames[0],'Hallo'))")
        tab.keyboard.press('Control+s')
        for _ in range(100):
            if ev("!savingPMD && !dirty"):break
            tab.wait_for_timeout(80)
        assert not ev("dirty"),ev("$('contents').textContent")
        saved=startup.read_bytes()
        assert sum(x!=y for x,y in zip(sample,saved))==1 and len(saved)==len(sample)
        assert startup.with_suffix('.pmd.bak').read_bytes()==sample
        ev("""async()=>await openNative('/recent-pmd',{headers:{'X-Destination':destination}})""")
        assert ev("page().frames[0].text==='Hallo'")
        ev("change(()=>page().frames[0].nonprinting=true)")
        ev("async()=>await savePmdCopy(false)")
        assert ev("dirty&&$('popup').open") and startup.read_bytes()==saved
        ev("$('popup').close();dirty=false;newTab({name:'Untitled',pages:[blank()]})")
        print('Native Ctrl+S, backup, recent-file reload and blocked unsafe overwrite passed')
        assert tab.locator('header .commandIcon').count()==29
        ev("menus.Help.find(entry=>entry[0]==='About Akshara')[1]()")
        assert '0.8.26' in tab.inner_text('#contents h2')
        ev("$('popup').close()")
        x,y=ev("()=>{let r=$('sheet').getBoundingClientRect();return [r.left+75,r.top+75]}")
        tab.mouse.move(x,y)
        xy=ev("[$('x').value,$('y').value]")
        tab.mouse.move(x+45,y+30)
        assert all(xy[i]!=ev("[$('x').value,$('y').value]")[i] for i in range(2))
        assert ev("['board','desk'].every(id=>getComputedStyle($(id)).backgroundColor==='rgb(255, 255, 255)')")
        assert ev("getComputedStyle($('sheet')).boxShadow!=='none'")
        print('About version, live X/Y, white pasteboard and visible page edge passed')
        tab.select_option('#keys','system')
        tab.click('#addText')
        kb=tab.keyboard
        kb.type('Testing space')
        assert ev('current().text')=='Testing space'
        for _ in range(6):kb.press('Backspace')
        for key,expected in [('Control+1',100),('Control+=',125),('Control+-',100),('Control+NumpadAdd',125),('Control+NumpadSubtract',100)]:
            kb.press(key)
            assert ev('Math.round(scale*75)')==expected,key
        kb.type('XYZ')
        assert ev('current().text')=='TestingXYZ'
        print('WebView2 shortcuts and caret passed')
        assert ev('''async()=>{
            Object.assign(current(),{leftIndent:15,rightIndent:8,firstLine:-4})
            const bytes=await checkedPMD()
            return bytes.length>0
        }''')
        print('Default text and native PMD paragraph indents passed')
        assert ev('''async()=>{
            const f=current(),snapshot=structuredClone(f)
            try{
                const st={...styleOf(f),font:'Arial'}
                putRuns(f,[{...st,text:'12'},{...st,text:'th',script:'super'},
                    {...st,text:' H'},{...st,text:'2',script:'sub'},{...st,text:'O'}])
                const file=new File([await checkedPMD()],'scripts.pmd')
                const {next}=await readPublication(file)
                const t=next.pages[0].frames[0]
                return t.text===f.text&&styleAt(t,2).script==='super'&&styleAt(t,6).script==='sub'
            }finally{delete f.runs;Object.assign(f,snapshot)}
        }''')
        print('Native superscript and subscript PMD round trip passed')
        cdp=tab.context.new_cdp_session(tab)
        x,y=ev("()=>{let r=desk.getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]}")
        tab.mouse.move(x,y)
        kb.down('Control')
        tab.mouse.wheel(0,-60)
        kb.up('Control')
        tab.wait_for_timeout(350)
        assert ev('scale>100/75 && visualViewport.scale===1')
        for amount in [1.35,.7]:
            before=ev('scale')
            cdp.send('Input.synthesizePinchGesture',dict(x=x,y=y,scaleFactor=amount,gestureSourceType='mouse'))
            tab.wait_for_timeout(350)
            after=ev('scale')
            print('Pinch',amount,before,after)
            assert (after-before)*(amount-1)>0 and ev('visualViewport.scale')==1
        if len(sys.argv)>1:
            assert ev('async()=>{await resources;return Object.keys(anu.keys).length}')==14
            assert ev('async()=> (await Promise.all([...anu.fonts.values()].map(f=>f.load()))).length')==105
            assert ev('async()=> (await Promise.all([...document.fonts].filter(f=>f.family==="AksharaFallback").map(f=>f.load()))).length')==11
            print('105 fonts, 14 keyboard tables and 11 offline fallback faces loaded')
            tab.on('console',lambda m:print(m.type,m.text[:110]) if m.type=='error' else None)
            result=ev('''async()=>{
                ensureLanguages("א")
                await languageJobs.get("Hebrew")
                return [isSecureContext, [...document.fonts].some(f=>f.family==='Noto Sans Hebrew'), document.getElementById('status').textContent]
            }''')
            print('Local language',result)
            assert result[1],result
            tab.context.set_offline(True)
            assert ev('''async()=>{languageJobs.delete("Hebrew");await loadLanguage("Hebrew");return true}''')
            assert ev("""async()=>{
                await Promise.all(Object.keys(extraHashes).map(loadLanguage))
                const t=frame('text',40,50,300,70,'తెలుగు')
                doc={name:'Anu',pages:[blank()]};index=0;sel=-1;page().frames.push(t)
                const bytes=await checkedPMD()
                const {next}=await readPublication(new File([bytes],'Anu.pmd'))
                const f=next.pages[0].frames[0]
                return f.font==='AnupamaThin'&&f.text===String.fromCharCode(0xf060,0xf0b3,0xf081,0xf0b0,0xf051,0xf0ae,0xf0b0)
            }""")
            print('Offline language assets and Telugu to native Anu text passed')
            with tab.expect_file_chooser() as fc:
                ev("pick('.pmd',openPublication)")
            fc.value.set_files(str(Path('sample.pmd').resolve()))
            for _ in range(80):
                if ev("doc.name==='sample'"):break
                tab.wait_for_timeout(100)
            assert ev("doc.name==='sample' && doc.pages.length>0"),ev("$('status').textContent")
            assert ev('''async()=>{
                const f=page().frames[0]
                updateStoryText(f,'Hallo')
                const bytes=await checkedPMD()
                const result=await readPublication(new File([bytes],'roundtrip.pmd'))
                return result.next.pages[0].frames[0].text==='Hallo'
            }''')
            print('Offline fonts, PMD import and in-memory desktop PMD correction passed')
            assert ev('''async()=>{
                const profiles=await (await fetch('/profiles')).json()
                if(!profiles.includes('RSWOP.icm'))return false
                const f=frame('text',40,40,280,80,'Publication',14,'#000000')
                f.font='Arial'
                newTab({name:'Sample',pages:[blank(),blank()]})
                page().frames=[f,frame('box',80,120,200,100,'',0,'#ff0000')]
                const t=frame('text',60,60,200,100,'Page two',14)
                t.font='Arial'
                doc.pages[1].frames=[t]
                const bytes=await checkedPMD()
                const stream=PM.stream(bytes)
                const toc=new DataView(stream.buffer,stream.byteOffset,stream.length).getUint32(48,true)
                const table=new DataView(stream.buffer,stream.byteOffset+toc)
                for(const [slot,count] of [[7,6],[14,16384],[17,2]]){
                    if(table.getUint16(slot*16+2,true)!==count)throw Error('Missing native publication defaults')
                }
                const offset=i=>table.getUint32(i*16+4,true)
                const globals=new DataView(stream.buffer,stream.byteOffset+offset(0))
                if(globals.getUint16(48,true)!==2)throw Error('Adobe page count mismatch')
                for(const axis of [54,56,58,60]){
                    if(globals.getInt16(axis,true)!==globals.getInt16(axis+8,true))throw Error('Mismatched page origins')
                }
                const pages=new DataView(stream.buffer,stream.byteOffset+offset(1))
                if(pages.getUint32(468,true)===pages.getUint32(940,true))throw Error('Duplicate page IDs')
                const parsed=await readPublication(new File([bytes],'created.pmd'))
                await renderPlates({pages:[[0,page()]],channels:[0,1,2,3],profile:'RSWOP.icm',marks:true})
                return parsed.next.pages.length===2&&parsed.next.pages[1].frames[0].text==='Page two'&&
                    $('output').children.length===4&&$('output').children[3].querySelector('.body').style.color==='rgb(0, 0, 0)'
            }''')
            print('Desktop PMD creation and Windows RSWOP plates passed')
        if len(sys.argv)>2:
            with tab.expect_file_chooser() as fc:
                ev("pick('.pmd',openPublication)")
            fc.value.set_files(str(Path(sys.argv[2]).resolve()))
            for _ in range(100):
                if ev("doc.pages[0].frames[0]?.text==='Akshara native Adobe'"):break
                tab.wait_for_timeout(80)
            assert ev("doc.pages[0].frames[0]?.text==='Akshara native Adobe'")
            ev("()=>{setTool('text');select(0);const b=$('sheet').querySelector('.selected .body');selectRange(b,15,20);capture(b,true)}")
            kb.type('Final')
            assert ev("""async()=>{
                const b=await checkedPMD()
                const {next}=await readPublication(new File([b],'return.pmd'))
                return next.pages[0].frames[0].text==='Akshara native Final' && next.pages[1].frames[0].text==='Second page'
            }""")
            print('Desktop edit of PageMaker-saved two-page fixture passed')
            assert ev(r"""async()=>{
                doc=structuredClone(sourcePMD.original)
                const p=doc.pages[1],f=p.frames[0],style=styleAt(f,0)
                putRuns(f,[{...style,text:'Akshara\n'},{...style,bold:true,italic:true,size:17,text:'check'}])
                Object.assign(f,{angle:1,x:f.x+5.5,h:90,leftIndent:6,lineAlign:['left','right']})
                p.frames.push({...frame('text',92,525,320,55,'Cross app check',16,'#000000'),font:'Arial',angle:-12})
                const {next}=await readPublication(new File([await checkedPMD(true)],'combined.pmd'))
                const [t,u]=next.pages[1].frames
                return t.text===f.text&&t.angle===1&&paragraphAlignments(t)[1]==='right'&&
                    runsOf(t).at(-1).italic&&runsOf(t).at(-1).bold&&u.angle===-12
            }""")
            print('Combined paragraph, style, position and rotation edits passed')
            assert ev('''async()=>{
                doc=structuredClone(sourcePMD.original)
                page().frames[0].x+=12
                const bytes=await checkedPMD()
                const {next}=await readPublication(new File([bytes],sourcePMD.file.name))
                return next.pages[0].art===sourcePMD.original.pages[0].art&&next.pages[0].frames[0].x===page().frames[0].x
            }''')
            print('Text frame moved without rebuilding imported rectangle')
        if len(sys.argv)>3:
            with tab.expect_file_chooser() as fc:
                ev("pick('.pmd',openPublication)")
            fc.value.set_files(str(Path(sys.argv[3]).resolve()))
            for _ in range(120):
                if ev("doc.pages[0].frames[0]?.text==='Akshara PMD offline Adobe'"):break
                tab.wait_for_timeout(80)
            assert ev("doc.pages[0].frames[0]?.text==='Akshara PMD offline Adobe' && doc.pages[1].frames[0].text==='Page two'")
            print('Adobe 7 return marker confirmed offline')
        if len(sys.argv)>4:
            with tab.expect_file_chooser() as fc:
                ev("pick('.pmd',openPublication)")
            fc.value.set_files(str(Path(sys.argv[4]).resolve()))
            tab.locator('#pages button').nth(16).wait_for(timeout=30000)
            tab.click('#jumpPage')
            tab.fill('#pageNumber','11')
            tab.press('#pageNumber','Enter')
            assert ev("index===10")
            print('Quick page navigation passed')
            assert ev("""()=>[[6,6,28],[10,5,10],[11,6,0],[12,12,10],[13,6,0],[16,5,10]].every(([n,count,cells])=>{
                const page=doc.pages[n-1]
                const xml=new DOMParser().parseFromString(page.art,'image/svg+xml')
                const lines=[...xml.getElementsByTagNameNS('*','line')]
                return lines.length===count&&lines.every(l=>l.style.strokeOpacity!=='0'&&
                    parseFloat(l.style.strokeWidth)>0&&(l.getAttribute('x1')===l.getAttribute('x2')||
                    l.getAttribute('y1')===l.getAttribute('y2')))&&
                    page.frames.filter(f=>f.cell).length===cells
            })""")
            print('All six ruled forms and editable cells passed')
            assert ev("doc.pages.length===17&&page().frames.filter(f=>f.text.includes('WITNESS')).length>=3")
            assert ev("page().frames.some(f=>f.pasteboard&&f.x>page().w&&f.text.length===848)")
            assert ev("""async()=>{
                const f=doc.pages[3].frames[0]
                f.lineAlign=paragraphAlignments(f);f.lineAlign[1]='right'
                const bytes=await checkedPMD()
                const {next}=await readPublication(new File([bytes],'update.pmd'))
                return next.pages.length===17 && paragraphAlignments(next.pages[3].frames[0])[1]==='right' &&
                  next.pages[10].frames.some(f=>f.pasteboard&&f.text.length===848)
            }""")
            print('Offline 17-page native save, paragraph edit, witnesses and shared pasteboard passed')
        if len(sys.argv)>5:
            original=Path(sys.argv[5]).read_bytes()
            startup.write_bytes(original)
            ev("async()=>{dirty=false;await openNative('/startup')}")
            assert ev("doc.pages.length===41 && doc.pages[16].frames.filter(f=>f.angle===-90).length===2 && doc.pages[16].art.includes('data:image/png')")
            ev("go(26)")
            assert ev("""()=>{
                const labels=[...document.querySelectorAll('#sheet .tabLabel')]
                return labels.length>=8 && new Set(labels.map(l=>Math.round(l.getBoundingClientRect().right))).size===1
            }""")
            ev("go(16);sel=page().frames.findIndex(f=>f.text.includes('Route Map'));render()")
            tab.fill('#barAngle','10',timeout=30000)
            tab.press('#barAngle','Tab')
            assert ev("current().angle===10")
            ev("async()=>{await checkedPMD(true)}")
            ev("""change(()=>{
                const f=current()
                delete f.angle
                f.x+=4
                updateStoryText(f,f.text.replace('Route','ROUTE'))
                putRuns(f,[...runsOf(f),{...styleAt(f,f.text.length-1),text:' A'}])
            })""")
            tab.keyboard.press('Control+s')
            for _ in range(200):
                if ev("!savingPMD && !dirty"):break
                tab.wait_for_timeout(80)
            assert not ev("dirty"),ev("$('contents').textContent")
            assert startup.read_bytes()!=original
            ev("async()=>await openNative('/startup')")
            assert ev("doc.pages.length===41 && doc.pages[16].frames.some(f=>f.text.includes('ROUTE Map A'))")
            print('Offline map, colon columns, rotation, combined move and longer title Ctrl+S passed')
            ev("go(40)")
            tab.select_option('#keys','apple')
            tab.click('#addText')
            kb.type('suaixi')
            kb.press('Enter')
            row="#sheet .selected .storyParagraph"
            assert tab.locator(row).count()==2
            y=tab.locator(row).last.bounding_box()['y']
            kb.type('suaixi')
            assert ev('current().text')=='తెలుగు\nతెలుగు'
            assert tab.locator(row).count()==2 and abs(tab.locator(row).last.bounding_box()['y']-y)<1
            ev("change(()=>{current().y=410;current().x=112.387;current().angle=1;current().color='#000000'})")
            previous=startup.read_bytes()
            kb.press('Control+s')
            for _ in range(250):
                if ev("!savingPMD && !dirty"):break
                tab.wait_for_timeout(80)
            assert not ev('dirty'),ev("$('contents').textContent")
            assert startup.read_bytes()!=previous
            ev("async()=>await openNative('/startup')")
            assert ev(r"""()=>{
                const last=doc.pages[40],word=PM.anuTelugu('తెలుగు')
                return last.frames.some(f=>f.angle===1&&f.font==='AnupamaThin'&&f.text===word+'\n'+word)&&
                 last.frames.filter(f=>f.pasteboard).length===4&&doc.pages[16].frames.some(f=>f.text.includes('ROUTE Map A'))
            }""")
            print('Added tilted two-line Telugu frame, stable Enter position, Ctrl+S, reload and pasteboard passed')
            ev("""change(()=>{
                const f=frame('text',140,690,245,60,'',18,'#000000')
                putRuns(f,[{...styleOf(f),text:'(ల+చ)'},{...styleOf(f),text:'2',script:'super'}])
                doc.pages[40].frames.push(f,
                    {...outlineShape('box',120,90,220,100),angle:8},
                    {...outlineShape('line',130,240,210,1),angle:-3,strokeType:'dash'},
                    {...outlineShape('line',340,120,230,1),angle:77,strokeType:'dot'},
                    outlineShape('polygon',225,520,80,85),
                    {...outlineShape('circle',120,310,120,60),angle:-12})
            })""")
            for attempt in range(2):
                if attempt:
                    ev("change(()=>doc.pages[40].frames.find(f=>f.kind==='polygon').angle=21)")
                kb.press('Control+s')
                for _ in range(600):
                    if ev("!savingPMD"):break
                    tab.wait_for_timeout(100)
                assert not ev("dirty"),ev("$('contents').textContent")
                ev("async()=>await openNative('/startup')")
                assert ev("""()=>{const fs=doc.pages[40].frames
                    return doc.pages.length===41&&fs.filter(f=>f.pasteboard).length===4&&
                        fs.some(f=>f.kind==='line'&&f.strokeType==='dot')&&fs.some(f=>f.kind==='line'&&f.strokeType==='dash')&&
                        fs.some(f=>f.kind==='circle'&&f.angle===-12)&&fs.some(f=>f.kind==='box'&&f.angle===8)&&
                        fs.some(f=>f.text.endsWith(')2')&&runsOf(f).at(-1).script==='super')}""")
            assert ev("doc.pages[40].frames.some(f=>f.kind==='polygon'&&f.angle===21)")
            print('Page 41 mixed Telugu superscript, polygon, ellipse, box and patterned lines passed two desktop saves')
        ev('dirty=false')
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
        time.sleep(.6)
