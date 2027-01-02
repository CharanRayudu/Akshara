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
    assert ev("""async()=>{
      for(const [s,n] of [['Rs. 1,23,45,678.90/-',1234567890n],['1,000.01',100001n],['0.05',5n],['12.5',1250n]]){
        const anu=s.replace(/[!-~]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xf000))
        if(tableAmount(s).paise!==n||tableAmount(anu).paise!==n)throw Error('Incorrect amount')
      }
      for(const s of ['-70','25%','1/2','100 300','12,00','1.222','(100)'])
        if(tableAmount(s))throw Error('Ambiguous amount accepted')
      newTab({name:'Merged rows',pages:[blank()]})
      const text=(x,y,w,s)=>({...frame('text',x,y,w,20,s,11,'#000000'),font:'Arial'})
      const vertical=(x,y,h)=>({...outlineShape('line',x,y,h,1),angle:90})
      const cells=y=>[text(64,y,92,'Left'),text(164,y,92,'Centre'),text(264,y,92,'12.50')]
      page().frames=[outlineShape('box',60,80,300,160),vertical(260,80,160),
        vertical(160,80,62),vertical(160,172,68),...cells(90),...cells(120),
        text(64,150,192,'Merged'),text(264,150,92,'10.25'),...cells(180),...cells(210)]
      const reload=async()=>openPublication(new File([await checkedPMD(true)],'Merged.pmd'))
      await reload()
      for(const duplicate of [true,false,true]){
        setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Merged'),false)
        if(reflowTableRow(duplicate)!==true)throw Error('Merged row reflow refused')
        await reload()
        if(page().frames.filter(f=>f.text==='Merged').length!==(duplicate?2:1)||
           Math.abs(page().frames.find(f=>f.kind==='box').h-(duplicate?190:160))>.1)
          throw Error('Merged cells changed after saving')
      }
      newTab({name:'Split rules',pages:[blank()]})
      const pair=y=>[outlineShape('line',60,y,98,1),outlineShape('line',162,y,198,1)]
      page().frames=[outlineShape('box',60,80,300,160),vertical(260,80,160),
        ...cells(90),...cells(120),...cells(150),...cells(180),...cells(210),
        outlineShape('line',60,145,300,1),...pair(175)]
      for(const duplicate of [true,false]){
        setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Centre'&&Math.abs(f.y-150)<.1),false)
        if(!reflowTableRow(duplicate))throw Error('Split rules refused')
        await reload()
        const rules=page().frames.filter(f=>f.kind==='line'&&!f.angle)
        if(rules.length!==(duplicate?5:3))throw Error('Lost split rules '+rules.length)
      }
      newTab({name:'Ending merge',pages:[blank()]})
      page().frames=[outlineShape('box',60,80,300,160),vertical(160,80,160),vertical(260,145,30),
        ...cells(90),{...text(64,120,92,'Span'),h:50},text(164,120,192,'Top'),
        ...cells(150).slice(1),text(64,180,92,'After'),text(164,180,192,'Bottom'),...cells(210),
        outlineShape('line',160,145,200,1),outlineShape('line',60,175,300,1)]
      for(const duplicate of [true,false,false]){
        setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Centre'&&Math.abs(f.y-150)<.1),false)
        if(!reflowTableRow(duplicate))throw Error('Ending merge refused')
        await reload()
        const span=page().frames.find(f=>f.text==='Span')
        const edges=page().frames.filter(f=>f.kind==='line'&&!f.angle&&f.x<100)
        if(edges.length!==1||Math.abs(edges[0].y-span.y-span.h-5)>.1)throw Error('Cut through merge')
      }
      if(page().frames.some(f=>f.kind==='line'&&Math.abs(f.x-260)<.1))throw Error('Collapsed divider survived')
      newTab({name:'Different cell insets',pages:[blank()]})
      page().frames=[outlineShape('box',60,80,300,160),vertical(260,80,160),
        ...cells(90),...cells(120),text(64,148,192,'Wide'),text(264,154,92,'Inset'),
        ...cells(180),...cells(210),outlineShape('line',60,145,100,1),outlineShape('line',160,145,200,1),outlineShape('line',60,175,300,1)]
      await reload()
      for(const duplicate of [true,false]){
        setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Inset'&&Math.abs(f.y-154)<.1),false)
        if(!reflowTableRow(duplicate))throw Error('Inset row refused')
        await reload()
        for(const [name,y] of [['Wide',148],['Inset',154]]){
          const cells=page().frames.filter(f=>f.text===name).sort((a,b)=>a.y-b.y)
          if(cells.length!==(duplicate?2:1)||cells.some((f,i)=>Math.abs(f.y-y-30*i)>.1))throw Error('Lost inset '+name)
        }
      }
      newTab({name:'Staggered merges',pages:[blank()]})
      page().frames=[outlineShape('box',60,80,300,160),vertical(160,80,160),vertical(260,80,160),
        ...cells(90),{...text(64,120,92,'End'),h:50},...cells(120).slice(1),
        text(164,150,92,'Remove'),{...text(264,150,92,'Start'),h:50},...cells(180).slice(0,2),...cells(210),
        outlineShape('line',160,145,200,1),outlineShape('line',60,175,200,1)]
      await reload()
      setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Remove'),false)
      if(!reflowTableRow(false))throw Error('Staggered merges refused')
      await reload()
      const seam=page().frames.filter(f=>f.kind==='line'&&!f.angle).sort((a,b)=>a.x-b.x)
      if(seam.length!==2||seam.some(f=>Math.abs(f.y-145)>.1)||Math.abs(seam[0].w-200)>.1||
         Math.abs(seam[1].x-260)>.1||Math.abs(seam[1].w-100)>.1)throw Error('Overlapping merged borders')
      newTab({name:'Vertical span',pages:[blank()]})
      page().frames=[outlineShape('box',60,80,300,160),vertical(260,80,160),vertical(160,80,160),
        ...cells(90),{...text(64,120,92,'Span'),h:80},...cells(120).slice(1),
        ...cells(150).slice(1),...cells(180).slice(1),...cells(210)]
      for(const duplicate of [true,false]){
        setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Centre'&&Math.abs(f.y-150)<.1),false)
        if(!reflowTableRow(duplicate))throw Error('Vertical span refused')
        await reload()
        const spans=page().frames.filter(f=>f.text==='Span')
        if(spans.length!==1||Math.abs(spans[0].h-(duplicate?110:80))>.1)throw Error('Vertical span lost')
      }
      for(const duplicate of [true,false]){
        setTool('pointer');pickFrame(page().frames.findIndex(f=>f.text==='Centre'&&Math.abs(f.y-120)<.1),false)
        if(!reflowTableRow(duplicate))throw Error('First spanning band refused')
        await reload()
        const spans=page().frames.filter(f=>f.text==='Span')
        if(spans.length!==1||Math.abs(spans[0].h-(duplicate?110:80))>.1)throw Error('First vertical span lost')
      }
      return true
    }""")
    print('Exact amounts and mixed-width merged rows passed')
    assert ev("""async()=>{
      const t=(x,y,text)=>({...frame('text',x,y,90,24,text,11,'#000000'),font:'Arial'})
      const pages=Array.from({length:12},(_,i)=>{
        const p=blank()
        p.frames=[outlineShape('box',60,60,220,130),t(70,70,'Item'),t(170,70,'Amount'),
          t(70,105,'Entry'),t(170,105,'100.00')]
        if(i===11)p.frames.push(t(70,145,'Total'),t(170,145,'0.00'))
        return p
      })
      newTab({name:'Long total',pages});go(11);setTool('pointer');pickFrame(6,false)
      const confirmBefore=window.confirm
      try{
        window.confirm=()=>true
        if(!calculateTableTotal())throw Error('Could not link pages')
        page().frames.push(t(60,270,''))
        Object.assign(page().frames.at(-1),{w:455,h:100})
        render();pickFrame(7,false);linkAmountWords()
        if(!current().wordsFor||current().text!==moneyGlyphs(120000n))throw Error('Could not link wording')
        if(teluguMoney(496400001n)!=='అక్షరాలా నలభై తొమ్మిది లక్షల అరవై నాలుగు వేల రూపాయలు ఒక పైసా మాత్రమే')
          throw Error('Incorrect Telugu money')
        const bytes=await checkedPMD(true),key=crypto.randomUUID()
        if(await saveTableLinks(doc,key,bytes))throw Error('Storage failed')
        localStorage.removeItem('akshara.totals.1.'+key)
        const meta={},native=PM.stream(bytes,meta)
        if(!meta.bytes||meta.bytes.length<4096)throw Error('No portable link stream')
        const old=PM.compound(native)
        const clone=()=>JSON.parse(JSON.stringify(doc,(k,v)=>['sumTable','sumStart','sumColumn','wordsFor','wordsId'].includes(k)?undefined:v))
        const unlinked=clone()
        await restoreTableLinks(unlinked,null,new File([old],'Plain.pmd'))
        if(unlinked.pages[11].frames.some(f=>f.wordsFor||f.sumColumn))throw Error('Guessed a formula without metadata')
        const changed=clone()
        changed.pages[11].frames[7].text='Different wording'
        await restoreTableLinks(changed,null,new File([bytes],'Modified.pmd'))
        if(changed.pages[11].frames.some(f=>f.wordsFor||f.sumColumn))throw Error('Rebound changed wording')
        await openPublication(new File([bytes],'Renamed.pmd'))
        if(!doc.pages[11].frames.some(f=>f.wordsFor))throw Error('Wording link missing '+$('status').textContent)
      }finally{window.confirm=confirmBefore}
      const sum=()=>tableAmount(doc.pages[11].frames.find(f=>f.sumColumn).text).paise
      if(sum()!==120000n)throw Error('Initial total')
      go(4);setTool('text');select(page().frames.findIndex(f=>f.text==='100.00'))
      for(const value of ['183.75','12.345','90.01']){
        const body=$('sheet').querySelector('.selected .body')
        selectRange(body,0,current().text.length)
        insert(capture(body),value)
        if(value==='12.345'?!refreshTotals(null,true):refreshTotals(null,true))throw Error('Invalid amount warning')
        if(sum()!==(value==='90.01'?119001n:128375n))throw Error('Typing recalculation '+sum())
        if(doc.pages[11].frames.find(f=>f.wordsFor).text!==moneyGlyphs(sum()))throw Error('Stale words')
      }
      return true
    }""")
    print('Live exact totals over twelve pages and invalid input warning passed')
    assert ev("""async()=>{
      newTab({name:'Foreign vectors',pages:[blank()]})
      page().frames=[{...outlineShape('box',55,420,88,60),strokeType:'double'},
        {...outlineShape('box',190,420,88,60),fill:'#112233',diagonalHatch:true},
        ...['box','circle','polygon'].map((shape,i)=>({...outlineShape(shape,50+i*130,530,90,70),kind:'image',shape})),
        outlineShape('box',54,70,80,55),outlineShape('circle',150,100,75,70),outlineShape('line',120,225,100,1),
        outlineShape('polygon',50,300,100,80),{...outlineShape('polygon',200,300,100,80),openPath:true,vertices:[[0,0],[50,100],[100,30]]}]
      const bytes=PM.appendFrames(await checkedPMD(true),doc,[],({rows,lists,pages,colors,put})=>{
        const sid=new DataView(pages[0].buffer).getUint16(2,true),objects=rows(sid,25,258)
        const swatch=colors[objects[1][4]]
        swatch.fill(0,0,32);swatch.set(new TextEncoder().encode('Office ink'))
        put(8,21,colors.length,Uint8Array.from(colors.flatMap(c=>Array.from(c))))
        // Some writers omit the redundant closing vertex.
        for(const s of objects.filter(s=>s[0]===12&&s[218]!==9)){
          const v=new DataView(s.buffer,s.byteOffset),id=v.getUint16(46,true),count=v.getUint16(64,true)
          const points=rows(id,17,4).slice(0,count)
          put(id,17,count,Uint8Array.from(points.flatMap(p=>Array.from(p))))
        }
        // Sentinel in reserved padding forces the conservative native-record path.
        for(const s of objects)s[200]=77
        lists.set(sid,objects)
      })
      const load=b=>openPublication(new File([b],'Artwork.pmd'))
      const mixed=PM.appendFrames(bytes.slice(),doc,[],({rows,lists,pages})=>{
        const sid=new DataView(pages[0].buffer,pages[0].byteOffset).getUint16(2,true),objects=rows(sid,25,258)
        objects[1][38]=1
        lists.set(sid,objects)
      })
      await load(mixed)
      const probe=structuredClone(doc),sample=probe.pages[0]
      sample.frames=[]
      sample.art=sample.art.replace('</svg>','<defs><clipPath id="sample"><polygon points="0 0,1 1,1 0"/></clipPath></defs></svg>')
      PM.backgroundFrames(mixed,probe)
      if(!sample.frames.some(f=>f.kind==='line')||!sample.remainingArt.includes('clipPath'))throw Error('Lost clipped sibling')
      for(let j=0;j<2;j++){
        const line=page().frames.find(f=>f.backgroundId!=null&&f.kind==='line')
        for(const kind of ['box','circle','polygon']){
          const t=page().frames.find(f=>f.kind===kind&&f.backgroundId!=null)
          if(!t||Math.abs(t.x-({box:54,circle:150,polygon:50}[kind]+j*2))>.1)throw Error('Missing mixed '+kind+' '+j+' '+t?.x)
          if(Math.abs((t.angle||0)-j*17)>.01)throw Error('Lost rotation '+kind)
          t.x+=2;t.angle=17
        }
        const open=page().frames.find(f=>f.openPath&&f.backgroundId!=null)
        if(!open||Math.abs((open.angle||0)+j*17)>.01)throw Error('Missing rotated open path')
        open.angle=-17
        if(!line||!page().remainingArt?.includes('polygon')||page().remainingArt.includes('<line ')||
           Math.abs(line.x-120-j*2)>.1)throw Error('Mixed rule recovery '+j+' '+page().frames.length)
        line.x+=2
        await load(await checkedPMD(true))
      }
      await load(bytes)
      for(let i=0;i<2;i++){
        if(page().frames.filter(f=>f.backgroundId!=null).length!==10)throw Error('Artwork count '+page().frames.length+' '+page().art?.slice(0,300))
        for(const f of page().frames){f.x+=2;if(f.kind==="polygon"||f.kind==="image")f.angle=(f.angle||0)+7}
        await load(await checkedPMD(true))
      }
      page().frames=page().frames.filter(f=>f.kind!=='circle')
      const last=await checkedPMD(true)
      await load(last)
      PM.appendFrames(last,doc,[],({rows,pages,colors})=>{
        const sid=new DataView(pages[0].buffer).getUint16(2,true)
        const color=colors[rows(sid,25,258)[1][4]]
        if(new TextDecoder().decode(color.slice(0,10))!=='Office ink')throw Error('Swatch renamed')
        if(rows(sid,25,258).some(s=>s[200]!==77))throw Error('Lost native padding')
      })
      const frames=page().frames.filter(f=>f.kind==='image')
      if(frames.length!==3||frames.some(f=>f.angle!==14)||!page().frames.some(f=>f.diagonalHatch)||
         !page().frames.some(f=>f.strokeType==='double'))throw Error('Frame or fill lost')
      const paths=page().frames.filter(f=>f.kind==='polygon')
      if(paths.length!==2||paths.some(f=>f.angle!==14)||paths.find(f=>f.openPath)?.vertices.length!==3)throw Error('Path mismatch')
      return page().frames.length===9&&page().frames.some(f=>f.kind==='box'&&Math.abs(f.x-58)<.1)
    }""")
    print('Foreign vector edits, deletion and preserved native padding passed')
    assert ev("""async()=>{
      newTab({name:'Split directory',pages:[blank()]})
      page().frames=['one','two','three'].map((text,i)=>({
        ...frame('text',76,100+i*60,290,48,text,18,'#000000'),font:'Arial'
      }))
      const bytes=PM.appendFrames(await checkedPMD(true),doc,[],({pages,rows,table,store})=>{
        const id=new DataView(pages[0].buffer).getUint16(2,true)
        const list=rows(id,25,258),leaves=new Uint8Array(10*list.length)
        const v=new DataView(leaves.buffer)
        list.forEach((rec,i)=>{
          leaves[i*10+1]=25
          v.setUint16(i*10+2,1,true)
          v.setUint32(i*10+4,store(rec),true)
          v.setUint16(i*10+8,65535,true)
        })
        const root=table[id],r=new DataView(root.buffer,root.byteOffset)
        root[1]=1;root[11]=25
        r.setUint16(2,list.length,true);r.setUint32(4,store(leaves),true)
      })
      const load=b=>openPublication(new File([b],'Split.pmd'))
      await load(bytes)
      for(const label of ['two','one']){
        page().frames=page().frames.filter(f=>f.text!==label)
        await load(await checkedPMD(true))
        if(page().frames.some(f=>f.text===label))throw Error('Deleted frame reappeared')
      }
      return page().frames.length===1&&page().frames[0].text==='three'
    }""")
    print('Repeated deletion from segmented native directories passed')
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
      for(const p of doc.pages)p.frames.push(outlineShape('box',63,90,85,45))
      const foreign=PM.appendFrames(await checkedPMD(true),doc,[],({pages,rows,lists})=>{
        for(const p of pages){
          const id=new DataView(p.buffer,p.byteOffset).getUint16(2,true)
          const objects=rows(id,25,258)
          for(const s of objects)s[200]=77
          lists.set(id,objects)
        }
      })
      await load(foreign)
      for(let k=0;k<3;k++){
        for(const p of doc.pages){
          const shape=p.frames.find(f=>f.backgroundId!=null)
          if(!shape||Math.abs(shape.x-63-k*2)>.1)throw Error('Facing background offset '+k+' '+shape?.x)
          shape.x+=2
        }
        await load(await checkedPMD(true))
      }
      await load(data)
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
    assert ev("""async()=>{
      newTab({name:'Sides',pages:[blank()]})
      page().frames=['box','circle','polygon'].map((kind,i)=>({
        ...outlineShape(kind,100+i*120,160,90,110),group:'all',innerGroups:i<2?['pair']:[],
        wrap:i!==2?{mode:'box',gap:4,side:i?'right':'left'}:
          {mode:'contour',gap:0,side:'left',points:[[-10,-5],[95,0],[120,60],[95,120],[-5,120]]}
      }))
      for(let i=0;i<3;i++){
        const bytes=await checkedPMD(true)
        await openPublication(new File([bytes],'Sides.pmd'))
        const frames=page().frames
        if(frames.map(f=>f.wrap?.side).join()!=='left,right,left'||
           frames[2].wrap.points[2][0]!==120+i||
           !frames[0].innerGroups?.length||frames[0].innerGroups[0]!==frames[1].innerGroups[0])return false
        for(const f of frames)f.x+=2
        frames[2].wrap.points[2][0]++
      }
      return true
    }""")
    print('Left/right wrap contours and nested membership survived three saves')
    assert ev("""async()=>{
      newTab({name:'Wrap layout',pages:[blank()]})
      const text='Read this text around the drawings. '.repeat(32)
      page().frames=[{...frame('text',60,70,460,420,text,12,'#000000'),font:'Arial'},
        {...outlineShape('box',200,100,90,80),wrap:{mode:'box',side:'left',gap:4}},
        {...outlineShape('circle',265,220,90,90),wrap:{mode:'contour',side:'right',gap:4}}]
      for(let step=0;step<3;step++){
        const bytes=await checkedPMD(true),data=PM.stream(bytes)
        const view=new DataView(data.buffer,data.byteOffset),lines=[]
        const u=i=>view.getUint16(i,true),l=i=>view.getUint32(i,true)
        function walk(at,count){
          for(let i=0;i<count;i++){
            const type=data[at+1],n=u(at+2),start=l(at+4)
            if(!type&&n){walk(start,n);at+=10;continue}
            if(type===9)for(let j=start;j<start+16*n;j+=16)lines.push([u(j),u(j+10),u(j+14)])
            at+=16
          }
        }
        walk(l(48),u(46))
        if(lines.reduce((n,[chars])=>n+chars,0)!==text.length)return false
        if(lines.some(([,x,w])=>x===0&&w<3000)!==(step<2)||
           lines.some(([,x])=>x>5000)!==(step<2))return false
        await openPublication(new File([bytes],'Layout.pmd'))
        if(page().frames.find(f=>f.kind==='text')?.text!==text)return false
        for(const f of page().frames)if(f.wrap){if(step===0)f.x+=2;else delete f.wrap}
      }
      return true
    }""")
    print('Native line lengths and offsets follow side changes and wrap removal')
    assert ev(r"""async()=>{
      newTab({name:'Grid',pages:[blank()]})
      page().frames=[
        {...outlineShape('polygon',100,100,180,60),vertices:[[0,0],[94,0],[100,16],[100,100],[0,100]]},
        ...[120,140].map(y=>outlineShape('line',100,y,180,1)),
          outlineShape('line',310,200,80,1),
        {...frame('text',100,100,180,60,'Alpha\nBeta\nGamma',14,'#000000'),font:'Arial',leading:20/14}]
      const load=async()=>openPublication(new File([await checkedPMD(true)],'Grid.pmd'))
      await load()
      for(const ink of ['#ddeeff','#ffccaa','none']){
          const mapLine=page().frames.find(f=>f.kind==='line'&&f.x>=310)
          const x=mapLine.x+=4
        page().tablePaint=ink
        await load()
          if(!page().frames.some(f=>f.kind==='line'&&f.x===x))return false
        if(!page().tablePolygon||page().frames.filter(f=>f.cell).map(f=>f.text).join()!=='Alpha,Beta,Gamma'||
           !page().art.includes('fill: '+ink+';'))return false
      }
      return true
    }""")
    print('Polygon table background, native story verification and three cell reloads passed')
    assert ev(r"""async()=>{
         newTab({name:'Exchange',pages:[blank()]})
         const story=(x,y,w,h,text,size,lead)=>({...frame('text',x,y,w,h,text,size,'#000000'),font:'Arial',leading:lead/size})
         const title=story(60,40,450,40,'Transfer Schedule',18,23)
         title.caps='uppercase'
         const table=story(60,440,450,120,'Name\tPlot\tAmount\nEast\t137\t800\nWest\t138\t900\nTotal\t1700',13,19)
         const line=(x,y,X,Y)=>({...outlineShape('line',x,y,1,1),...segment({x,y},{x:X,y:Y})})
         page().frames=[title,story(60,90,220,320,'Read the first column. '.repeat(13),11,15),
          story(300,90,210,320,'Read the next column. '.repeat(13),11,15),
          {...outlineShape('box',145,120,65,55),wrap:{mode:'box',side:'left',gap:5}},
          {...outlineShape('circle',105,163,90,60),wrap:{mode:'contour',side:'right',gap:5}},
          outlineShape('box',60,440,450,120),line(60,464,200,464),line(510,464,200,464),line(60,492,510,492),line(60,533,510,533),
          line(200,440,200,533),line(360,440,360,560),table]

         for(let step=0;step<3;step++){
          const bytes=await checkedPMD(true)
          await openPublication(new File([bytes],'Schedule.pmd'))
          const frames=page().frames,head=frames.find(f=>f.text===title.text)
          const plot=frames.find(f=>f.x===202&&f.y===465)
          if(!head?.fixedLeading||head.caps!=='uppercase'||head.size!==18||
             Math.abs(head.size*head.leading-23-step)>.01||plot?.text!==String(137+step)||
             frames.filter(f=>f.kind==='line').length!==6||
             frames.filter(f=>f.kind==='text'&&f.y>=440).length!==11||
             frames.find(f=>f.text==='1700')?.x!==362)return false
          const columns=frames.filter(f=>f.kind==='text'&&f.y===90)
          const a=wrapStory(null,columns[0],page()),b=wrapStory(null,columns[1],page())
          if(!a.left.some(Boolean)||!a.right.some(Boolean)||b.left.some(Boolean)||b.right.some(Boolean))return false
          const body=document.createElement('div')
          paintStory(body,columns[0],page())
          if(body.querySelectorAll('.wrapContour').length<2||parseFloat(body.style.lineHeight)!==15)return false
          putRuns(plot,[{...styleOf(plot),text:String(138+step)}])
          head.leading=(24+step)/18
          frames.find(f=>f.kind==='circle').x+=3
         }
         return true
    }""")
    print('Unequal rows, merged total, overlapping wraps, adjacent column and explicit leading passed')
    assert ev(r"""async()=>{
       newTab({name:'Leading',pages:[blank()]})
       const f={...frame('text',50,60,310,120,'',16,'#000000'),font:'Arial'}
       putRuns(f,[{...styleOf(f),leadPt:19,text:'One\n'},{...styleOf(f),leadPt:28,text:'Two'}])
       page().frames=[f]
       for(let i=0;i<3;i++){
        await openPublication(new File([await checkedPMD(true)],'Leading.pmd'))
        const story=page().frames[0],runs=runsOf(story)
        if(runs.map(r=>r.leadPt).join()!=='19,28'||story.text!=='One\nTwo'+'!'.repeat(i))throw Error(JSON.stringify(story))
        runs[1].text+='!'
        putRuns(story,runs)
       }
       const last=page().frames[0]
       putRuns(last,[runsOf(last)[1]])
       await openPublication(new File([await checkedPMD(true)],'Leading.pmd'))
       const remaining=page().frames[0]
       if(!remaining.fixedLeading||remaining.leading*remaining.size!==28)throw Error('Lost remaining leading')
       const big={...frame('text',20,20,180,32,'Oversize',48,'#000000'),font:'Arial',imported:true},
             label={...big,size:14,text:'Label\n\n\n'}
       await fitStories({pages:[{frames:[big,label]}]},true)
       return big.size===48&&big.fitRatio<1&&(label.fitRatio||1)===1
    }""")
    print('Mixed leading, oversized heading and trailing blank lines passed')
    assert ev(r"""async()=>{
      newTab({name:'Route',pages:[blank()]})
      const text='Route plan and boundaries. '.repeat(4)
      const tabbed={...frame('text',0,0,215,48,'No\tText\nNext',16,'#000000'),font:'Arial'}
      rememberComposition(tabbed,[[3,20,0,20],[5,0,36,32],[4,22,0,33]])
      const sample=document.createElement('div')
      paintStory(sample,tabbed,page())
      if(sample.textContent!==tabbed.text||sample.children.length!==2||
         sample.firstChild.children[1].style.left!=='36px'||sample.lastChild.style.height!=='22px')
       throw Error('Tab and mixed leading lost')
      tabbed.tabStop=60
      paintStory(sample,tabbed,page())
      if(sample.querySelector('.nativeField'))throw Error('Stale tab positions')
      page().frames=[{...frame('text',60,70,215,340,text,18,'#000000'),font:'Arial',leading:1.2,autoLeading:true},
        {...outlineShape('box',75,500,121,60),fill:'#000000',color:'#000000',diagonalHatch:true}]
      const load=async()=>openPublication(new File([await checkedPMD(true)],'Route.pmd'))
      for(let i=0;i<3;i++){
       await load()
       const t=page().frames.find(f=>f.kind==='text'),box=page().frames.find(f=>f.diagonalHatch)
       if(!t.autoLeading||t.leading!==1.2||t.size!==18+i||box.x!==75+i)throw Error('Native style changed')
       const body=document.createElement('div')
       paintStory(body,t,page())
       if(body.textContent!==text||body.querySelectorAll('.nativeLine').length<2)throw Error('Lost composition')
       putRuns(t,[{...styleOf(t),size:t.size+1,text}])
       paintStory(body,t,page())
       if(body.querySelector('.nativeLine'))throw Error('Stale breaks')
       box.x++
      }
      const t=page().frames.find(f=>f.kind==='text')
      clearRunLeading(t);t.leading=26/t.size
      await load()
      const fixed=page().frames.find(f=>f.kind==='text')
      putRuns(fixed,[{...styleOf(fixed),size:19,text}])
      await load()
      const result=page().frames.find(f=>f.kind==='text')
      return result.fixedLeading&&result.size===19&&Math.abs(result.size*result.leading-26)<.01
    }""")
    print('Native soft breaks, automatic and fixed spacing, size changes and diagonal hatch passed')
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
