'use strict'
// Geometry is expressed in points before the page transform.
function framePaint(node,body,f,interactive=false){
 const shape=f.shape||f.kind,line=shape==='line'
 node.style.setProperty('--pen',(f.strokeWidth??f.h)+'px')
 const width=f.strokeWidth??(line?f.h:0)
 if(f.fill==='transparent'&&['circle','box','polygon'].includes(shape)&&f.kind!=='image')node.classList.add('hollow')
 if(!line&&f.fill!==undefined)body.style.backgroundColor=f.fill
 if(f.diagonalHatch&&f.fill!=='transparent'){
  const ink=f.fill||f.color
  body.style.backgroundColor='transparent'
  body.style.backgroundImage='repeating-linear-gradient(135deg,'+ink+' 0 .5px, transparent .5px 4.243px)'
 }
 if(line)body.style.backgroundColor='transparent'
 if(!width&&!interactive)return
 const svgName='http://www.w3.org/2000/svg'
 const svg=document.createElementNS(svgName,'svg')
 svg.classList.add('frameStroke')
 const kind=line?'line':shape==='circle'?'ellipse':shape==='polygon'?'polygon':'rect'
 const path=document.createElementNS(svgName,kind==='polygon'&&f.openPath?'polyline':kind)
 const attrs={rect:{width:'100%',height:'100%',rx:f.radius||0},ellipse:{cx:'50%',cy:'50%',rx:'50%',ry:'50%'},line:{x1:0,y1:'50%',x2:'100%',y2:'50%'},polygon:{points:polygonPoints(f).map(p=>p.join(',')).join(' ')}}
 if(kind==='polygon'){
  svg.setAttribute('viewBox','0 0 100 100')
  svg.setAttribute('preserveAspectRatio','none')
  path.setAttribute('vector-effect','non-scaling-stroke')
 }
 for(const [k,v] of Object.entries(attrs[kind]))path.setAttribute(k,v)
 path.setAttribute('fill','none')
 path.setAttribute('stroke',f.stroke||(line?f.color:'#000000'))
 path.setAttribute('stroke-width',width)
 if(f.strokeType==='dash')path.setAttribute('stroke-dasharray',width*5+' '+width*1.5)
 if(f.strokeType==='dot'){
  path.setAttribute('stroke-dasharray','0 '+width*3)
  path.setAttribute('stroke-linecap','round')
 }
 svg.append(path);node.append(svg)
 if(kind==='rect'&&['double','heavyOuter','heavyInner'].includes(f.strokeType)){
  const thin=width/(f.strokeType==='double'?4:5),inset=width-thin
  const inner=path.cloneNode()
  path.setAttribute('stroke-width',thin*(f.strokeType==='heavyOuter'?2:1))
  inner.setAttribute('stroke-width',thin*(f.strokeType==='heavyInner'?2:1))
  for(const key of ['x','y'])inner.setAttribute(key,inset)
  inner.setAttribute('width',Math.max(0,f.w-2*inset))
  inner.setAttribute('height',Math.max(0,f.h-2*inset))
  svg.append(inner)
 }
 if(interactive&&(node.classList.contains('hollow')||line)){
  const hit=path.cloneNode()
  hit.removeAttribute('stroke-dasharray')
  hit.setAttribute('stroke','transparent')
  hit.classList.add('hitStroke')
  svg.append(hit)
 }
}
function settingsForm(title,html,apply){
 const form=el('form','publicationSettings')
 form.innerHTML='<h2>'+title+'</h2>'+html+'<p role="alert"></p><button class="primary">Apply</button>'
 form.onsubmit=e=>{
  e.preventDefault()
  const result=apply(new FormData(form))
  if(result)form.querySelector('[role=alert]').textContent=result
  else if($('popup').open)$('popup').close()
 }
 $('contents').replaceChildren(form);$('popup').showModal()
 return form
}
function paintDialog(first){
 const f=current()
 if(!f)return note('Select a frame or a line first')
 if(f.cell&&page().tableBounds){
  const p=page(),rect=new DOMParser().parseFromString(p.art,'image/svg+xml').querySelector('[data-table-border]')
  const paint=p.tablePaint||(rect.style.fillOpacity&&Number(rect.style.fillOpacity)===0?'none':rect.style.fill)
  const form=settingsForm('Table background',`
   <label>Entire table<input name="ink" type="color"></label>
   <label>Transparent<input name="clear" type="checkbox"></label>`,v=>{
    change(()=>{p.tablePaint=v.has('clear')?'none':v.get('ink')})
   })
  const ctx=document.createElement('canvas').getContext('2d')
  ctx.fillStyle=paint==='none'?'#ffffff':paint
  form.elements.ink.value=ctx.fillStyle
  form.elements.clear.checked=paint==='none'
  form.elements.ink.oninput=()=>form.elements.clear.checked=false
  return
 }
 const shape=['circle','box','polygon'].includes(f.kind),line=f.kind==='line'
 const form=settingsForm('Stroke and Fill',`
  <fieldset><legend>Stroke</legend>
  <label>Weight · pt<input type="number" name="weight" min="0" max="100" step="any" required></label>
  <label>Pattern<select name="pattern"><option value="solid">Solid</option><option value="dash">Dashed</option><option value="dot">Dotted</option></select></label>
  <label>Color<input name="ink" type="color"></label></fieldset>
  <fieldset id="fillSettings"><legend>Fill</legend>
  <label>Color<input name="paint" type="color"></label>
  <label>Transparent<input type="checkbox" name="clear"></label>
  <label id="hatchRow">Diagonal hatch<input type="checkbox" name="hatch"></label></fieldset>`,v=>{
   change(()=>{
    f.strokeWidth=+v.get('weight');f.strokeType=v.get('pattern');f.stroke=v.get('ink')
    if(line)f.color=f.stroke
    else {
     f.fill=v.has('clear')?'transparent':v.get('paint')
     if(f.kind==='box'&&v.has('hatch')&&f.fill!=='transparent')f.diagonalHatch=true
     else delete f.diagonalHatch
     if(shape&&f.fill!=='transparent')f.color=f.fill
    }
   })
  })
 const c=form.elements
 if(f.kind==='box')for(const [id,name] of [['double','Double'],['heavyOuter','Thick outside'],['heavyInner','Thick inside']])
  c.pattern.add(new Option(name,id))
 c.weight.value=f.strokeWidth??(line?f.h:0)
 c.pattern.value=f.strokeType||'solid'
 c.ink.value=f.stroke||(line?f.color:'#000000')
 c.paint.value=f.fill&&f.fill!=='transparent'?f.fill:shape?f.color:'#ffffff'
 c.clear.checked=f.fill==='transparent'||(!shape&&!f.fill)
 $('hatchRow').hidden=f.kind!=='box'
 c.hatch.checked=!!f.diagonalHatch
 c.hatch.onchange=()=>{if(c.hatch.checked)c.clear.checked=false}
 c.paint.oninput=()=>c.clear.checked=false
 $('fillSettings').hidden=line
 ;(first==='fill'&&!line?c.paint:c.weight).focus()
}
function characterDialog(){
 const s=activeState()
 if(!s)return note('Select text or place a caret first')
 const form=settingsForm('Character specifications',`
 <label>Tracking · 1/1000 em<input type="number" name="tracking" min="-250" max="1500" required></label>
 <label>Baseline shift · pt<input type="number" name="rise" min="-144" max="144" step="any" required></label>
 <label>Kerning<select name="kern"><option value="auto">Automatic</option><option value="normal">Font metrics</option><option value="none">Off</option></select></label>
 <label>Capitalization<select name="caps"><option value="normal">Normal</option><option value="small-caps">Small caps</option><option value="uppercase">All caps</option></select></label>
 <label>Strikethrough<input name="strike" type="checkbox"></label>`,v=>{
  const props={tracking:+v.get('tracking'),rise:+v.get('rise'),kern:v.get('kern'),caps:v.get('caps'),strike:v.has('strike')}
  const {start,end,f}=s
  $('popup').close()
  if(start!==end){
   remember()
   putRuns(f,[...sliceRuns(f,0,start),...sliceRuns(f,start,end).map(r=>({...r,...props})),...sliceRuns(f,end,f.text.length)])
  }else if(!f.text){remember();Object.assign(f,props)}
  showEdit(s,start,end,{...s.style,...props})
 })
 const c=form.elements
 c.tracking.value=s.style.tracking||0;c.rise.value=s.style.rise||0
 c.kern.value=s.style.kern||'auto';c.caps.value=s.style.caps||'normal'
 c.strike.checked=!!s.style.strike
}
function separateCopy(f){
 const copy=structuredClone(f)
 delete copy.linkName;delete copy.linkSize;delete copy.linkWidth;delete copy.linkHeight
 delete copy.backgroundId;delete copy.pictureId;delete copy.tableSource;delete copy.sourceSlot;delete copy.imported;delete copy.cell;delete copy.fitRatio;delete copy.nativeDepth
 delete copy.pasteboard;delete copy.chain;delete copy.order;delete copy.autoflow
 return copy
}
function chainOf(f){
 return doc.pages.flatMap((p,i)=>p.frames.map((frame,j)=>({frame,i,j})))
  .filter(t=>f.chain?t.frame.chain===f.chain:t.frame===f)
  .sort((a,b)=>a.frame.order-b.frame.order)
}
function textFlowDialog(auto=false){
 const f=current()
 if(f?.kind!=='text'||f.cell)return note('Select a text frame outside a table')
 const chain=chainOf(f),targets=[]
 const form=settingsForm('Link text frames',`
  <p>Text flows through the linked frames in order. Existing destination text follows the source.</p>
  <label>Append frame<select name="target"><option value="">Keep current frames</option></select></label>
  <label>Autoflow onto new pages<input type="checkbox" name="automatic"></label>`,v=>{
   const target=targets[v.get('target')]
   const id=f.chain||crypto.randomUUID()
   if(!target&&!f.chain&&!v.has('automatic'))return 'Select a destination or enable Autoflow.'
   remember()
   if(target)chain.push(target)
   chain.forEach(({frame},order)=>Object.assign(frame,{chain:id,order,autoflow:v.has('automatic')}))
   $('popup').close();reflow(f);render()
  })
 form.elements.automatic.checked=auto||!!f.autoflow
 doc.pages.forEach((p,i)=>p.frames.forEach((frame,j)=>{
  if(frame.kind!=='text'||frame.cell||frame.chain||frame===f)return
  form.elements.target.add(new Option('Page '+(i+1)+' · Frame '+(j+1)+' · '+(frame.text.slice(0,18)||'Empty'),String(targets.length)))
  targets.push({frame,i,j})
 }))
 if(!auto&&targets.length)form.elements.target.value='0'
}
function unlinkFrames(){
 const f=current()
 if(!f?.chain)return note('Select a linked frame')
 change(()=>chainOf(f).forEach(({frame})=>{delete frame.chain;delete frame.order;delete frame.autoflow}))
 note('Story separated at the current frame breaks')
}
function splitAtFit(probe,body,f,story,pos){
 position(probe,{x:0,y:0,w:f.w,h:f.h})
 body.dir=f.direction||'auto'
 body.style.lineHeight=f.leading||1.4
 body.style.textAlign=f.align||'start'
 const fits=end=>{
  const part={...f};putRuns(part,sliceRuns(story,pos,end));paintStory(body,part,wrapPage(f))
  return body.scrollHeight<=body.clientHeight&&body.scrollWidth<=body.clientWidth
 }
 let low=pos,high=Math.min(story.text.length,pos+128)
 while(fits(high)){
  low=high
  if(low===story.text.length)return low
  high=Math.min(story.text.length,pos+2*(low-pos))
 }
 while(high-low>1){
  const mid=Math.floor((low+high)/2)
  if(fits(mid))low=mid
  else high=mid
 }
 if(low===pos)return pos
 const prefix=story.text.slice(pos,low)
 const word=Math.max(prefix.lastIndexOf(' '),prefix.lastIndexOf('\n'),prefix.lastIndexOf('\t'))
 if(word>=0&&!/\s/.test(story.text[low]))return pos+word+1
 return new Intl.Segmenter().segment(story.text).containing(low)?.index??low
}
function reflow(f,caret){
 if(!f?.chain)return
 const items=chainOf(f)
 const story={};putRuns(story,items.flatMap(t=>runsOf(t.frame)))
 const cursor=caret===undefined?null:items.slice(0,items.findIndex(t=>t.frame===f)).reduce((n,t)=>n+t.frame.text.length,caret)
 const probe=el('div','frame flowProbe'),body=el('div','body')
 probe.append(body);document.body.append(probe)
 let pos=0,added=0,focus,boundary=0
 try{
  for(let k=0;k<items.length;k++){
   const t=items[k],part=t.frame
   boundary+=part.text.length
   let end=story.text.length
   if(pos<end&&(k<items.length-1||f.autoflow)){
    end=splitAtFit(probe,body,part,story,pos)
    // Keep a native continuation alive when a short edit fits entirely
    // in an earlier frame. Carry overflow forward without consuming the
    // following frame's manually placed text.
    if(part.sourceSlot!=null&&!f.autoflow&&part.text&&k<items.length-1){
     if(boundary>pos)end=Math.min(end,boundary)
    }
    if(k===items.length-1&&end<story.text.length){
     if(end>pos&&added<50){
      const prev=doc.pages[t.i],m=marginsOf(prev),p=blank(prev.w,prev.h,m)
      const next={...part,x:m.left,y:m.top,w:p.w-m.left-m.right,h:p.h-m.top-m.bottom,order:Math.max(...items.map(t=>t.frame.order))+1}
      delete next.sourceSlot;delete next.imported;delete next.fitRatio
      if(prev.master)p.master=prev.master
      p.frames.push(next);items.push({frame:next,i:doc.pages.length,j:0});doc.pages.push(p);added++
     }else {end=story.text.length;note('Overflow retained in the last frame. Check frame size.')}
    }
   }
   putRuns(part,sliceRuns(story,pos,end))
   if(cursor!==null&&!focus&&cursor<=end&&end>pos)focus={...t,caret:cursor-pos}
   pos=end
  }
 }finally{probe.remove()}
 return focus
}
function refreshStory(f){
 if(!f?.chain)return
 reflow(f);render()
}

