'use strict'
const $=id=>document.getElementById(id)
const el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls})
const note=s=>$('status').textContent=s
const blank=(w=595,h=842,margins)=>({w,h,frames:[],margins:margins&&{...margins}})
function frame(kind,x,y,w,h,text='',size=22,color='#173f3b'){
 return {kind,x,y,w,h,text,size,color,font:kind==='text'?'Noto Serif Telugu':undefined,leading:1.4}
}
const demo=blank()
demo.frames=[
 frame('box',0,0,595,842,'',0,'#fff7e7'),
 frame('text',43,40,510,40,'A K S H A R A     /     సాహిత్య పత్రిక                              01     •     2026',13),
 frame('box',43,79,509,1,'',0),
 {...frame('text',20,116,555,132,'గోదావరి',88),align:'center',bold:true},
 {...frame('text',20,250,555,44,'G O D A V A R I    /    A   R I V E R   J O U R N A L',14),align:'center',font:'Georgia'},
 frame('circle',200,346,195,195,'',0,'#ec7845'),
 frame('circle',-240,472,890,540,'',0,'#d3a264'),
 frame('circle',15,502,950,450,'',0,'#52887b'),
 frame('circle',-275,557,1060,550,'',0,'#153e3b'),
 frame('text',45,692,500,65,'నది చెప్పిన కథలు',34,'#fff7e7'),
 frame('text',47,761,495,48,'Stories from the riverbanks     /     తెలుగు   •   English',15,'#fff7e7')]
