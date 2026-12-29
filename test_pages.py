import base64, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from studio import Handler,server
Handler.log_message=lambda *a: None
http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    tab=browser.new_page()
    tab.goto(http.origin)
    ev=tab.evaluate
    ev("async()=>await resources")
    result=ev("""async()=>{
      const pages=[blank(),blank(),blank(),blank()]
      for(const [i,p] of pages.entries()){
       p.frames.push({...frame('text',76,102,290,48,['First ','second ','third ','last.'][i],18,'#000000'),font:'Arial',chain:'linked',order:i})
       p.frames.push({...outlineShape('box',135,200,110,68),angle:17,stroke:'#228855',
         wrap:{mode:i?'skip':'box',side:'auto',gap:i?9:12}})
      }
      newTab({name:'Mixed',pages})
      const reopen=async()=>{window.out=await checkedPMD(true);await openPublication(new File([out],'Test.pmd'))}
      await reopen()
      go(1)
      $('removePage').click()
      await reopen()
      if(doc.pages.length!==3||chainOf(doc.pages[0].frames[0]).map(t=>t.frame.text).join('')!=='First second third last.')throw Error('story loss')
      const end=doc.pages[2].frames.find(f=>f.chain)
      updateStoryText(end,'last 123.')
      doc.pages[1].frames.find(f=>f.kind==='box').x+=13
      await reopen()
      return doc.pages.map(p=>p.frames.map(f=>[f.kind,f.text,f.x,f.chain,f.wrap]))
    }""")
    assert [p[0][1] for p in result]==['First ','second third ','last 123.']
    assert result[1][1][2]==148 and all(p[0][3]==result[0][0][3] for p in result)
    assert [p[1][4]['mode'] for p in result]==['box','skip','skip']
    assert [p[1][4]['gap'] for p in result]==[12,9,9]
    print('Populated page deletion, linked story and second save passed')
    assert ev("""async()=>{
      // Convert a synthetic, contiguous three-page blank to a recto
      // followed by one facing pair. No private publication is needed.
      newTab({name:'Facing',pages:[blank(),blank(),blank()]})
      const data=await checkedPMD(true),view=new DataView(data.buffer,data.byteOffset+1024)
      const global=view.getUint32(view.getUint32(48,true)+4,true)
      view.setUint8(global,view.getUint8(global)|3)
      view.setUint16(global+48,3,true)
      const load=bytes=>openPublication(new File([bytes],'Facing.pmd'))
      await load(data)
      if(doc.pages.length!==3)throw Error('Facing fixture did not open')
      for(const [i,p] of doc.pages.entries()){
       const group='side'+i
       p.frames.push({...frame('text',73,100,120,32,'Survey',14,'#000000'),font:'Arial',group})
       p.frames.push({...outlineShape('box',86,210,60,40),angle:12,group,innerGroups:['pair']})
       p.frames.push({...outlineShape('circle',170,210,60,40),group,innerGroups:['pair']})
      }
      doc.pages[1].frames.push({...outlineShape('polygon',doc.pages[1].w-42,360,95,60),
       wrap:{mode:'contour',side:'auto',gap:0,points:[[-2,0],[50,-10],[104,35],[92,61],[0,70]]}})
      for(let step=0;step<3;step++){
       await load(await checkedPMD(true))
       const cross=doc.pages.flatMap(p=>p.frames).filter(f=>f.kind==='polygon')
       if(cross.length!==1||cross[0].wrap?.points?.[2][0]!==104||
          !draw(doc.pages[2]).querySelector('.spreadContinuation')||
          Math.abs(cross[0].x-doc.pages[1].w+42-step*3)>.1)throw Error('Spine or contour mismatch '+step)
       cross[0].x+=3
       for(const [i,p] of doc.pages.entries()){
        const t=p.frames.find(f=>f.kind==='text'),b=p.frames.find(f=>f.kind==='box')
        if(!t||!b||t.x!==73+step*(i+1)||b.x!==86+step*(i+2)||b.angle!==12)
          throw Error('Facing frame mismatch '+i+' at '+step)
        const c=p.frames.find(f=>f.kind==='circle')
        if(!t.group||t.group!==b.group||b.group!==c.group||!b.innerGroups?.length||
           b.innerGroups[0]!==c.innerGroups?.[0]||t.innerGroups)throw Error('Facing nesting mismatch '+i)
        t.x+=i+1;b.x+=i+2
       }
      }
      return true
    }""")
    print('Nested groups on facing first, left and right pages survived three saves')
    assert ev("""async()=>{
      newTab({name:'Borders',pages:[blank()]})
      page().frames=[
       {...outlineShape('box',80,100,250,190),strokeType:'double',strokeWidth:4},
       {...outlineShape('polygon',100,350,180,90),openPath:true,vertices:[[0,40],[40,40],[50,0],[50,100],[65,40],[100,40]]}
      ]
      render();pickFrame(0,false);wrapDialog()
      const form=document.querySelector('.publicationSettings'),controls=form.elements
      controls.uniform.click()
      const gaps=[9,18,27,36]
      gaps.forEach((n,i)=>controls['gap'+i].value=n)
      form.requestSubmit()
      for(let step=0;step<2;step++){
       await openPublication(new File([await checkedPMD(true)],'Borders.pmd'))
       const b=page().frames.find(f=>f.strokeType==='double'),p=page().frames.find(f=>f.openPath)
       if(!p||p.x!==100+step||p.vertices.length!==6||!b||b.x!==80+step||
          JSON.stringify(b.wrap?.gaps)!==JSON.stringify(gaps))throw Error('Border or path mismatch')
       b.x++;p.x++
      }
      return true
    }""")
    print('Four wrap clearances, open map path and double border passed')
    assert ev("""()=>{
      const f=frame('text',0,0,400,440,'ABC'),body=document.createElement('div')
      const g={...outlineShape('polygon',85,160,130,65),angle:31,wrap:{mode:'contour',side:'right',gap:3}}
      function edge(){body.replaceChildren();wrapStory(body,f,{frames:[g]});return body.firstChild.style.shapeOutside}
      const hex=edge()
      g.vertices=[[0,0],[100,0],[50,100]]
      const triangle=edge()
      g.kind='circle'
      const oval=edge()
      g.angle=-31
      return new Set([hex,triangle,oval,edge()]).size===4&&hex.startsWith('polygon')
    }""")
    print('Different polygon outlines and opposite ellipse rotations passed')
    # Optional local table fixtures are read into memory and never overwritten.
    for fixture in sys.argv[1:]:
        count=ev("""async b=>{
          const load=data=>openPublication(new File([data],'Tables.pmd'))
          await load(Uint8Array.from(atob(b),c=>c.charCodeAt(0)))
          const tables=()=>doc.pages.filter(p=>p.tableBounds)
          const cells=()=>JSON.stringify(tables().map(p=>p.frames.filter(f=>f.cell).map(f=>f.text)))
          const before=cells(),ctx=document.createElement('canvas').getContext('2d')
          for(const ink of ['#eeddaa','#ddeeff','none']){
            for(const p of tables())p.tablePaint=ink
            await load(await checkedPMD(true))
            if(cells()!==before)throw Error('Table contents changed')
            for(const p of tables()){
              const rect=new DOMParser().parseFromString(p.art,'image/svg+xml').querySelector('[data-table-border]')
              const clear=rect.style.fill==='none'||rect.style.fillOpacity==='0'
              ctx.fillStyle='#000000'
              ctx.fillStyle=rect.style.fill
              if(ink==='none'?!clear:clear||ctx.fillStyle!==ink)throw Error('Table fill mismatch '+rect.style.cssText)
            }
          }
          return tables().length
        }""",base64.b64encode(Path(fixture).read_bytes()).decode())
        assert count>0
        print(count,'table backgrounds and cell contents survived three saves')
    browser.close()
http.shutdown()