function reflowAll(){
 const done=new Set()
 for(const p of doc.pages)for(const f of p.frames)if(f.chain&&!done.has(f.chain)){
  done.add(f.chain);reflow(f)
 }
}
function detachFrame(f){
 const chain=chainOf(f),k=chain.findIndex(t=>t.frame===f)
 const recipient=chain[k+1]||chain[k-1]
 if(!recipient)return
 const target=recipient.frame
 putRuns(target,(chain[k+1]?[f,target]:[target,f]).flatMap(runsOf))
 delete f.chain;delete f.order;delete f.autoflow
 const rest=chainOf(target)
 if(rest.length===1){delete target.chain;delete target.order;delete target.autoflow;return}
 rest.forEach((t,i)=>t.frame.order=i)
 const auto=target.autoflow
 target.autoflow=false;reflow(target);target.autoflow=auto
}
$('paintFrame').onclick=()=>paintDialog('stroke')
$('linkFrame').onclick=()=>textFlowDialog()

// PMD correction mode keeps the original compound document and record lengths.
// Only accept an edit if re-import reproduces every exposed page and text run.
let sourcePMD
function comparable(publication,normalizeAlignment=false){
 const copy=structuredClone(publication)
 // The file name belongs to the destination, not the PMD page records.
 delete copy.name
 for(const p of copy.pages)delete p.remainingArt
 for(const p of copy.pages)for(const f of p.frames){
  if(f.kind!=='text')continue
  // Fitting is calculated by the renderer and can change after any edit.
  delete f.tableSource;delete f.sourceSlot;delete f.boardSlot;delete f.fitRatio
  if(!f.angle)delete f.angle
  for(const k of ['x','y','w','h','angle'])if(f[k]!=null)f[k]=Math.round(f[k]*10)/10
  if(normalizeAlignment){
   const lines=paragraphAlignments(f).map(a=>a==='force'?'justify':a)
   for(const k of ['lineAlign','headingAlign','align','paragraphs','forceJustify','fitRatio'])delete f[k]
   f.lineAlign=lines
  }
  const runs=runsOf(f).map(r=>{
   const style={...styleOf(r),text:r.text}
   delete style.keyboard
   if(style.caps==='normal')delete style.caps
   for(const key of ['tracking','rise'])if(!style[key])delete style[key]
   if(style.kern==='auto')delete style.kern
   for(const prop of ['bold','italic','underline','strike'])if(!style[prop])delete style[prop]
   return style
  })
  for(const key of styles)delete f[key]
  putRuns(f,runs)
 }
 return JSON.stringify(copy,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
}
const winByte=new Map(Array.from({length:256},(_,i)=>[new TextDecoder('windows-1252').decode(Uint8Array.of(i)),i]))
function pmdByte(c){
 const n=c.charCodeAt(0)
 if(n>=0xf021&&n<=0xf0ff)return n-0xf000
 if(c==='\n')return 13
 if(!winByte.has(c))throw Error('PageMaker cannot encode '+c+' (U+'+c.codePointAt(0).toString(16).toUpperCase()+'). Use a matching legacy keyboard and font.')
 return winByte.get(c)
}
async function checkedPMD(strict=!!sourcePMD&&doc.pages.some(p=>p.art)){
 const publication=doc
 return portableTotals(publication,await encodePublication(publication,sourcePMD,strict))
}
async function encodePublication(doc,sourcePMD,strict){
 if(sourcePMD?.native&&JSON.stringify(doc)===JSON.stringify({...sourcePMD.expanded,name:doc.name}))
  return new Uint8Array(await sourcePMD.native.arrayBuffer())
 if(sourcePMD?.native&&(doc.pages.length!==sourcePMD.original.pages.length||
    doc.pages.some((p,i)=>p.nativePage!=null&&p.nativePage!==i))){
  const positions=new Map(doc.pages.map((p,i)=>[p.nativePage,i]))
  const split=sourcePMD.unlinked&&sourcePMD.expanded.pages.some((p,i)=>!positions.has(i)&&p.frames.some(f=>f.chain))
  const input=split?sourcePMD.unlinked:sourcePMD.native
  const bytes=PM.resizePages(new Uint8Array(await input.arrayBuffer()),sourcePMD.original,doc.pages)
  const {next,origin}=await decodePublication(new File([bytes],sourcePMD.native.name))
  if(next.pages.length!==doc.pages.length)throw Error('Page count changed on reload')
  const expanded=structuredClone(doc)
  if(split)origin.hidden=sourcePMD.hidden.filter(h=>positions.has(h.i)).map(h=>({...h,i:positions.get(h.i)}))
  for(const [i,p] of expanded.pages.entries()){
   const actual=next.pages[i]
   if(p.nativePage==null){
    if(actual.frames.some(f=>!f.pasteboard))throw Error('Inserted page contains unexpected objects')
    actual.frames.push(...p.frames)
    expanded.pages[i]=actual
   }else{
    const old=structuredClone(sourcePMD.expanded.pages[p.nativePage])
    if(split)for(const f of old.frames)for(const k of ['group','innerGroups','chain','order'])delete f[k]
    if(comparable({pages:[old]},true)!==comparable({pages:[{...actual,nativePage:p.nativePage}]},true))
     throw Error('Original page '+(p.nativePage+1)+' changed while updating pages')
    p.nativePage=i
   }
  }
  return encodePublication(expanded,origin,true)
 }
 const layout=structuredClone(doc)
 for(const p of layout.pages)delete p.remainingArt
 for(const p of layout.pages)for(const f of p.frames){
  delete f.sumTable;delete f.sumStart;delete f.sumColumn;delete f.wordsFor;delete f.wordsId
 }
 const backgroundChanges=[]
 for(const [i,p] of layout.pages.entries()){
  const old=sourcePMD?.expanded?.pages[i]?.frames.filter(f=>f.backgroundId!=null)||[]
  const current=p.frames.filter(f=>f.backgroundId!=null)
  if(!old.length&&!current.length)continue
  if(current.some(f=>!old.some(g=>g.backgroundId===f.backgroundId)))throw Error('Unknown artwork identity')
  for(const before of old){
   const matches=current.filter(f=>f.backgroundId===before.backgroundId)
   if(!matches.length){
    if(p.tableBounds&&!before.pasteboard)throw Error('Choose Element → Table → Convert to Independent Frames before removing table rules.')
    backgroundChanges.push({i,f:before,remove:true})
    continue
   }
   if(matches.length!==1)throw Error('Ambiguous background object')
   const f=matches[0]
   if(JSON.stringify(before)!==JSON.stringify(f))backgroundChanges.push({i,f})
  }
  p.frames=p.frames.filter(f=>f.backgroundId==null)
 }
 const sided=new Map()
 const flow=new Map()
 for(const [i,p] of layout.pages.entries()){
  const old=sourcePMD?.expanded?.pages[i]
  if(!p.frames.some(f=>f.wrap)&&!old?.frames.some(f=>f.wrap))continue
  for(const f of p.frames)if(f.kind==='text'&&f.text&&!f.cell&&!f.pasteboard){
   const bands=wrapStory(null,f,p)
   if(bands&&(bands.left.some(Boolean)||bands.right.some(Boolean)))flow.set(f,bands)
   else if(old?.frames.some(g=>g.wrap)){
    const prior=wrapStory(null,f,old)
    if(prior&&(prior.left.some(Boolean)||prior.right.some(Boolean)))flow.set(f,null)
   }
  }
 }
 for(const p of layout.pages)for(const f of p.frames){
  if(f.crop)await PM.expandCrop(f)
  if(['left','right'].includes(f.wrap?.side)&&['box','contour'].includes(f.wrap.mode)){
   const points=sidedContour(f,p)
   const key=PM.sideKey(f,points)
   const old=sided.get(key)
   if(old&&JSON.stringify(old)!==JSON.stringify(f.wrap))throw Error('Overlapping wrap boundaries have conflicting settings')
   sided.set(key,f.wrap)
   f.wrap={...f.wrap,mode:'contour',side:'auto',points}
  }
  if(f.kind==='text'&&/[!-@\[-\x60{-~]/.test(f.text)&&runsOf(f).some(r=>anu.fonts.has(r.font)&&/[!-@\[-\x60{-~]/.test(r.text)))
   putRuns(f,runsOf(f).map(r=>anu.fonts.has(r.font)?{...r,text:r.text.replace(/[!-@\[-\x60{-~]/g,c=>String.fromCharCode(0xf000+c.charCodeAt(0)))}:r))
 }
 const plain=structuredClone(layout)
 for(const p of plain.pages){delete p.nativePage;delete p.spreadWith;delete p.tablePaint}
 for(const p of plain.pages)for(const f of p.frames){
  delete f.chain;delete f.order;delete f.autoflow;delete f.group;delete f.innerGroups
 }
 const hidden=sourcePMD?.hidden
 const wrap=async bytes=>{
  const out=PM.paintTables(PM.updateBackgrounds(PM.relationships(bytes,layout,false,hidden,sided,flow),layout,backgroundChanges),layout)
  if(backgroundChanges.length){
   const {next}=await decodePublication(new File([out],'Verify.pmd'))
   for(const {i,f,remove} of backgroundChanges){
    const p=next.pages[i],actual=p.frames.find(g=>g.backgroundId===f.backgroundId)
    if(remove){
     if(actual||p.frames.length!==doc.pages[i].frames.length)throw Error('Artwork deletion failed verification')
     continue
    }
    if(!actual||actual.kind!==f.kind||actual.stroke!==f.stroke||actual.strokeType!==f.strokeType||
       actual.shape!==f.shape||!!actual.diagonalHatch!==!!f.diagonalHatch||
       (f.shape||f.kind)==='polygon'&&(!!actual.openPath!==!!f.openPath||actual.vertices?.length!==polygonPoints(f).length||
        polygonPoints(f).some((pt,j)=>pt.some((v,k)=>Math.abs(v-actual.vertices[j][k])*(k?f.h:f.w)/100>.11)))||
       !layout.pages[i].tablePaint&&actual.fill!==f.fill||
       ['x','y','w','h','angle','strokeWidth'].some(k=>Math.abs((actual[k]||0)-(f[k]||0))>.11)||
       JSON.stringify(p.frames.filter(g=>g.cell).map(g=>g.text))!==JSON.stringify(layout.pages[i].frames.filter(g=>g.cell).map(g=>g.text)))
     throw Error('Page '+(i+1)+': background edit would change table structure or geometry. Original preserved.')
   }
  }
  return out
 }
 if(!sourcePMD)return wrap(await PM.exportNew(layout))
 if(!strict&&!doc.pages.some(p=>p.art||p.frames.some(f=>f.metafile||f.linkName)))return wrap(await PM.exportNew(layout))
 try{return wrap(await reviseSource(sourcePMD,plain))}
 catch(error){
  if(strict||sourcePMD.pictures&&[...sourcePMD.pictures.values()].some(v=>v.emf||v.linked))throw Error('Save stopped to protect existing content. '+error.message+' The original PMD was left unchanged.')
  if(!window.aksharaDesktop&&!doc.pages.some(p=>p.frames.some(f=>/[ఀ-౿]/.test(f.text))))throw error
  return wrap(await PM.exportNew(layout))
 }
}
async function reviseSource({file,original,unmodified,snapshot,pictures},doc){
 if(unmodified&&JSON.stringify(doc)===JSON.stringify(snapshot))
  return new Uint8Array(await unmodified.arrayBuffer())
 const wanted=structuredClone(doc),additions=[]
 // Remove only missing original stories. A drawing or a freshly pasted
 // story may now occupy the same array index as a removed story.
 const removals=[],kept=structuredClone(original),seen=new Set()
 for(const [i,p] of wanted.pages.entries()){
  const old=original.pages[i]
  if(!old||!old.frames.some(f=>f.sourceSlot!=null||f.pasteboard))continue
  const bySlot=new Map(),extras=[],board=[]
  for(const f of p.frames){
   if(f.pasteboard)board.push(f)
   else if(f.sourceSlot==null)extras.push(f)
   else{
    if(bySlot.has(f.sourceSlot)||old.frames[f.sourceSlot]?.sourceSlot!==f.sourceSlot)
     throw Error('Ambiguous source frame on page '+(i+1))
    bySlot.set(f.sourceSlot,f)
   }
  }
  const survivors=[]
  kept.pages[i].frames=old.frames.filter(f=>{
   const live=f.pasteboard?board.find(b=>b.boardSlot===f.boardSlot):bySlot.get(f.sourceSlot)
   if(live&&(!f.text||live.text)){survivors.push(live);return true}
   if(f.cell||f.chain||f.kind!=='text')throw Error('Cannot remove part of a linked story or table.')
   if(!seen.has(f)){
    seen.add(f)
    removals.push({before:f.text,frame:f,remove:true,source:{page:i,pages:original.pages.length,pageWidth:old.w,
     x:f.x-old.w/2,y:f.y-old.h/2,w:f.w,h:f.h,angle:f.angle}})
   }
   return false
  })
  p.frames=[...survivors,...extras]
 }
 if(removals.length){
  const bytes=PM.revise(new Uint8Array(await file.arrayBuffer()),removals)
  file=new File([bytes],file.name)
  const {next}=await readPublication(file)
  for(const [i,p] of next.pages.entries()){
   p.margins=kept.pages[i]?.margins
   // The reader derives this flag from the visible records, including
   // when the final story disappears from an otherwise blank working page.
   if(kept.pages[i])kept.pages[i].emptyImport=wanted.pages[i].emptyImport=p.emptyImport
  }
  if(comparable(next,true)!==comparable(kept,true))throw Error('Remaining content changed during deletion.')
  original=kept
  snapshot=null
 }
 // Keep the unmodified native shape directory for text-only edits, including
 // single-byte corrections. Never repack a drawing just because it was opened.
 if(snapshot&&wanted.pages.length===snapshot.pages.length&&wanted.pages.every((p,i)=>{
  const n=original.pages[i].frames.length
  return p.frames.length===snapshot.pages[i].frames.length&&
   JSON.stringify(p.frames.slice(n))===JSON.stringify(snapshot.pages[i].frames.slice(n))
 })){
  const {next}=await readPublication(unmodified)
  for(const [i,p] of wanted.pages.entries()){
   p.frames.length=original.pages[i].frames.length
   p.art=next.pages[i].art
   p.emptyImport=next.pages[i].emptyImport
  }
  return reviseExisting(unmodified,next,wanted)
 }
 for(const [i,p] of wanted.pages.entries()){
  const page=original.pages[i]
  if(!page||p.frames.length<=page.frames.length)continue
  const extra=p.frames.splice(page.frames.length)
  if(extra.some(f=>f.kind==='text'&&f.text&&f.fill&&f.fill!=='transparent'))
   throw Error('A filled background would cover the appended text. Use a transparent text frame.')
  for(const frame of extra.flatMap(PM.frameParts)){
   if(frame.imported||frame.pasteboard)throw Error('Page '+(i+1)+': cannot append a linked original or pasteboard item.')
   if(frame.kind==='image'&&frame.src){
    const native=pictures?.get(frame.pictureId)
    if(frame.metafile){
     if(!native?.emf||native.src!==frame.src||frame.gray||(frame.contrast??100)!==100||(frame.brightness??100)!==100)
      throw Error('Cannot replace the original vector graphic with its preview.')
    }else await PM.raster(frame)
    additions.push({i,frame,originalPicture:native?.src===frame.src?native:null})
    continue
   }
   if(frame.kind!=='text'){additions.push({i,frame});continue}
   if(!frame.text&&!frame.fill&&!frame.strokeWidth)continue
   PM.convertTelugu(frame)
   additions.push({i,frame})
  }
 }
 const bytes=await reviseExisting(file,original,wanted)
 if(!additions.length)return bytes
 const drawings=additions.filter(a=>a.frame.kind!=='text')
 const result=PM.appendFrames(bytes,wanted,[...additions.filter(a=>a.frame.kind==='text'),...drawings])
 const split=drawings.length?await PM.splitDrawings(result,wanted.pages,drawings):null
 const {next}=await readPublication(new File([split?.bytes||result],file.name))
 if(split){
  const full=await readPublication(new File([result],file.name))
  if(full.next.pages.length!==next.pages.length)throw Error('Page count changed after adding drawings.')
  const count=p=>new DOMParser().parseFromString(p.art||'<svg/>','image/svg+xml').querySelectorAll('polygon,polyline,ellipse,line,path,image,rect').length
  const facing=PM.facingPages(result)
  const expectedByPage=new Map()
  for(const {i,frame:f} of drawings){
    const compound=['double','heavyOuter','heavyInner'].includes(f.strokeType)&&!f.angle&&
     Math.min(f.w,f.h)>2*f.strokeWidth&&f.strokeWidth>0
    const add=j=>expectedByPage.set(j,(expectedByPage.get(j)||0)+(compound?2:1))
    const left=i%2?i:i-1
    if(facing&&i&&next.pages[left+1]){
     const b=objectBounds(f),x=b.x-(i===left?next.pages[i].w:0)
     if(x<0)add(left)
     if(x+b.w>0||x===0)add(left+1)
    }else add(i)
  }
  for(const [i,expected] of expectedByPage){
   if(count(full.next.pages[i])-count(next.pages[i])!==expected)
    throw Error('Page '+(i+1)+': missing artwork on re-import.')
  }
 }
 for(const [i,p] of next.pages.entries()){
  const added=additions.filter(a=>a.i===i&&a.frame.kind==='text')
  if(added.length)p.emptyImport=wanted.pages[i].emptyImport
  if(!added.length)continue
  const count=wanted.pages[i].frames.filter(f=>!f.pasteboard).length
  const frames=p.frames.splice(count,added.length)
  for(const [j,{frame:f}] of added.entries()){
   const actual=frames[j]
   if(!actual||actual.text!==f.text||Math.abs((actual.angle||0)-(f.angle||0))>.0011||['x','y','w','h'].some(k=>Math.abs(f[k]-actual[k])>.15))
    throw Error('Page '+(i+1)+': added text or bounds did not round trip.')
   const runs=runsOf(actual)
   if(runsOf(f).some((r,n)=>!runs[n]||runs[n].text!==r.text||runs[n].font!==r.font||
    Math.abs(runs[n].size-r.size)>.11||runs[n].script!==r.script||runs[n].color!==r.color||['bold','italic','underline'].some(k=>!!runs[n][k]!==!!r[k])))
    throw Error('Page '+(i+1)+': added character formatting did not round trip.')
   if(paragraphAlignments(f).some((a,n)=>f.text.split('\n')[n]&&paragraphAlignments(actual)[n]!==a))
    throw Error('Page '+(i+1)+': added paragraph alignment did not round trip.')
  }
  p.margins=wanted.pages[i].margins
 }
 if(comparable(next,true)!==comparable(wanted,true))throw Error('The original page content failed verification after adding text.')
 return PM.restoreUnderlays(result,drawings)
}
async function reviseExisting(file,original,wanted){
 const trial=structuredClone(original),changes=[]
 let fail='Unsupported change to publication structure.'
 const processed=new Set(),tables=new Map()
 for(const [i,p] of trial.pages.entries())for(const [j,f] of p.frames.entries()){
  const after=wanted.pages[i]?.frames[j]
  if(!after)throw Error('Page '+(i+1)+': removing frames is not yet supported.')
  if(f.kind!=='text'||processed.has(f))continue
  processed.add(f)
  if(after.kind==='text'&&after.text!==f.text)PM.convertTelugu(after)
  const to=after.text
  const source={page:i,pages:trial.pages.length,pageWidth:p.w,x:f.x-p.w/2,y:f.y-p.h/2,w:f.w,h:f.h,angle:f.angle}
  const geometry=['x','y','w','h','angle']
  fail='Page '+(i+1)+', frame '+(j+1)+': unsupported edit to an imported frame.'
  if(geometry.some(k=>(f[k]||0)!==(after[k]||0))){
   if(f.cell||f.pasteboard)throw Error(fail)
   for(const k of geometry)if(after[k]!=null&&after[k]!==f[k]){
    const units=k==='angle'?1000:20
    after[k]=Math.round(after[k]*units)/units
   }
   changes.push({f,before:f.text,to:f.text,frame:{...after,text:f.text},geometry:p,source})
   for(const key of geometry)if(after[key]!=null)f[key]=after[key];else delete f[key]
  }
  // Changing the number of paragraphs, formatting runs or indents needs a
  // coordinated update to all six story records. Keep the byte patch path for
  // simple equal-length corrections, including recovered table cells.
  const shapeOfRuns=t=>runsOf(t).map(r=>[r.font,r.size,r.color,!!r.bold,!!r.italic,!!r.underline,r.script,!!r.strike,r.caps||'normal',r.leadPt])
  if(f.leadPt&&after.leadPt&&f.leading===after.leading&&runsOf(after).every(r=>r.leadPt===after.leadPt)){
   after.leading=after.leadPt/after.size
   clearRunLeading(after)
  }
  const leadingEdited=!!f.autoLeading!==!!after.autoLeading||f.leading!==after.leading||!!f.fixedLeading&&f.size!==after.size||!!f.leadPt&&!after.leadPt
  if(leadingEdited&&after.leadPt)clearRunLeading(after)
  const indents=['leftIndent','firstLine','rightIndent']
  const breaks=t=>t.split('\n').map(s=>s.length)
  // The editor merges adjacent identical runs during typing. Compare
  // against that same normalization before rebuilding native paragraphs.
  const prior={...f}
  if(f.text!==to&&f.text.length===to?.length)updateStoryText(prior,to)
  const currentRuns=runsOf(after)
  const runsChanged=JSON.stringify(shapeOfRuns(prior))!==JSON.stringify(shapeOfRuns(after))||
   (f.text.length===to?.length&&runsOf(prior).some((r,n)=>r.text.length!==currentRuns[n]?.text.length))
  const paragraphEdit=f.text.includes('\n')||to?.includes('\n')
  const alignmentEdited=paragraphAlignments(f).join()!==paragraphAlignments(after).join()
  // A byte insertion exactly between runs may belong to either side.
  // Preserve the user's actual run boundaries instead of guessing from length.
  const rebuild=leadingEdited||indents.some(k=>(f[k]||0)!==(after[k]||0))||runsChanged||
    (currentRuns.length>1&&f.text.length!==to?.length)||
    (paragraphEdit&&JSON.stringify(breaks(f.text))!==JSON.stringify(breaks(to||'')))||
    (alignmentEdited&&f.text!==to)
  if(f.tableSource&&f.text!==to){
   const t=f.tableSource,key=[i,t.x,t.y,t.w,t.h].join('/')
   if(!to||/[\t\n]/.test(to)||alignmentEdited||after.kind!=='text')throw Error(fail)
   if(!tables.has(key)){
    const change={before:t.text,frame:{...f,text:t.text},source:{...source,x:t.x-p.w/2,y:t.y-p.h/2,w:t.w,h:t.h},cells:[]}
    tables.set(key,change);changes.push(change)
   }
   const c=tables.get(key)
   if(c.before!==t.text||t.text.slice(t.start,t.start+f.text.length)!==f.text)throw Error(fail)
   c.cells.push({start:t.start,end:t.start+f.text.length,to})
   putRuns(f,runsOf(after))
   continue
  }
  if(rebuild&&!f.cell&&!f.pasteboard&&to&&after.kind==='text'){
   if(leadingEdited){
    if(after.autoLeading){
     delete f.fixedLeading
     f.autoLeading=true
     f.leading=after.leading
    }else{
     delete f.autoLeading
     f.size=after.size
     f.leading=after.leading=Math.round(after.size*after.leading*10)/10/after.size
     f.fixedLeading=after.fixedLeading=true
    }
   }
   changes.push({f,before:f.text,to,frame:after,source,rebuild:true,leadingEdited})
   putRuns(f,runsOf(after))
   f.lineAlign=paragraphAlignments(after)
   for(const k of indents){
    if(!after[k]){delete f[k];delete after[k]}
    else f[k]=after[k]=Math.round(after[k]*20)/20
   }
   continue
  }
  if(f.text===to){
   const frame=wanted.pages[i].frames[j]
   if(paragraphAlignments(f).join()!==paragraphAlignments(frame).join()){
    if(f.cell||!f.text)throw Error(fail)
    changes.push({f,before:f.text,to,frame,alignOnly:true,source})
    f.lineAlign=paragraphAlignments(frame)
   }
   continue
  }
  if(!to||f.cell&&f.text.length!==to.length)throw Error(fail)
  const before=f.text
  if(before.length===to.length)for(let k=0;k<to.length;k++){
   if(before[k]!==to[k]&&(pmdByte(before[k])<32||pmdByte(to[k])<32))throw Error(fail)
  }
  changes.push({f,before,to,frame:after,source})
  if(before.length===to.length)updateStoryText(f,to)
  else{f.text=to;if(wanted.pages[i].frames[j].runs)f.runs=structuredClone(wanted.pages[i].frames[j].runs);else delete f.runs}
 }
 for(const c of tables.values()){
  let end=c.before.length
  for(const edit of c.cells.sort((a,b)=>b.start-a.start)){
   if(edit.end>end)throw Error('Overlapping table cells')
   c.frame.text=c.frame.text.slice(0,edit.start)+edit.to+c.frame.text.slice(edit.end)
   end=edit.start
  }
  c.to=c.frame.text
 }
 const alignment=tables.size>0||changes.some(c=>c.rebuild||c.alignOnly||c.before.length!==c.to.length)
 if(comparable(trial,alignment)!==comparable(wanted,alignment)){
  for(const [i,p] of trial.pages.entries())for(const [j,f] of p.frames.entries()){
   const other=wanted.pages[i]?.frames[j]
   const normalized=a=>JSON.parse(comparable({pages:[{frames:[a]}]},alignment)).pages[0].frames[0]
   const a=normalized(f),b=normalized(other)
   const keys=Object.keys({...a,...b}).filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]))
   if(keys.length)throw Error('Page '+(i+1)+', frame '+(j+1)+': cannot preserve '+keys.join(', ')+'. Undo this change and try again.')
  }
  throw Error('Adding pages or frames or changing the page layout is not supported for this imported PMD.')
 }
 const bytes=new Uint8Array(await file.arrayBuffer())
 if(!changes.length)return bytes
 if(changes.length>24||alignment||changes.some(c=>c.geometry||c.before.length!==c.to.length||c.before.length<4)){
  const result=PM.revise(bytes,changes)
  const check=await readPublication(new File([result],wanted.name+'.pmd'))
  // The importer estimates margins from the first wide frame. A movement
  // can change the estimate even though the native guide records are untouched.
  for(const c of changes)if(c.geometry){
   const i=trial.pages.indexOf(c.geometry)
   if(i<0||!check.next.pages[i])throw Error('Missing page after frame transformation.')
   check.next.pages[i].margins=wanted.pages[i].margins
   const j=c.geometry.frames.indexOf(c.f),frame=check.next.pages[i].frames[j]
   if(!frame||Math.abs((frame.angle||0)-(c.frame.angle||0))>.0011)throw Error('Rotation changed during save.')
   // Compare before rounding. PMD coordinates are stored in 1/20 point units.
   for(const k of ['x','y','w','h']){
    if(Math.abs(frame[k]-c.frame[k])>.06)throw Error('Frame bounds changed during save.')
    // Keep the representable value for the second verification after
    // appending more frames. 'wanted' is a private save snapshot.
    wanted.pages[i].frames[j][k]=frame[k]
   }
  }
  if(comparable(check.next,alignment)!==comparable(wanted,alignment))throw Error('The revised PMD did not pass verification. The file was left unchanged.')
  return result
 }
 const expected=structuredClone(original)
 for(const {before,to,f} of changes){
  const pattern=Uint8Array.from(before,pmdByte),replacement=Uint8Array.from(to,pmdByte)
  const p=trial.pages.findIndex(p=>p.frames.includes(f))
  updateStoryText(expected.pages[p].frames[trial.pages[p].frames.indexOf(f)],to)
  // A compound file may split a story across non-contiguous sectors.
  // Restrict writes to changed bytes and verify the complete parsed publication.
  const first=pattern.findIndex((b,k)=>b!==replacement[k])
  const last=pattern.findLastIndex((b,k)=>b!==replacement[k])
  if(first<0)throw Error(fail)
  let valid=false,attempts=0
  const tried=new Set(),expectedData=comparable(expected)
  for(const radius of [pattern.length,24,8,3]){
   const lo=Math.max(0,first-radius),hi=Math.min(pattern.length,last+radius+1)
   const context=pattern.subarray(lo,hi)
   for(let at=bytes.indexOf(context[0]);at!==-1;at=bytes.indexOf(context[0],at+1)){
    if(!context.every((b,k)=>bytes[at+k]===b))continue
    const offset=at+first-lo
    if(tried.has(offset))continue
    tried.add(offset)
    if(++attempts>8)break
    bytes.set(replacement.subarray(first,last+1),offset)
    try{
     const parsed=await readPublication(new File([bytes],wanted.name+'.pmd'))
     if(comparable(parsed.next)===expectedData){valid=true;break}
    }catch{}
    bytes.set(pattern.subarray(first,last+1),offset)
   }
   if(valid||attempts>8)break
  }
  if(!valid)throw Error('Could not verify the corrected PMD. No file was changed.')
 }
 return bytes
}
function updateStoryText(f,text){
 let pos=0
 const runs=runsOf(f).map((r,i,all)=>{
  const start=pos;pos+=r.text.length
  return {...r,text:text.slice(start,i===all.length-1?text.length:pos)}
 })
 putRuns(f,runs)
}
let destination,savingPMD=false
function chooseSaveFormat(){return savePmdCopy(true)}
async function savePmdCopy(asNew=true){
 if(savingPMD)return
 const issue=refreshTotals(null,true)
 if(issue&&!confirm(issue+'. Save with the existing figures anyway?'))return
 const owner=doc,copy=JSON.stringify(doc),target=destination
 savingPMD=true
 try{
  note('Checking PMD…')
  const bytes=await checkedPMD(!!sourcePMD)
  if(owner!==doc||copy!==JSON.stringify(doc))throw Error('Publication changed while checking. Save again.')
  let name=doc.name+'.pmd',next=target,linkWarning
  if(window.aksharaDesktop){
   const headers=asNew||target==null?{}:{'X-Destination':String(target)}
   if(sourcePMD?.newCopy)headers['X-New-Copy']='1'
   const response=await fetch('/save-pmd',{method:'POST',headers,body:bytes})
   if(response.status===204)return note('Save canceled')
   if(!response.ok)throw Error(await response.text())
   next=response.headers.get('X-Destination')??target
   linkWarning=await saveTableLinks(JSON.parse(copy),response.headers.get('X-Table-Key'),bytes)
   name=await response.text()
  }else{
   const link=el('a','');link.download=name
   link.href=URL.createObjectURL(new Blob([bytes]));link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),15000)
  }
  if(owner===doc){
   destination=next;lastSaved=JSON.parse(copy);savedOwner=owner
   if(sourcePMD&&next!=null)delete sourcePMD.newCopy
   if(copy===JSON.stringify(doc)){
    doc.name=lastSaved.name=name.replace(/\.pmd$/i,'')
    if(sourcePMD)sourcePMD.original.name=doc.name
    $('title').value=doc.name;dirty=false;paintTabs()
   }
  }
  note((window.aksharaDesktop?'Saved ':'Download requested · ')+name+(linkWarning?' · '+linkWarning:''))
 }catch(e){dialog('Save as PMD',e.message)}
 finally{savingPMD=false}
}