let doc={name:'Untitled',pages:[blank()]}, index=0, sel=-1, scale=1, guide=true
const page=()=>doc.pages[index], current=()=>page().frames[sel]
let past=[],future=[],lastEdit=0,dirty=false
window.onbeforeunload=e=>{if(unsavedTabs()){e.preventDefault();e.returnValue=true}}
function remember(typing=false){
 dirty=true
 const now=Date.now()
 if(!typing || now-lastEdit>750){
  const copy=structuredClone(doc)
  doc.pages.forEach((p,i)=>p.frames.forEach((f,j)=>{
   for(const cache of [savedComposition,cellMetrics]){
    if(cache.has(f))cache.set(copy.pages[i].frames[j],cache.get(f))
   }
  }))
  past.push([copy,index,sel]);if(past.length>45)past.shift()
 }
 lastEdit=typing?now:0; future=[]
}
function historyStep(from,to){
 if(!from.length)return
 dirty=true
 to.push([doc,index,sel]);[doc,index,sel]=from.pop();lastEdit=0;render()
}
$('undo').onclick=()=>historyStep(past,future)
$('redo').onclick=()=>historyStep(future,past)
function outlineShape(kind,x,y,w,h){
 return {...frame(kind,x,y,w,h,'',0,'#000000'),fill:'transparent',stroke:'#000000',strokeWidth:1}
}
function lineEnds(f){
 const a=(f.angle||0)*Math.PI/180
 return [{x:f.x,y:f.y},{x:f.x+f.w*Math.cos(a),y:f.y+f.w*Math.sin(a)}]
}
function segment(a,b){
 const dx=b.x-a.x,dy=b.y-a.y
 return {x:a.x,y:a.y,w:Math.hypot(dx,dy),angle:Math.atan2(dy,dx)*180/Math.PI}
}
function resizeEllipse(f,start,side,dx,dy,uniform){
 const theta=(start.angle||0)*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
 const horizontal=side==='e'||side==='w',sign=side==='w'||side==='n'?-1:1
 const size=horizontal?start.w:start.h
 const delta=Math.max(1-size,sign*(horizontal?dx*c+dy*s:dy*c-dx*s))
 const shift=sign*delta/2
 f.w=uniform||horizontal?size+delta:start.w
 f.h=uniform||!horizontal?size+delta:start.h
 f.x=start.x+(start.w-f.w)/2+shift*(horizontal?c:-s)
 f.y=start.y+(start.h-f.h)/2+shift*(horizontal?s:c)
}
function position(node,f){
 Object.assign(node.style,{left:f.x+'px',top:(f.kind==='line'?f.y-f.h/2:f.y)+'px',width:f.w+'px',height:f.h+'px'})
}
// Keep user-selected originals in memory, separate from the PMD preview.
const linkedOriginals=new WeakMap()
function linkedSource(f){
 if(!f.linkName)return
 const native=sourcePMD?.pictures?.get(f.pictureId)
 return linkedOriginals.get(f)||(native?.src===f.src?native.original:null)
}
async function matchLinkedImage(f,bytes,automatic=false){
 if(bytes.length!==f.linkSize)throw Error('Original file size differs')
 const src=await PM.tiffPreview(bytes)
 const image=new Image();image.src=src;await image.decode()
 if(image.naturalWidth!==f.linkWidth||image.naturalHeight!==f.linkHeight)
  throw Error('The picture dimensions differ from the linked original.')
 if(automatic){
  // Reject same-name, same-size replacements that disagree with the PMD preview.
  const preview=new Image();preview.src=f.src;await preview.decode()
  const canvas=document.createElement('canvas');canvas.width=canvas.height=24
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const sample=img=>{ctx.drawImage(img,0,0,24,24);return ctx.getImageData(0,0,24,24).data}
  const a=sample(image),b=sample(preview)
  if(a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)>24*24*3*12)throw Error('Picture does not match the linked preview')
 }
 return src
}
async function resolveLinkedPictures(origin,publication,token){
 if(!window.aksharaDesktop||token==null||!origin?.pictures)return
 let budget=64*1024*1024,attempts=0
 for(const p of publication.pages)for(const f of p.frames){
  if(!f.linkName)continue
  const native=origin.pictures.get(f.pictureId)
  if(!native||native.original||f.linkSize>budget||attempts>=128)continue
  budget-=f.linkSize;attempts++
  try{
   const response=await fetch('/linked-tiff',{method:'POST',headers:{'X-Destination':String(token)},body:JSON.stringify([f.linkName,f.linkSize])})
   if(response.status!==200)continue
   native.original=await matchLinkedImage(f,new Uint8Array(await response.arrayBuffer()),true)
   linkedOriginals.set(f,native.original)
  }catch{ /* Keep the embedded preview and manual Locate action. */ }
 }
}
function spreadArtwork(p){
 const other=doc.pages[p.spreadWith]
 if(!other||doc.pages[other.spreadWith]!==p)return []
 const offset=p.spreadWith>other.spreadWith?p.w:-other.w
 return other.frames.flatMap((f,i)=>{
  if(f.kind==='text'||f.pasteboard)return []
  const b=objectBounds(f)
  return b.x+offset< p.w&&b.x+b.w+offset>0?[{...f,x:f.x+offset,spreadIndex:i}]:[]
 })
}
function draw(p,interactive=false,isMaster=false){
 const root=el('div','page')
 if(interactive)root.classList.add('working')
 root.style.width=p.w+'px';root.style.height=p.h+'px'
 if(p.master&&!isMaster&&(!interactive||view.masters))drawMaster(root,p)
 const background=p.frames.some(f=>f.backgroundId!=null&&!f.pasteboard)
 if(interactive&&p.boardArt&&!p.frames.some(f=>f.backgroundId!=null&&f.pasteboard)){
  const img=el('img','boardArt')
  const expanded=p.boardArt.replace(/viewBox="[^"]*"/,'viewBox="'+[-3*p.w,-3*p.h,7*p.w,7*p.h].join(' ')+'"')
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(expanded)
  Object.assign(img.style,{position:'absolute',width:'700%',height:'700%',left:'-300%',top:'-300%',pointerEvents:'none'})
  root.append(img)
 }
 if(p.remainingArt||p.art&&!background){
  const img=el('img','')
  // Expand the SVG viewport together with its image so off-sheet paths
  // stay at the same scale and origin. Printing still clips to the sheet.
  let art=p.remainingArt||p.art
  if(p.tablePaint){
   const xml=new DOMParser().parseFromString(art,'image/svg+xml')
   const rect=xml.querySelector('[data-table-border]')
   if(rect){
    rect.style.fill=p.tablePaint
    rect.style.fillOpacity=p.tablePaint==='none'?'0':'1'
    art=new XMLSerializer().serializeToString(xml)
   }
  }
  if(interactive){
   art=art.replace(/viewBox="[^"]*"/,'viewBox="'+[-p.w,-p.h,3*p.w,3*p.h].join(' ')+'"')
   Object.assign(img.style,{width:'300%',height:'300%',left:'-100%',top:'-100%'})
  }
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(art);img.style.position='absolute';root.append(img)
 }
 const editArt=interactive&&view.editArt&&p.frames.some(f=>f.kind!=='text')
 if(editArt)root.classList.add('backgroundEdit')
 let foreground
 p.frames.concat(spreadArtwork(p)).forEach((f,i)=>{
  if((f.pasteboard||f.nonprinting||hiddenLayer(f))&&!interactive)return
  const node=el('div','frame'),body=el('div','body')
  position(node,f);root.insertBefore(node,f.behindText?foreground||null:null);node.append(body)
  if(!f.behindText&&!foreground)foreground=node
  if(f.angle)node.style.transform='rotate('+f.angle+'deg)'
  if(f.shape==='circle')body.style.borderRadius='50%'
  if(f.shape==='polygon')body.style.clipPath='polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)'
  if(f.kind==='text'){
   if(f.imported)body.classList.add('importedStory')
   paintStory(body,f,p);body.dir=f.direction||'auto'
   body.style.textAlign=f.align||'start'
   if(interactive){
    bindText(body,f,i)
   }
  }else if(f.kind==='image'){
   if(f.src){
    const img=el('img','');img.src=linkedSource(f)||f.src;img.draggable=false;body.append(img)
    if(f.pictureId)img.style.objectFit='fill'
    if(f.crop)cropImage(img,f)
   }else if(interactive)body.classList.add('placeholder')
  }else{
   if(f.kind!=='line')body.style.backgroundColor=f.color
   if(f.kind==='polygon')body.style.clipPath='polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)'
   if(f.kind==='line'){
    node.classList.add('segment')
    node.style.transformOrigin='left center'
    node.style.setProperty('--pen',(f.strokeWidth??f.h)+'px')
   }
   if(f.kind==='circle')body.style.borderRadius='50%'
  }
  framePaint(node,body,f.backgroundId!=null&&f.kind==='box'&&p.tablePaint?{...f,fill:p.tablePaint==='none'?'transparent':p.tablePaint}:f,interactive);decorateFrame(node,body,f)
  if(f.spreadIndex!=null){
   node.classList.add('spreadContinuation')
   if(interactive){
    node.title='Select on facing page'
    node.onpointerdown=e=>{
     e.stopPropagation();go(p.spreadWith);setTool('pointer');pickFrame(f.spreadIndex,false)
    }
   }
   return
  }
  if(interactive){
   if(f.nonprinting&&!view.nonprinting||hiddenLayer(f))node.hidden=true
   if(editArt&&f.kind!=='text')node.classList.add('artTarget')
   node.dataset.i=i
   if(f.kind==='text')node.ondblclick=()=>{setTool('text');body.focus()}
   if(f.kind==='image')node.ondblclick=()=>$('photo').click()
   node.onpointerdown=e=>{
    if(e.button!==0)return
    const grip=e.target.dataset.grip
    if(grip)pickFrame(i,false)
    else if(tool==='pointer'){
     if(!e.shiftKey&&selectedFrames().includes(f)&&picked.has(f))select(i)
     else pickFrame(i,e.shiftKey)
     if(e.shiftKey){e.preventDefault();return}
    }else select(i)
    if(f.kind==='text' && body.contains(e.target) && tool==='text')return
    if(selectedFrames().some(item=>item.locked))return note('Position locked')
    if(tool==='pointer'){document.activeElement.blur();selectionState=null}
    e.preventDefault();node.setPointerCapture(e.pointerId)
    const resize=e.target.className==='resize',start={...f}
    const members=selectedFrames().map(item=>({item,start:{...item},node:root.querySelector('[data-i="'+p.frames.indexOf(item)+'"]')}))
    const rect=node.getBoundingClientRect()
    const angle=ev=>Math.atan2(ev.clientY-rect.top-rect.height/2,ev.clientX-rect.left-rect.width/2)
    // Keep the selection under the pointer when the viewport scrolls.
    const viewport=$('desk'),scrollX=viewport.scrollLeft,scrollY=viewport.scrollTop
    let moved=false,scrollTick=0
    const move=m=>{
     if(!m.buttons)return
     if(!moved){remember();moved=true}
     let dx=Math.round((m.clientX-e.clientX+viewport.scrollLeft-scrollX)*20/scale)/20
     let dy=Math.round((m.clientY-e.clientY+viewport.scrollTop-scrollY)*20/scale)/20
     if(grip){
      if(f.kind==='line'){
       const ends=lineEnds(start),which=Number(grip)
       const point={x:ends[which].x+dx,y:ends[which].y+dy}
       ends[which]=lineTarget(point,m,ends[1-which],f)
       const updated=segment(...ends)
       if(updated.w<.1)return
       Object.assign(f,updated)
       node.style.transform='rotate('+f.angle+'deg)'
       lineReadout(f)
      }else resizeEllipse(f,start,grip,dx,dy,m.shiftKey)
      position(node,f);controls();return
     }
     if(tool==='pointer'){
      dx=snapDelta(start,dx,'x',resize)
      dy=snapDelta(start,dy,'y',resize)
     }
     if(tool==='rotate'){
      const degrees=Math.round((start.angle||0)+(angle(m)-angle(e))*180/Math.PI)
      f.angle=((degrees+540)%360+360)%360-180
      if(f.kind==='line'){
       const [a,b]=lineEnds(start),end=lineEnds(f)[1]
       f.x=(a.x+b.x-end.x+f.x)/2
       f.y=(a.y+b.y-end.y+f.y)/2
      }
      node.style.transform='rotate('+f.angle+'deg)'
     }else if(tool==='crop'&&f.kind==='image'&&f.src){
      f.crop={x:(start.crop?.x||0)+dx,y:(start.crop?.y||0)+dy}
      cropImage(body.firstChild,f)
     }else if(resize){f.w=Math.max(1,start.w+dx);f.h=Math.max(1,start.h+dy)}
     else{f.x=start.x+dx;f.y=start.y+dy}
     if(tool==='pointer')for(const member of members){
      if(member.item===f)continue
      const {item,start:old,node:other}=member
      if(resize){
       const sx=f.w/start.w,sy=f.h/start.h
       Object.assign(item,{x:f.x+(old.x-f.x)*sx,y:f.y+(old.y-f.y)*sy,w:old.w*sx,h:old.h*sy})
      }else{item.x=old.x+dx;item.y=old.y+dy}
      position(other,item)
     }
     position(node,f);controls()
     if(members.length>1){selectionOutline(members.map(t=>t.item));$('type').textContent=members.length+' objects selected'}
    }
    node.onpointermove=m=>{
     cancelAnimationFrame(scrollTick)
     move(m)
     if(!m.buttons||tool!=='pointer'||resize||grip)return
     const r=viewport.getBoundingClientRect()
     const speed=(v,lo,hi)=>Math.max(-18,Math.min(18,Math.min(0,v-lo-24)+Math.max(0,v-hi+24)))
     const dx=speed(m.clientX,r.left,r.right),dy=speed(m.clientY,r.top,r.bottom)
     function pan(){
      if(!node.isConnected||!node.hasPointerCapture(e.pointerId))return
      const x=viewport.scrollLeft,y=viewport.scrollTop
      viewport.scrollBy(dx,dy)
      if(x===viewport.scrollLeft&&y===viewport.scrollTop)return
      move(m)
      scrollTick=requestAnimationFrame(pan)
     }
     if(dx||dy)scrollTick=requestAnimationFrame(pan)
    }
    node.onlostpointercapture=()=>{
     cancelAnimationFrame(scrollTick);node.onpointermove=null
     if(grip)cancelSegment()
     if(moved){finishFrameMove(members.map(t=>t.item));markGroup()}
    }
   }
  }
 })
 if(interactive)root.onpointerdown=e=>{if(e.target===root||e.target.tagName==='IMG'&&e.target.parentNode===root)select(-1)}
 return root
}
function select(i){
 if(i<0||tool!=='pointer'||pickedPage!==page()||!picked.has(page().frames[i]))picked.clear()
 if(i!==sel){lastEdit=0;selectionState=null}
 sel=i
 for(const n of $('sheet').querySelectorAll('.frame')){
  const active=Number(n.dataset.i)===i
  n.classList.toggle('selected',active)
  if(active&&!n.querySelector('.handle,.edgeGrip')){
   const f=current()
   const del=el('button','deleteFrame')
   del.type='button';del.title='Delete selected frame';del.textContent='×'
   del.onpointerdown=e=>{e.stopPropagation();e.preventDefault()}
   del.onclick=e=>{e.stopPropagation();$('remove').click()}
   n.append(del)
   if(f.kind==='line'||f.kind==='circle'){
    for(const side of f.kind==='line'?['0','1']:['n','e','s','w']){
     const grip=el('div','edgeGrip')
     grip.dataset.grip=side
     grip.title=f.kind==='line'?'Drag endpoint · Shift for 45° · Alt bypasses snapping':'Drag to resize · Shift for a circle'
     n.append(grip)
    }
    continue
   }
   const move=el('div','handle');move.textContent='✥';move.title='Drag to move'
   n.append(move,el('div','resize'))
  }else if(!active)n.querySelectorAll('.handle,.resize,.deleteFrame,.edgeGrip').forEach(h=>h.remove())
 }
 controls();markGroup();rulerMarks()
}
function controls(){
 const f=current()
 $('properties').disabled=!f
 $('linkFrame').disabled=f?.kind!=='text'||!!f.cell
 for(const n of $('controlBar').querySelectorAll('input,button,select'))n.disabled=n.id!=='grip'&&(!f||(!n.closest('#geometry')&&f.kind!=='text'))
 $('inputStatus').textContent=''
 $('barAngle').value=f?.angle||0
 $('barTrack').value=f?.tracking||0;$('barRise').value=f?.rise||0
 $('barScale').value=f?.horizontalScale||100
 $('barLeading').title=f?.autoLeading?'Automatic leading · '+Math.round(f.leading*100)+'%':'Leading in points'
 $('barLeading').value=f?.leadPt??(f?.size?+(f.size*(f.leading||1.4)).toFixed(2):'')
 $('barFont').value=f?.font||'';$('barSize').value=f?.size||''
 $('type').textContent=f?f.kind+' frame · pt'+(f.chain?' · Linked '+(f.order+1):''):'Select a frame'
 $('typography').hidden=f?.kind!=='text'
 $('scaleInfo').textContent=f?.fitRatio?'PMD text fitted to '+Math.round(f.fitRatio*100)+'%':''
 if(!f){$('x').value=$('y').value='';return}
 if(f.kind==='text'&&anu.fonts.has(f.font))syncAnuFont(f.font)
 for(const k of ['x','y','w','h','font','size','leading','align','direction','color']){
  $(k).value=f[k]??({leading:1.4,align:'left',direction:'auto',color:'#000000'}[k]||'')
 }
 for(const id of ['super','sub'])$(id).classList.toggle('on',f.script===id)
 for(const k of ['bold','italic','underline'])$(k).classList.toggle('on',!!f[k])
}
function thumbs(){
 if($('jumpPage'))$('jumpPage').textContent='Go to '+(index+1)+' / '+doc.pages.length+' ▾'
 if(!doc.pages.length)return
 $('pages').replaceChildren()
 doc.pages.forEach((p,i)=>{
  const btn=el('button',index===i?'on':''), wrap=el('div','thumb'),small=draw(p)
  const ratio=Math.min(86/p.w,125/p.h)
  small.style.transform='scale('+ratio+')';wrap.style.width=p.w*ratio+'px';wrap.style.height=p.h*ratio+'px'
  wrap.append(small);btn.append(wrap,String(i+1))
  if(p.emptyImport&&!p.frames.some(f=>!f.pasteboard)&&p.frames.length){
   btn.title='Pasteboard only · '+p.frames.length+' off-page frames'
  }else if(p.emptyImport&&!p.frames.length){
   btn.classList.add('emptyImport');btn.title='No on-page frames detected'
  }
  btn.onclick=()=>{trackVisit(i);index=i;sel=-1;render();note(btn.title||'Page '+(i+1))};$('pages').append(btn)
 })
}
function fit(){
 const p=page(),d=$('desk')
 scale=Number($('zoom').value)||Math.max(.1,Math.min((d.clientWidth-54)/p.w,(d.clientHeight-54)/p.h))
 $('sheet').style.width=p.w*scale+'px';$('sheet').style.height=p.h*scale+'px'
 $('sheet').firstChild.style.transform='scale('+scale+')'
 $('info').textContent=(index+1)+' / '+doc.pages.length+'   ·   '+Math.round(scale*75)+'%'
 layoutBoard()
}
function render(){
 cancelSegment()
 selectionState=null
 refreshSwatches()
 const p=page(),root=draw(p,true)
 $('title').value=doc.name
 $('paper').value=p.w+','+p.h
 if(!$('paper').value)$('paper').value=''
 root.classList.toggle('guided',guide);if(guide)drawGuides(root,p);$('sheet').replaceChildren(root)
 fit();select(sel);thumbs();$('pages').children[index]?.scrollIntoView({block:'nearest',inline:'nearest'})
 if(window.aksharaDesktop)resources.then(()=>window.ipc.postMessage(JSON.stringify({name:doc.name,page:index+1,pages:doc.pages.length,fonts:anu.fonts.size,layouts:Object.keys(anu.keys).length})))
}
window.onresize=fit
$('guides').onclick=()=>{$('guides').classList.toggle('on',guide=!guide);render()}
function change(fn){remember();fn();render()}
for(const k of ['x','y','w','h']){
 const label=el('label',''),input=el('input','');input.type='number';input.step='any';input.id=k;label.append(k.toUpperCase(),input);$('geometry').append(label)
}
for(const k of ['x','y','w','h','font','size','leading','align','direction','color']){
 $(k).onchange=()=>change(()=>{
  if('xywh'.includes(k)&&selectedFrames().some(f=>f.locked))return note('Position locked')
  const v=$(k).value
  if(current().kind==='text'&&['font','size','color'].includes(k))return
  if(k==='color'&&current().kind==='line')current().stroke=v
  if(k==='color')delete current().fill
  if(k==='leading')clearRunLeading(current())
  const old=current()[k]
  current()[k]=$(k).type==='number'?Math.max('xy'.includes(k)?-10000:.5,Number(v)):v
  if(k==='x'||k==='y')for(const other of selectedFrames())if(other!==current())other[k]+=current()[k]-old
  if(['x','y','w','h','leading','align','direction'].includes(k))reflowAll()
 })
}

