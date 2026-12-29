"""Usage: test_archive.py executable sample.pmd [archive folders or files...]"""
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
    sample=Path(sys.argv[2]).read_bytes()
    startup.write_bytes(sample)
    import base64
    proc=subprocess.Popen([str(executable),str(startup)],env=env,cwd=profile)
    try:
        for i in range(150):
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
        tab.set_default_timeout(120000)
        tab.wait_for_selector('#addText')
        tab.context.set_offline(True)
        ev=tab.evaluate
        for _ in range(200):
            if ev("typeof destination!=='undefined'&&destination!=null"):break
            tab.wait_for_timeout(60)
        for _ in range(1200):
            if ev("doc.name==='Save Check'"):break
            tab.wait_for_timeout(100)
        assert ev("doc.name==='Save Check'")
        folder=Path(profile)/'Library'
        folder.mkdir()
        (folder/'Template.pmd').write_bytes(sample)
        (folder/'Invalid.pmd').write_bytes(b'not a publication')
        ev("menus.Utilities.find(item=>item[0]==='Check PMD Folder…')[1]()")
        tab.locator('#contents input[type=file]').set_input_files(folder)
        for _ in range(200):
            if ev("$('contents').textContent.includes('2 of 2 checked')"):break
            tab.wait_for_timeout(100)
        report=tab.locator('#contents textarea').input_value()
        assert 'Reopened' in report and 'Check open' in report,report
        assert ev("doc.name==='Save Check'&&!dirty&&destination!=null")
        ev("$('popup').close()")
        print('Offline folder scan, invalid file handling and live document isolation passed')


        assert ev("""async()=>{
            const original=doc,bytes=await checkedPMD(true)
            menus.File.find(item=>item[0]==='New from Current PMD…')[1]()
            if(!dirty||!sourcePMD.newCopy||destination!=null||doc===original)return false
            const copy=await checkedPMD(true)
            if(copy.length!==bytes.length||!bytes.every((v,i)=>copy[i]===v))return false
            const f=page().frames[0]
            putRuns(f,[{...styleOf(f),font:'AnupamaThin',text:legacySearchText('తెలుగు 247/3'),color:'#cc2244'}])
            const ask=window.prompt
            try{
              for(const pair of [['తెలుగు','రాము'],['247/3','103/2']]){
                window.prompt=()=>pair.shift()
                replaceAll()
              }
            }finally{window.prompt=ask}
            if(f.text!==legacySearchText('రాము 103/2'))throw Error('Find/replace')
            const file=new File([await checkedPMD(true)],'Modified.pmd')
            const {next}=await decodePublication(file)
            const t=next.pages[0].frames[0]
            return original.pages[0].frames[0].text==='Hello'&&t.text===f.text&&t.color===f.color&&t.font===f.font
        }""")
        assert startup.read_bytes()==sample
        print('Template isolation, Telugu replacement, survey number, custom ink and new typeface passed')
        assert ev("""async()=>{
          const p=blank()
          for(let i=0;i<30;i++)p.frames.push({...frame('text',52,25+i*24,210,22,'Plot '+i,12,'#000000'),font:'Arial'})
          newTab({name:'Batch',pages:[p]})
          const reopen=async()=>openPublication(new File([await checkedPMD(true)],'Batch.pmd'))
          await reopen()
          for(const label of ['Land','Road']){
            for(const [i,f] of page().frames.entries())updateStoryText(f,label+' '+i)
            await reopen()
            if(page().frames.length!==30||!page().frames.every((f,i)=>f.text===label+' '+i))return false
          }
          return true
        }""")
        print('Two 30-frame edit cycles passed')
        # Test real desktop saves, backups and reloads on isolated copies.
        for arg in sys.argv[3:]:
            folder=Path(arg)
            if not folder.is_dir():continue
            for file in sorted(folder.glob('sale*.pmd')):
                original=file.read_bytes()
                startup.write_bytes(original)
                ev("async()=>await openNative('/startup')")
                pages=ev('doc.pages.length')
                ev("""async()=>{
                  const draft=structuredClone(doc),first=draft.pages[0]
                  const inserted=blank(first.w,first.h,first.margins)
                  inserted.frames.push({...frame('text',56,72,210,40,'Survey 103/2',15,'#000000'),font:'Arial'},
                    {...outlineShape('box',80,145,105,61),angle:17,stroke:'#228855'})
                  draft.pages.splice(1,0,inserted)
                  draft.pages.push(blank(first.w,first.h,first.margins))
                  const reopen=async (d,o)=>decodePublication(new File([await encodePublication(d,o,true)],'Insert.pmd'))
                  const verify=({next},text)=>{
                    if(next.pages.length!==draft.pages.length||!next.pages[1].frames.some(f=>f.text===text)||
                       !next.pages[1].frames.some(f=>f.kind==='box'&&f.angle===17)||
                       next.pages.at(-1).frames.some(f=>!f.pasteboard))throw Error('Inserted page mismatch')
                  }
                  const a=await reopen(draft,sourcePMD)
                  verify(a,'Survey 103/2')
                  updateStoryText(a.next.pages[1].frames.find(f=>f.text==='Survey 103/2'),'Survey 485/12')
                  const b=await reopen(a.next,a.origin)
                  verify(b,'Survey 485/12')
                  b.next.pages.pop()
                  const c=await reopen(b.next,b.origin)
                  if(c.next.pages.length!==doc.pages.length+1||!c.next.pages[1].frames.some(f=>f.text==='Survey 485/12'))
                    throw Error('Blank page removal changed the inserted story')
                  c.next.pages.splice(1,1)
                  const d=await reopen(c.next,c.origin)
                  if(d.next.pages.length!==doc.pages.length||d.next.pages.some(p=>p.frames.some(f=>f.text==='Survey 485/12')))
                    throw Error('Populated page removal did not persist')
                  // PageMaker regenerates identifiers. Compare membership
                  // and nesting across all frames using first-occurrence IDs.
                  function canonical(pub){
                    const copy=structuredClone(pub),groups=new Map(),stories=new Map()
                    const id=(map,v)=>{if(!map.has(v))map.set(v,map.size+1);return map.get(v)}
                    for(const f of new Set(copy.pages.flatMap(p=>p.frames))){
                     if(f.group)f.group=id(groups,f.group)
                     if(f.innerGroups)f.innerGroups=f.innerGroups.map(g=>id(groups,g))
                     if(f.chain)f.chain=id(stories,f.chain)
                    }
                    return comparable(copy,true)
                  }
                  if(canonical(d.next)!==canonical(doc))throw Error('Retained pages changed')
                }""")
                print(pages,'pages: middle and trailing insertions, rotated drawing and second text edit passed')
                for step in [1,2]:
                    previous=startup.read_bytes()
                    expected=ev("""step=>{
                      const frames=doc.pages.flatMap(p=>p.frames)
                      const story=frames.find(f=>f.kind==='text'&&!f.pasteboard&&!f.chain&&!f.cell&&f.text.length>5)
                      const runs=structuredClone(runsOf(story)),r=runs[0]
                      r.text+=anu.fonts.has(r.font)?legacySearchText(' '+step):' '+step
                      r.color=step===1?'#cc2244':'#2244cc'
                      change(()=>{
                       putRuns(story,runs)
                       if(step===1)doc.pages.at(-1).frames.push({...outlineShape('box',86,223,47,41),angle:13,stroke:'#228855'})
                       else {
                        const box=doc.pages.at(-1).frames.find(f=>f.kind==='box'&&f.angle===13&&f.stroke==='#228855')
                        box.angle=-14;box.x+=10
                       }
                      })
                      return [story.text,r.color]
                    }""",step)
                    tab.keyboard.press('Control+s')
                    for _ in range(1200):
                        if ev('!savingPMD&&!dirty||$("popup").open'):break
                        tab.wait_for_timeout(100)
                    assert ev('!dirty'),ev("$('contents').textContent")
                    assert startup.with_suffix('.pmd.bak').read_bytes()==previous
                    ev("async()=>await openNative('/startup')")
                    assert ev('doc.pages.length')==pages
                    assert ev("""([text,color])=>doc.pages.flatMap(p=>p.frames).some(f=>f.text===text&&runsOf(f)[0].color===color)""",expected)
                    assert ev("a=>doc.pages.at(-1).frames.some(f=>f.kind==='box'&&f.angle===a&&f.stroke==='#228855')",13 if step==1 else -14)
                assert file.read_bytes()==original
                print(pages,'pages: two desktop saves, text, ink, drawing, rotation, backup and reload passed')
        failures=0
        for arg in sys.argv[3:]:
            path=Path(arg)
            files=sorted(path.rglob('*.pmd')) if path.is_dir() else [path]
            for i,file in enumerate(files):
                try:
                    result=ev("""async b=>{
                     const b64=Uint8Array.from(atob(b),c=>c.charCodeAt(0)),f=new File([b64],'Anonymous.pmd')
                     const {next,origin}=await decodePublication(f)
                     const bytes=await encodePublication(next,origin,true)
                     if(bytes.length!==f.size||!bytes.every((v,i)=>v===b64[i]))throw Error('Unedited copy mismatch')
                     return checkArchiveFile(f)
                    }""",base64.b64encode(file.read_bytes()).decode())
                    print(i+1,result)
                    if result['result'].startswith('Check save'):failures+=1
                except Exception as e:
                    failures+=1
                    print(i+1,'FAILED',str(e)[:190])
        assert failures==0,f'{failures} files failed the archive check'
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
