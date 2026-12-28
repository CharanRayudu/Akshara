"""Round-trip native drawings and scripts, optionally on copies of real publications."""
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
    tab.route("https://**",lambda route:route.abort())
    import sys
    for path in [None,*sys.argv[1:]]:
        if path:
            with tab.expect_file_chooser() as fc: tab.click('#openFile')
            fc.value.set_files(path)
            tab.wait_for_function("name=>doc.name===name",arg=Path(path).stem,timeout=60000)
        else:
            ev("newTab({name:'Drawing',pages:[blank()]})")
        ev("""()=>{
 const p=doc.pages.at(-1)
 window.priorGraphics=p.frames.filter(f=>f.kind!=='text').length
 const f={...frame('text',70,95,460,60,'',22,'#000000'),font:'Arial',angle:2}
 putRuns(f,[['(A+B)'],['2','super'],['   H'],['2','sub'],['O   12'],['th','super'],['   5 '],['1','super'],['/'],['2','sub']].map(([text,script])=>({...styleOf(f),text,script})))
 p.frames.push(f)
 const te=frame('text',125,680,240,44,'',18,'#000000')
 putRuns(te,[{...styleOf(te),text:'(ల+చ)'},{...styleOf(te),script:'super',text:'2'}])
 p.frames.push(te)
 for(const [kind,x,y,w,h,angle,strokeType] of [
 ['line',70,190,400,1,0,'solid'],['line',70,225,400,1,0,'dash'],['line',70,260,400,1,0,'dot'],
 ['line',470,285,400,1,175,'dash'],['box',76,370,128,90,12,'dash'],['circle',250,370,100,100,0,'dot'],['polygon',390,370,105,100,0,'solid'],
 ['circle',80,540,170,80,-20,'solid'],['polygon',330,540,130,93,19,'dash']]){
  p.frames.push({...outlineShape(kind,x,y,w,h),angle,strokeWidth:2,strokeType})
 }
 for(const [i,shape] of ['box','circle','polygon'].entries()){
  p.frames.push({...outlineShape('image',65+i*125,45,95,32),shape,angle:i*3})
 }
}""")
        if not path:
            assert ev("""async()=>{
                const file=new File([await checkedPMD()],'Drawing.pmd')
                const {next}=await readPublication(file)
                const svg=new DOMParser().parseFromString(next.pages[0].art,'image/svg+xml')
                const lines=Array.from(svg.querySelectorAll('line'))
                if(lines.length!==4||!lines[1].style.strokeDasharray.includes('10')||
                   !lines[2].style.strokeDasharray.includes('4'))return false
                // PageMaker appends the next story after the graphics.
                const later={...frame('text',70,740,260,60,'After the drawings',14,'#000000'),font:'Arial'}
                const bytes=PM.appendFrames(new Uint8Array(await file.arrayBuffer()),next,[{i:0,frame:later}])
                await openPublication(new File([bytes],'returned.pmd'))
                if(!page().frames.some(f=>f.text===later.text))throw Error('Lost trailing story')
                return true
            }""")
        print('Pages',ev('doc.pages.length'))
        assert ev("""async()=>{
            const n=doc.pages.length
            for(let i=0;i<2;i++){
                const p=doc.pages.at(-1),items=p.frames.filter(f=>f.kind!=='text').slice(priorGraphics)
                if(items.length!==12)throw Error('Drawing count '+items.length)
                items[1].x+=4;items[4].angle+=3
                const b=await checkedPMD(true)
                await openPublication(new File([b],'repeat.pmd'))
                const last=doc.pages.at(-1),shapes=last.frames.filter(f=>f.kind!=='text').slice(priorGraphics)
                if(doc.pages.length!==n||shapes.length!==12||
                   shapes.slice(-3).some((f,i)=>f.kind!=='image'||f.shape!==['box','circle','polygon'][i]||(f.angle||0)!==i*3)||shapes[1].strokeType!=='dash'||shapes[2].strokeType!=='dot'||
                   Math.abs(shapes[1].x-items[1].x)>.1||shapes[4].angle!==items[4].angle||
                   !last.frames.some(f=>f.text.includes('(A+B)')&&styleAt(f,5).script==='super'&&styleAt(f,10).script==='sub'))throw Error('Reopen failed')
            }
            return true
        }""")
        print('Two native mixed text, lines, shapes, patterns and rotation saves passed')
    # Identical text, a rotated duplicate, and drawings must stay independent.
    ev("""()=>{newTab({name:'Deletion',pages:[blank()]})
      const p=page()
      for(const [i,font] of ['AnupamaThin','AnupamaBold','AnupamaThin'].entries()){
        p.frames.push({...frame('text',60,90+i*60,260,45,PM.anuTelugu('తెలుగు'),18,'#000000'),
         font,angle:i===2?13:0})
      }
      p.frames.push(outlineShape('circle',100,280,100,80),outlineShape('box',350,320,80,80))
    }""")
    assert ev("""async()=>{
      const reopen=async()=>openPublication(new File([await checkedPMD(true)],'Delete.pmd'))
      await reopen()
      setTool('pointer')
      for(const i of [3,2,0]){select(i);arrange('remove')}
      page().frames.push({...outlineShape('image',85,620,70,50),shape:'polygon',angle:15})
      await reopen()
      const fs=page().frames
      if(fs.length!==3||fs[0].font!=='AnupamaBold'||fs[0].text!==PM.anuTelugu('తెలుగు')||
         fs[1].kind!=='box'||fs[2].shape!=='polygon'||fs[2].angle!==15)return false
      select(0);arrange('remove')
      await reopen()
      return page().frames.length===2&&page().frames.every(f=>!f.font&&f.kind!=='text')
    }""")
    print('Deleted duplicate stories, rotated text, a drawing and the final text without changing surviving fonts')
    assert not errors,errors
    browser.close()
http.shutdown()