$('title').onchange=()=>change(()=>doc.name=$('title').value)
$('paper').onchange=()=>change(()=>{[page().w,page().h]=$('paper').value.split(',').map(Number)})
$('fresh').onclick=()=>newTab({name:'Untitled',pages:[blank()]})
for(const k of ['plus','copyPage'])$(k).onclick=()=>change(()=>{
 const p=page();doc.pages.splice(++index,0,k==='plus'?blank(p.w,p.h,p.margins):{...structuredClone(p),frames:p.frames.map(separateCopy)});sel=-1
})
$('removePage').onclick=()=>change(()=>{
 for(const frame of page().frames)if(frame.chain)detachFrame(frame)
 if(doc.pages.length===1)doc.pages=[blank()]
 else doc.pages.splice(index,1)
 index=Math.max(index-1,0);sel=-1
})
function add(f){
 if(f.chain)f=separateCopy(f)
 if(f.kind==='text'&&!f.text){
  f.font=fontForKeyboard()
  f.keyboard=$('keys').value
 }
 change(()=>sel=page().frames.push(f)-1)
 if(f.kind==='text'){setTool('text');selectRange($('sheet').querySelector('.selected .body'),0)}
}
$('addText').onclick=()=>{
 const p=page(),m=marginsOf(p)
 add(frame('text',m.left,m.top,p.w-m.left-m.right,Math.min(120,p.h-m.top-m.bottom)))
}
for(const k of ['box','circle'])$(k).onclick=()=>add(outlineShape(k,50,110,160,k==='circle'?160:140))
$('clone').onclick=()=>copyFrames(selectedFrames(),15)
for(const k of ['remove','front','back'])$(k).onclick=()=>arrange(k)
const apple={}
function map(target,keys,chars){[...keys].forEach((k,i)=>target[k]=chars[i])}
map(apple,"qwertyuiop[]asdfghjkl;'zxcvbnm/","అఈఆఇఒఓఎఉఏఊఐఔలతదవం్కరనపసటగడబమయచజ")
map(apple,'WERTIASDFGHJKL:"ZXCVBM?','ఋౠఙఞ/ళథధశ:్ఖఱణఫషఠఘఢభహఛఝ')
Object.assign(apple,{Q:'క్ష్మి',Y:'క్ష',U:'శ్రీ',O:'స్త్ర',P:'ష్ట్ర',N:'క్ష్మీ','\\':'ః','|':'ఁ','%':'్ర','{':'క్ష్మ','}':'!','<':';','>':'?'})
const signs=Object.fromEntries([...'అఆఇఈఉఊఋౠఎఏఐఒఓఔ'].map((k,i)=>[k,['',...'ాిీుూృౄెేైొోౌ'][i]]))
const keyboards={apple}
const baseKeys="1234567890-=[];',./"+String.fromCharCode(96,92)
const shifts="!@#$%^&*()_+{}:\"<>?~|"
for(const [code,values] of Object.entries(layouts)){
 const id=code==='tel'?'doe':code
 if(id!=='doe')$('keys').append(new Option(languages[code]+' · Basic',id))
 const table=keyboards[id]={}
 for(const [combo,value] of Object.entries(values)){
  const key=combo.at(-1)
  const shifted=shifts[baseKeys.indexOf(key)]||key.toUpperCase()
  table[(combo.includes('RALT')?'alt:':'')+(combo.includes('SHIFT')?shifted:key)]=value
 }
}
$('chart').onclick=()=>{
 const t=$('table'),layout=keyboards[$('keys').value]
 t.replaceChildren()
 if(legacyMode())legacyChart(t)
 else if(!layout)t.textContent='Choose a Telugu layout or use the keyboard installed in Windows (Win + Space).'
 else{
  t.append('Key · Normal · Shift')
  for(const row of ["1234567890-=","qwertyuiop[]","asdfghjkl;'","zxcvbnm,./"]){
   const line=el('div','')
   for(const k of row){
    const shift=shifts[baseKeys.indexOf(k)]||k.toUpperCase()
    const key=el('kbd','');key.style.whiteSpace='pre'
    key.textContent=k+'\n'+(layout[k]||k)+'\n'+(layout[shift]||shift);line.append(key)
   }
   t.append(line)
  }
  if(['doe','apple'].includes($('keys').value))t.append('తెలుగు   →   '+(layout===apple?'s u a i x i':'l z n g i g')+'     ·     Unicode layout, Anu 6 parity unverified')
 }
 $('help').showModal()
}
function pick(accept,fn){
 const input=$('file');input.accept=accept;input.value=''
 input.onchange=async()=>{
  try{if(input.files.length)await fn(input.files[0])}
  catch(e){note('Open failed');alert(e.message)}
 }
 input.click()
}
function url(file){
 return new Promise((resolve,reject)=>{
  const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)
 })
}
$('photo').onclick=()=>pick('image/png,image/jpeg,image/webp,image/tiff,.tif,.tiff',async f=>{
 let src
 if(/\.tiff?$/i.test(f.name)||f.type==='image/tiff'){
  if(f.size>8*1024*1024)throw Error('Select a TIFF of 8 MB or less.')
  src=await PM.tiffPreview(new Uint8Array(await f.arrayBuffer()))
 }else src=await url(f)
 if(!/^data:image\/(png|jpeg|webp);/.test(src))throw Error('Select PNG, JPEG, WebP or TIFF.')
 if(current()?.kind==='image'&&current().shape)change(()=>{current().src=src;current().fileName=f.name;delete current().crop})
 else add({...frame('image',40,70,300,250),fileName:f.name,src})
})
$('loadFont').onclick=()=>pick('.ttf,.otf,.woff,.woff2',async f=>{
 const name=f.name.replace(/\.[^.]+$/,'')
 const face=await new FontFace(name,await f.arrayBuffer()).load()
 document.fonts.add(face);$('fonts').append(new Option(name))
 if(current()?.kind==='text')formatText('font',name)
 note('Font loaded for this session · Reload it when reopening')
})
async function openNative(url,options){
 try{
  const r=await fetch(url,options)
  if(r.status===204)return
  if(!r.ok)throw Error(await r.text())
  const name=decodeURIComponent(r.headers.get('X-Publication'))
  await openPublication(new File([await r.blob()],name),r.headers.get('X-Destination'),true,r.headers.get('X-Table-Key'))
 }catch(e){dialog('Open publication',e.message)}
}
$('openFile').onclick=()=>window.aksharaDesktop?openNative('/open-pmd',{method:'POST'}):pick('.pmd,.pm6,.p65',openPublication)
async function readPublication(file,recoverCells=true){
 const name=file.name.replace(/\.[^.]+$/,'')
 let next
 if(/\.akshara$/i.test(file.name))next=JSON.parse(await file.text())
 else{
  note('Reading PageMaker publication…')
  let body=file
  if(/\.pmd$/i.test(file.name)){
   try{body=PM.renderSpreads(new Uint8Array(await file.arrayBuffer()))||file}
   catch{ /* Let the native reader try older or multi-stream imports. */ }
  }
  const r=await fetch('/import',{method:'POST',body})
  if(!r.ok)throw Error(await r.text())
  next={name,pages:await r.json()}
  for(const p of next.pages)if(p.art){
   const re=/data:image\/tiff;base64,[A-Za-z0-9+\/=]+/g,parts=[]
   let end=0
   for(const m of p.art.matchAll(re)){
    parts.push(p.art.slice(end,m.index),await PM.decodeRaster(m[0]))
    end=m.index+m[0].length
   }
   if(end)p.art=parts.join('')+p.art.slice(end)
  }
 }
 if(!Array.isArray(next?.pages)||!next.pages.length||!next.pages.every(p=>p&&p.w>0&&p.h>0&&p.w<20000&&p.h<20000&&Array.isArray(p.frames)&&p.frames.every(f=>f&&(!f.src||/^data:image\/(png|jpeg|webp);base64,/.test(f.src)))))throw Error('Invalid publication')
 if(next.masters!==undefined&&(!Array.isArray(next.masters)||!next.masters.every(m=>
  typeof m?.name==='string'&&m.page?.w>0&&m.page.h>0&&Array.isArray(m.page.frames)&&
  m.page.frames.every(f=>f&&(!f.src||/^data:image\/(png|jpeg|webp);base64,/.test(f.src)))
 )))throw Error('Invalid master pages')
 if(/\.pmd$/i.test(file.name))try{PM.readType(new Uint8Array(await file.arrayBuffer()),next)}catch{ /* Import-only layouts retain the renderer's typography. */ }
 const repaired=recoverCells&&next.pages.map(recoverTable).some(Boolean)
 const board=next.pages[0].pasteboard
 if(board){
  delete next.pages[0].pasteboard
  board.frames.forEach((f,j)=>{f.pasteboard=true;f.boardSlot=j})
  for(const p of next.pages){
   p.frames.push(...board.frames)
   if(board.art&&/<(?:svg:)?(?:polygon|polyline|rect|ellipse|path|line|image)\b/.test(board.art))p.boardArt=board.art
  }
 }
 const adapted=prepareLayouts(next)
 const fitted=await fitStories(next,repaired||adapted||!/\.akshara$/i.test(file.name))
 return {next,fitted}
}
async function decodePublication(file,token=null,expand=true){
 // A Windows overwrite invalidates disk-backed File objects in every open tab.
 if(/\.pmd$/i.test(file.name)){
  if(file.size>128*1024*1024)throw Error('PMD files must be 128 MB or smaller')
  file=new File([await file.arrayBuffer()],file.name,{lastModified:file.lastModified})
 }
 const openedFile=file
 let {next,fitted}=await readPublication(file)
 let structure
 if(expand&&/\.pmd$/i.test(file.name)){
  try{structure=PM.relationships(new Uint8Array(await file.arrayBuffer()),next,true)}catch{ /* Preserve unsupported native layouts intact. */ }
  if(structure){
   file=new File([structure.bytes],file.name)
   ;({next,fitted}=await readPublication(file))
  }
 }
 const working=file
 // Only separate recognized native drawings on a private working copy.
 // Keep the rest of the page as its original PageMaker records.
 let split
 if(/\.pmd$/i.test(file.name)){
  try{split=await PM.splitDrawings(new Uint8Array(await file.arrayBuffer()),next.pages)}
  catch{ /* Unsupported layouts retain the complete native artwork. */ }
  if(split){
   const base=new File([split.bytes],file.name)
   const plain=await readPublication(base)
   if(plain.next.pages.length!==next.pages.length)throw Error('Inconsistent drawing page count')
   file=base;next=plain.next;fitted=plain.fitted
  }
 }
 // Keep the source slot through undo/redo, even when adjacent stories match.
 if(/\.pmd$/i.test(file.name))for(const p of next.pages){
  p.frames.forEach((f,j)=>{if(!f.pasteboard)f.sourceSlot=j})
 }
 const origin=/\.pmd$/i.test(file.name)?{file,original:structuredClone(next),native:openedFile}:null
 if(split){
  for(const {i,frame} of split.drawings)next.pages[i].frames.push(frame)
  origin.pictures=split.pictures
  origin.unmodified=working
  origin.snapshot=structuredClone(next)
  PM.restoreSides(new Uint8Array(await openedFile.arrayBuffer()),next.pages)
 }
 if(structure){
  try{structure.apply(next)}catch{return decodePublication(openedFile,token,false)}
  origin.hidden=structure.hidden
  origin.unlinked=working
 }
 await resolveLinkedPictures(origin,next,token)
 if(origin){
  next.pages.forEach((p,i)=>p.nativePage=i)
  let facing=false
  try{facing=PM.facingPages(new Uint8Array(await openedFile.arrayBuffer()))}catch{ /* Older import-only formats. */ }
  if(facing)for(let i=1;i+1<next.pages.length;i+=2){
   next.pages[i].spreadWith=i+1
   next.pages[i+1].spreadWith=i
  }
  if(next.pages.some(p=>p.boardArt||p.tableBounds||p.art&&/<(?:svg:)?(?:line|rect|polygon|ellipse|path|polyline)\b/.test(p.art))){
   try{PM.backgroundFrames(new Uint8Array(await file.arrayBuffer()),next)}catch{ /* Retain SVG on unsupported directories. */ }
  }
  origin.expanded=structuredClone(next)
 }
 return {next,origin,openedFile,fitted}
}
async function openPublication(file,token=null,expand=true,tableKey=null){
 const {next,origin,openedFile,fitted}=await decodePublication(file,token,expand)
 const restored=origin&&await restoreTableLinks(next,tableKey,file)
 newTab(next,true);sourcePMD=origin;destination=token;openedFile.nativeToken=token
 rememberFile(openedFile);lastSaved=structuredClone(next);savedOwner=doc
 dirty=false;paintTabs()
 const empty=doc.pages.flatMap((p,i)=>p.emptyImport&&!p.frames.length?[i+1]:[])
 const boardOnly=doc.pages.flatMap((p,i)=>p.emptyImport&&p.frames.length&&p.frames.every(f=>f.pasteboard)?[i+1]:[])
 const summary=/\.akshara$/i.test(file.name)?'Publication opened':'PMD imported · '+fitted+' frames resized to fit'
 note(summary+(boardOnly.length?' · Pasteboard only '+boardOnly.join(', '):'')+(empty.length?' · Check page and pasteboard '+empty.join(', '):' · Check layout'))
 if(restored){
  if(restored===true){
   const warning=refreshTotals(null,true)
   if(warning&&confirm(warning+'. Recalculate linked amounts and Telugu words now?'))change(()=>refreshTotals())
   note(refreshTotals(null,true)||'Automatic table totals restored')
  }else note(restored)
 }
}
$('save').onclick=()=>savePmdCopy(false)
// Measure the actual print tree. Print styles and page transforms can change
// wrapping relative to the offscreen import probe. Never mutate the publication.
function fitPrintStories(root){
 const previous=root.style.cssText
 root.style.cssText='display:block;position:absolute;visibility:hidden;left:-100000px;top:0'
 try{
  const stories=[...root.querySelectorAll('.importedStory')]
  const over=b=>b.scrollHeight>b.clientHeight+1||b.scrollWidth>b.clientWidth+1
  for(const body of stories){
   if(!body.clientHeight||!body.clientWidth||!over(body))continue
   // Keep the original type size where slightly closer leading is enough.
   const leading=body.style.lineHeight.endsWith('px')?
    parseFloat(body.style.lineHeight)/Math.max(1,parseFloat(getComputedStyle(body).fontSize)):
    parseFloat(body.style.lineHeight)||1.4
   const explicit=body.classList.contains('fixedLeading')
   const min=Math.min(leading,1)
   if(!explicit)body.style.lineHeight=min
   if(!explicit&&!over(body)){
    let lo=min,hi=leading
    for(let i=0;i<8;i++){
     const mid=(lo+hi)/2
     body.style.lineHeight=mid
     if(over(body))hi=mid
     else lo=mid
    }
    body.style.lineHeight=lo
    continue
   }
   if(!explicit)body.style.lineHeight=leading
   const sizes=[body,...body.querySelectorAll('span')].filter(n=>n.style.fontSize.endsWith('px')).map(n=>[n,parseFloat(n.style.fontSize)])
   const heights=explicit?[body,...body.querySelectorAll('span')].filter(n=>n.style.lineHeight.endsWith('px')).map(n=>[n,parseFloat(n.style.lineHeight)]):[]
   const resize=ratio=>{
    for(const [node,size] of sizes)node.style.fontSize=size*ratio+'px'
    for(const [node,height] of heights)node.style.lineHeight=height*ratio+'px'
   }
   let lo=.25,hi=1
   resize(lo)
   if(over(body)){resize(1);continue}
   for(let i=0;i<10;i++){
    const mid=(lo+hi)/2
    resize(mid)
    if(over(body))hi=mid
    else lo=mid
   }
   resize(lo)
  }
 }finally{root.style.cssText=previous}
}
function prepare(){
 let css=''
 $('output').replaceChildren(...doc.pages.map((p,i)=>{
  const wrapper=el('div','printPage')
  wrapper.style.page='p'+i
  const n=draw(p);n.style.transform='scale('+96/72+')'
  Object.assign(wrapper.style,{width:p.w+'pt',height:p.h+'pt',overflow:'hidden'})
  wrapper.append(n)
  css+='@page p'+i+'{size:'+p.w+'pt '+p.h+'pt;margin:0}'
  return wrapper
 }))
 $('printSize').textContent=css
 fitPrintStories($('output'))
}
$('printDoc').onclick=async()=>{
 prepare();await Promise.all(languageJobs.values());await document.fonts.ready
 await Promise.all([...$('output').querySelectorAll('img')].map(i=>i.decode().catch(()=>{})))
 window.print()
}
window.onbeforeprint=()=>{if(!separationActive)prepare()}
window.onafterprint=()=>{separationActive=false;$('output').replaceChildren()}
window.onkeydown=e=>{
 if(!(e.ctrlKey||e.metaKey))return
 if(e.target.matches('input,textarea')&&['z','y'].includes(e.key.toLowerCase()))return
 if(e.shiftKey&&e.key.toLowerCase()==='s'){e.preventDefault();chooseSaveFormat();return}
 const action={s:'save',o:'openFile',z:e.shiftKey?'redo':'undo',y:'redo',p:'printDoc'}[e.key.toLowerCase()]
 if(action){e.preventDefault();$(action).click()}
}
window.addEventListener('DOMContentLoaded',render)
if(window.aksharaDesktop){
 window.addEventListener('DOMContentLoaded',async()=>{
  try{
   await openNative("/startup")
   if(window.initialPage>1&&window.initialPage<=doc.pages.length)go(window.initialPage-1)
  }catch(e){alert('Could not open publication. '+e.message)}
 })
}
