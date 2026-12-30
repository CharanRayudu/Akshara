'use strict'
let picked=new Set(),pickedPage
function siblings(f){
 return f?.group?page().frames.filter(t=>t.group===f.group):f?[f]:[]
}
function selectedFrames(){
 if(tool==='text')return current()?[current()]:[]
 if(pickedPage===page()&&picked.has(current()))return page().frames.filter(f=>picked.has(f))
 return siblings(current())
}
function pickFrame(i,shift){
 const f=page().frames[i]
 if(!shift||pickedPage!==page()||!current())picked.clear()
 else if(!picked.size)for(const item of siblings(current()))picked.add(item)
 pickedPage=page()
 const remove=shift&&picked.has(f)
 for(const item of siblings(f))remove?picked.delete(item):picked.add(item)
 select(remove?page().frames.indexOf([...picked].at(-1)):i)
}
// Page coordinates, independent of zoom and pasteboard scroll position.
function objectBounds(f){
 if(f.kind==='line'){
  const [a,b]=lineEnds(f)
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}
 }
 const angle=(f.angle||0)*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
 const w=c*f.w+s*f.h,h=s*f.w+c*f.h
 return {x:f.x+(f.w-w)/2,y:f.y+(f.h-h)/2,w,h}
}
function selectObjects(rect,extend=false){
 const p=page(),items=new Set(extend?selectedFrames():[])
 for(const f of p.frames){
  if(hiddenLayer(f)||f.nonprinting&&!view.nonprinting)continue
  const b=objectBounds(f)
  if(rect&&(b.x<rect.x||b.y<rect.y||b.x+b.w>rect.x+rect.w||b.y+b.h>rect.y+rect.h))continue
  for(const item of siblings(f))items.add(item)
 }
 pickedPage=p;picked=items
 select(p.frames.indexOf([...items].at(-1)))
}
function selectionOutline(items){
 const root=$('sheet').firstElementChild
 if(!root)return
 let box=root.querySelector('.selectionOutline')
 if(tool!=='pointer'||items.length<2){box?.remove();return}
 if(!box){
  box=el('div','selectionOutline')
  const handle=el('div','moveSelection')
  handle.title='Drag selection';handle.textContent='✥'
  handle.onpointerdown=e=>{
   e.stopPropagation()
   const node=root.querySelector('.frame[data-i="'+sel+'"]')
   if(node)node.onpointerdown(e)
  }
  box.append(handle);root.append(box)
 }
 let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity
 for(const f of items){
  const b=objectBounds(f)
  x=Math.min(x,b.x);y=Math.min(y,b.y)
  right=Math.max(right,b.x+b.w);bottom=Math.max(bottom,b.y+b.h)
 }
 position(box,{x,y,w:right-x,h:bottom-y})
}
function markGroup(){
 const included=new Set(selectedFrames())
 for(const n of $('sheet').querySelectorAll('.frame[data-i]')){
  const f=page().frames[+n.dataset.i]
  n.classList.toggle('coSelected',f!==current()&&included.has(f))
 }
 selectionOutline([...included])
 if(included.size>1)$('type').textContent=included.size+' objects selected'
}
function groupSelection(undo=false){
 const items=selectedFrames()
 if(undo?!items.some(f=>f.group):items.length<2)return note('Use the pointer and Shift-click objects to select a group')
 const id=crypto.randomUUID()
 if(!undo&&new Set(items.map(f=>f.group||f)).size<2)return
 change(()=>{
  for(const f of items){
   if(undo){
    if(f.innerGroups?.length)f.group=f.innerGroups.shift()
    else delete f.group
    if(!f.innerGroups?.length)delete f.innerGroups
   }else{
    if(f.group)f.innerGroups=[f.group,...f.innerGroups||[]]
    f.group=id
   }
  }
 })
}
function remapGroups(c,groups){
 const fresh=id=>{
  if(!groups.has(id))groups.set(id,crypto.randomUUID())
  return groups.get(id)
 }
 if(c.group)c.group=fresh(c.group)
 if(c.innerGroups)c.innerGroups=c.innerGroups.map(fresh)
}
function copyFrames(source,offset){
 const groups=new Map()
 const copies=source.map(f=>{
  const c=separateCopy(f)
  remapGroups(c,groups)
  c.x+=offset;c.y+=offset;return c
 })
 change(()=>{
  sel=page().frames.push(...copies)-copies.length
  pickedPage=page();picked=new Set(copies)
  if(copies.some(c=>c.wrap))reflowAll()
 })
}
function arrange(action){
 const items=selectedFrames(),f=current()
 if(!items.length)return
 change(()=>{
  const frames=page().frames
  if(action==='remove')for(const item of items){
   if(item.chain)detachFrame(item)
   if(item.pasteboard)for(const p of doc.pages)if(p!==page())p.frames=p.frames.filter(f=>f!==item)
  }
  const rest=frames.filter(x=>!items.includes(x))
  const at=action==='front'?rest.length:action==='back'?0:action==='up'?Math.min(rest.length,frames.indexOf(items.at(-1))-items.length+2):Math.max(0,frames.indexOf(items[0])-1)
  if(action==='front'||action==='back')for(const item of items){
   delete item.nativeDepth
   if(action==='back'&&item.kind!=='text')item.behindText=true
   else delete item.behindText
  }
  if(action!=='remove')rest.splice(at,0,...items)
  page().frames=rest;sel=rest.indexOf(f)
  if(items.some(item=>item.wrap))reflowAll()
 })
}
// PageMaker stores custom wrap vertices in points from the top left of
// the rotated bounding box. The vertices already include the clearances.
function contourPoints(f){
 if(f.wrap.points)return f.wrap.points
 const {gap,gaps}=f.wrap,[l,r,t,b]=gaps||[gap,gap,gap,gap]
 const box=objectBounds(f),g=f.mask?{...f.mask.outline,...PM.maskBounds(f)}:f
 const kind=g.shape||g.kind
 const points=kind==='polygon'?polygonPoints(g):kind==='circle'?
  Array.from({length:48},(_,i)=>[50+50*Math.cos(i*Math.PI/24),50+50*Math.sin(i*Math.PI/24)]):
  [[0,0],[100,0],[100,100],[0,100]]
 const a=(g.angle||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
 return points.map(([x,y])=>{
  const u=(x/100-.5)*(g.w+l+r),v=(y/100-.5)*(g.h+t+b)
  return [g.x+g.w/2-box.x+(r-l)/2+u*c-v*s,g.y+g.h/2-box.y+(b-t)/2+u*s+v*c].map(n=>Math.round(n*20)/20)
 })
}
// PM7 wraps on both available sides. Close the blocked side of the
// silhouette at the page edge so the native contour enforces the choice.
function sidedContour(f,page){
 const box=objectBounds(f),{side,mode,gap,gaps}=f.wrap
 const [l,r,t,b]=gaps||[gap,gap,gap,gap]
 const pts=mode==='box'?[[-l,-t],[box.w+r,-t],[box.w+r,box.h+b],[-l,box.h+b]]:contourPoints(f)
 const sign=side==='left'?1:-1
 const levels=[...new Set(pts.map(p=>p[1]))].sort((a,b)=>a-b)
 const round=v=>Math.round(v*20)/20
 // At each vertex height use the extreme intersection on the text
 // side. Include both ends of a horizontal step in a concave outline.
 const out=[]
 for(let i=1;i<levels.length;i++){
  const low=levels[i-1],high=levels[i]
  let best=Infinity,edge
  for(let j=0;j<pts.length;j++){
   const [x,y]=pts[j],[x2,y2]=pts[(j+1)%pts.length]
   if(Math.min(y,y2)>low||Math.max(y,y2)<high)continue
   const at=v=>x+(x2-x)*(v-y)/(y2-y)
   const score=sign*at((low+high)/2)
   if(score<best){best=score;edge=at}
  }
  if(!edge)throw Error('Disconnected wrap contour')
  for(const y of [low,high]){
   const x=round(edge(y))
   if(!out.length||out.at(-1)[0]!==x||out.at(-1)[1]!==y)out.push([x,y])
  }
 }
 const xs=pts.map(([x])=>x+box.x)
 const xmin=Math.min(...xs),xmax=Math.max(...xs)
 const columns=page.frames.filter(t=>t.kind==='text'&&!t.cell&&!t.pasteboard).map(objectBounds)
  .filter(t=>t.x<xmax&&t.x+t.w>xmin&&t.y<box.y+levels.at(-1)&&t.y+t.h>box.y+levels[0])
 // Keep the artificial closing edge out of unrelated adjacent columns.
 const edge=columns.length?(side==='left'?Math.max(...columns.map(t=>t.x+t.w)):Math.min(...columns.map(t=>t.x))):
  side==='left'?page.w:0
 const far=round(sign*Math.max(sign*(edge-box.x),...pts.map(([x])=>sign*x+.05)))
 if(!out.length||out.length>510||Math.abs(far)>1638.35)throw Error('Side wrap exceeds PageMaker contour limits')
 const result=[...out,[far,levels.at(-1)],[far,levels[0]]]
 // Native wrap paths wind clockwise in page coordinates.
 return sign>0?result.reverse():result
}
function wrapDialog(){
 const f=current()
 if(!f||f.kind==='text')return note('Select a graphic to wrap text around it')
 const edges=['Left','Right','Top','Bottom']
 const form=settingsForm('Text Wrap',`
 <label>Boundary<select name="mode"><option value="off">None</option><option value="box">Bounding box</option><option value="contour">Shape contour</option><option value="skip">Jump over object</option></select></label>
 <label>Keep text on<select name="side"><option value="auto">Larger side</option><option value="left">Left</option><option value="right">Right</option></select></label>
 <fieldset><legend>Clearance · pt</legend>
 <label>Same on all sides<input type="checkbox" name="uniform"></label>
 ${edges.map((name,i)=>'<label>'+name+'<input type="number" step="any" min="0" max="1638.35" name="gap'+i+'" required></label>').join('')}
 </fieldset><label>Custom contour · x,y in pt<textarea name="vertices" rows="4" placeholder="One point per line"></textarea></label>
 <small>Enter points from the top left of the bounding box, including clearance. Leave blank to follow the shape. Left or Right extends the blocked side to the affected column edge in PMD.</small>`,v=>{
  let points
  if(v.get('mode')==='contour'&&v.get('vertices').trim()){
   points=v.get('vertices').trim().split(/\n/).map(line=>line.trim().split(/[,\s]+/).map(Number))
   if(points.length<3||points.length>512||points.some(pt=>pt.length!==2||pt.some(n=>!Number.isFinite(n)||Math.abs(n)>1638.35)))
    return 'Enter 3 to 512 coordinate pairs in points.'
  }
  change(()=>{
   if(v.get('mode')==='off')delete f.wrap
   else{
    const gaps=edges.map((_,i)=>Math.round(+v.get('gap'+i)*20)/20)
    f.wrap={mode:v.get('mode'),side:v.get('side'),gap:gaps[0]}
    if(gaps.some(n=>n!==gaps[0]))f.wrap.gaps=gaps
    if(points)f.wrap.points=points
   }
   reflowAll()
  })
 })
 const controls=form.elements
 controls.vertices.value=f.wrap?.points?.map(pair=>pair.join(', ')).join('\n')||''
 controls.mode.value=f.wrap?.mode||'box';controls.side.value=f.wrap?.side||'auto'
 controls.uniform.checked=!f.wrap?.gaps
 const inputs=edges.map((_,i)=>controls['gap'+i])
 function sync(input){if(controls.uniform.checked)for(const other of inputs)if(other!==input)other.value=input.value}
 controls.uniform.onchange=()=>sync(inputs[0])
 inputs.forEach((input,i)=>{
  input.value=f.wrap?.gaps?.[i]??f.wrap?.gap??6
  input.oninput=()=>sync(input)
 })
}
// Exclude each graphic's silhouette using in-flow floats. The empty spans
// contribute no characters to the selection, clipboard or saved story.
function wrapStory(body,f,p){
 if(!p||f.cell)return
 const obstacles=p.frames.concat(spreadArtwork(p)).filter(g=>g.wrap&&!hiddenLayer(g)&&g.kind!=='text')
 if(!obstacles.length)return
 const count=Math.max(2,Math.min(1600,Math.ceil(f.h/2)))
 const left=new Float32Array(count+1),right=new Float32Array(count+1)
 for(const g of obstacles){
  const {mode,side,gap,gaps}=g.wrap
  const custom=mode==='contour'&&g.wrap.points
  const [west,east,north,south]=custom?[0,0,0,0]:gaps||[gap,gap,gap,gap]
  let outline=g.mask?{...g.mask.outline,...PM.maskBounds(g)}:g
  if(custom){
   const box=objectBounds(g),xs=custom.map(p=>p[0]),ys=custom.map(p=>p[1])
   const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
   if(!w||!h)continue
   outline={kind:'polygon',x:box.x+x,y:box.y+y,w,h,vertices:custom.map(([a,b])=>[100*(a-x)/w,100*(b-y)/h])}
  }
  const local=(f.angle||0)*Math.PI/180
  const angle=(outline.angle||0)*Math.PI/180-local,c=Math.cos(angle),s=Math.sin(angle)
  const dx=outline.x+outline.w/2-f.x-f.w/2,dy=outline.y+outline.h/2-f.y-f.h/2
  const cx=f.w/2+dx*Math.cos(local)+dy*Math.sin(local)+(east-west)/2
  const cy=f.h/2+dy*Math.cos(local)-dx*Math.sin(local)+(south-north)/2
  const shape=outline.shape||outline.kind
  const a=outline.w/2,b=outline.h/2
  const rx=a*Math.abs(c)+b*Math.abs(s)+(west+east)/2,ry=b*Math.abs(c)+a*Math.abs(s)+(north+south)/2
  if(cx+rx<=0||cx-rx>=f.w||cy+ry<=0||cy-ry>=f.h)continue
  const fromLeft=side==='right'||(side==='auto'&&cx<=f.w/2)
  const arr=fromLeft?left:right
  const direction=fromLeft?1:-1
  const contour=mode==='contour',oval=contour&&shape==='circle'
  const points=contour&&!oval?(shape==='polygon'?polygonPoints(outline):[[0,0],[100,0],[100,100],[0,100]])
   .map(([x,y])=>{
    const u=(x/50-1)*a,v=(y/50-1)*b
    return [direction*(u*c-v*s),u*s+v*c]
   }):null
  // Intersect the rotated outline with a horizontal band around each
  // sample. Include half a sample step so fine tips cannot disappear.
  const half=(north+south)/2+f.h/count/2,pad=(west+east)/2
  const ey=Math.hypot(a*s,b*c),slope=direction*c*s*(a*a-b*b)/(ey*ey)
  for(let i=0;i<=count;i++){
   const y=i*f.h/count-cy
   if(Math.abs(y)>ry+f.h/count/2)continue
   let extent=rx
   if(oval&&ey){
    if(Math.abs(y)>ey+half)continue
    const peak=direction*c*s*(a*a-b*b)/Math.hypot(a*c,b*s)
    const t=Math.max(y-half,Math.min(y+half,peak))
    extent=slope*t+a*b/ey*Math.sqrt(Math.max(0,1-(t/ey)**2))+pad
   }else if(points){
    extent=-Infinity
    for(let j=0;j<points.length;j++){
     const [x1,y1]=points[j],[x2,y2]=points[(j+1)%points.length]
     if(Math.abs(y1-y)<=half)extent=Math.max(extent,x1+pad)
     if(y1===y2)continue
     for(const edge of [y-half,y+half]){
      const t=(edge-y1)/(y2-y1)
      if(t>=0&&t<=1)extent=Math.max(extent,x1+(x2-x1)*t+pad)
     }
    }
   }
   const width=mode==='skip'?f.w:(fromLeft?cx:f.w-cx)+extent
   arr[i]=Math.max(arr[i],Math.min(f.w,width))
  }
 }
 if(!body)return {left,right,count}
 // Two full-height floats can displace one another even when only their
 // bounding boxes overlap. Split at changes in the available corridor.
 const available=Math.max(1,(f.w-(f.leftIndent||0)-(f.rightIndent||0))*100/(f.horizontalScale||100))
 if(Math.max(...left)+Math.max(...right)>available){
  const floats=document.createDocumentFragment()
  let start=0,l=0,r=0
  function band(end){
   const height=(end-start)*f.h/count
   let first=true
   for(const [side,arr,w] of [['left',left,l],['right',right,r]]){
    if(!w&&(l||r||!first))continue
    const span=el('span','wrapContour'),edge=side==='left'?0:w
    const path=[edge+'px 0']
    for(let j=start;j<end;j++){
     const n=Math.min(w,arr[j]),x=side==='left'?n:w-n
     path.push(x+'px '+(j-start)*f.h/count+'px',x+'px '+(j-start+1)*f.h/count+'px')
    }
    path.push(edge+'px 100%')
    span.contentEditable='false';span.setAttribute('aria-hidden','true')
    Object.assign(span.style,{float:side,clear:first?'both':'none',width:w+'px',height:height+'px',
     shapeOutside:'polygon('+path.join(',')+')',pointerEvents:'none'})
    floats.append(span);first=false
   }
  }
  for(let i=0;i<count;i++){
   let a=Math.max(left[i],left[i+1]),b=Math.max(right[i],right[i+1])
   if(a+b>=available){a=available;b=0;left[i]=available;right[i]=0}
   if(i>start&&Math.max(l,a)+Math.max(r,b)>available){
    band(i);start=i;l=r=0
   }
   l=Math.max(l,a);r=Math.max(r,b)
  }
  band(count);body.prepend(floats);return
 }
 for(const [side,arr] of [['left',left],['right',right]]){
  const w=Math.max(...arr)
  if(w<=0)continue
  const edge=side==='left'?0:w,points=[edge+'px 0']
  arr.forEach((n,i)=>points.push((side==='left'?n:w-n).toFixed(2)+'px '+(100*i/count).toFixed(3)+'%'))
  points.push(edge+'px 100%')
  const float=el('span','wrapContour')
  float.contentEditable='false';float.setAttribute('aria-hidden','true')
  Object.assign(float.style,{float:side,width:w+'px',height:f.h+'px',shapeOutside:'polygon('+points.join(',')+')',pointerEvents:'none'})
  body.prepend(float)
 }
}
function wrapPage(f){return doc.pages.find(p=>p.frames.includes(f))}
function finishFrameMove(items){
 for(const f of items)if(f.pasteboard&&f.x<page().w&&f.y<page().h&&f.x+f.w>0&&f.y+f.h>0){
  for(const p of doc.pages)if(p!==page())p.frames=p.frames.filter(other=>other!==f)
  delete f.pasteboard
 }
 if(items.some(f=>f.wrap)){reflowAll();render()}
 else if(items.some(f=>f.chain)){reflowAll();render()}
 else{thumbs();layoutBoard()}
}
document.addEventListener('keydown',e=>{
 if(tool!=='pointer'||!e.ctrlKey||!e.altKey||e.key.toLowerCase()!=='g'||document.querySelector('dialog[open]'))return
 e.preventDefault();e.stopImmediatePropagation();groupSelection(e.shiftKey)
},true)

// Print separations are independent page trees. They never change the document.
let separationActive=false
function basicInk(r,g,b){
 const v=Math.max(r,g,b)
 return v?[r,g,b].map(x=>Math.round(255*(1-x/v))).concat(255-v):[0,0,0,255]
}
async function convertRGB(rgb,profile){
 const ink=new Uint8Array(rgb.length/3*4)
 if(!profile){
  for(let i=0;i<rgb.length;i+=3)ink.set(basicInk(rgb[i],rgb[i+1],rgb[i+2]),i/3*4)
 }else{
  for(let i=0;i<rgb.length;i+=3*262144){
   const part=rgb.subarray(i,i+3*262144)
   const response=await fetch('/inks',{method:'POST',body:new Blob([profile,'\0',part])})
   if(!response.ok)throw Error(await response.text())
   const values=new Uint8Array(await response.arrayBuffer())
   if(values.length!==part.length/3*4)throw Error('Incomplete ICC result')
   ink.set(values,i/3*4)
  }
 }
 return ink
}
function processColor(str){
 if(/^#[a-f0-9]{6}$/i.test(str))return str.toLowerCase()
 const c=str.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
 if(c)return '#'+c.slice(1).map(n=>(+n).toString(16).padStart(2,'0')).join('')
 return null
}
const hexBytes=color=>color.slice(1).match(/../g).map(v=>parseInt(v,16))
async function renderPlates(options){
 const {channels,profile,spot,marks,pages}=options
 const pad=marks?30:0,names=['Cyan','Magenta','Yellow','Black','Spot '+spot]
 const output=document.createDocumentFragment()
 let css=''
 for(const [pageIndex,p] of pages){
  const original=draw(p),colors=new Set(),images=new Map()
  function walk(tree,color){
   for(const n of tree.querySelectorAll('*')){
    for(const prop of ['color','backgroundColor','stroke','fill']){
     const hex=processColor(n.style[prop])
     if(hex)n.style[prop]=color(hex)
    }
    for(const prop of ['fill','stroke']){
     const hex=processColor(n.getAttribute(prop)||'')
     if(hex)n.setAttribute(prop,color(hex))
    }
    if(n.tagName==='IMG'&&n.src.startsWith('data:image/svg+xml;charset=utf-8,')){
     const xml=decodeURIComponent(n.src.slice(n.src.indexOf(',')+1))
     if(/<image\b/i.test(xml))throw Error('Imported artwork includes embedded pictures. Check separations in a prepress PDF tool.')
     n.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml.replace(/(fill|stroke|color)(\s*[:=]\s*["']?)(#[\da-f]{6})/ig,(all,k,sep,hex)=>k+sep+color(hex.toLowerCase())))
    }
   }
  }
  walk(original,hex=>{colors.add(hex);return hex})
  const palette=[...colors],values=await convertRGB(Uint8Array.from(palette.flatMap(hexBytes)),profile)
  const inks=new Map(palette.map((hex,i)=>{
   let components=Array.from(values.subarray(i*4,i*4+4))
   if(hex==='#000000')components=[0,0,0,255]
   if(hex==='#ffffff')components=[0,0,0,0]
   return [hex,hex===spot?[0,0,0,0,255]:[...components,0]]
  }))
  for(const img of original.querySelectorAll('img')){
   if(img.src.startsWith('data:image/svg')||images.has(img.src))continue
   await img.decode()
   const canvas=document.createElement('canvas')
   if(img.naturalWidth*img.naturalHeight>24000000)throw Error('Reduce image size before separating this page.')
   canvas.width=img.naturalWidth;canvas.height=img.naturalHeight
   const ctx=canvas.getContext('2d')
   ctx.drawImage(img,0,0)
   const image=ctx.getImageData(0,0,canvas.width,canvas.height),rgba=image.data
   const rgb=new Uint8Array(rgba.length/4*3)
   for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
   const converted=await convertRGB(rgb,profile)
   images.set(img.src,channel=>{
    for(let i=0;i<rgba.length;i+=4)rgba[i]=rgba[i+1]=rgba[i+2]=channel===4?255:255-converted[i+channel]
    ctx.putImageData(image,0,0);return canvas.toDataURL()
   })
  }
  const width=p.w+2*pad,height=p.h+2*pad
  css+='@page plate'+pageIndex+'{size:'+width+'pt '+height+'pt;margin:0}'
  for(const k of channels){
   const root=original.cloneNode(true),wrapper=el('div','printPage plate')
   walk(root,hex=>{
    const v=255-inks.get(hex)[k]
    return 'rgb('+v+','+v+','+v+')'
   })
   for(const img of root.querySelectorAll('img'))if(images.has(img.src))img.src=images.get(img.src)(k)
   Object.assign(wrapper.style,{page:'plate'+pageIndex,position:'relative',width:width+'pt',height:height+'pt',overflow:'hidden'})
   Object.assign(root.style,{position:'absolute',top:pad+'pt',left:pad+'pt',transform:'scale('+(96/72)+')'})
   wrapper.append(root)
   if(marks){
    const label=el('span','plateLabel')
    label.textContent='Page '+(pageIndex+1)+'   /   '+names[k]+'   /   '+(profile||'Process CMYK')
    wrapper.append(label)
    for(const x of [pad,width-pad])for(const y of [pad,height-pad]){
     const cross=el('span','register')
     Object.assign(cross.style,{left:(x===pad?x-14:x+14)+'pt',top:(y===pad?y-14:y+14)+'pt'})
     wrapper.append(cross)
     for(const vertical of [false,true]){
      const rule=el('span','trim')
      Object.assign(rule.style,{left:(x+(vertical?0:x===pad?-17:4))+'pt',top:(y+(!vertical?0:y===pad?-17:4))+'pt',width:(vertical?.4:13)+'pt',height:(vertical?13:.4)+'pt'})
      wrapper.append(rule)
     }
    }
   }
   output.append(wrapper)
  }
 }
 $('printSize').textContent=css
 $('output').replaceChildren(output)
}
function separationsDialog(){
 const form=settingsForm('Color Separations',`
 <label>Pages<select name="scope"><option value="current">Current page</option><option value="all">All pages</option></select></label>
 <label>Output profile<select name="profile"><option value="">Basic CMYK</option></select></label>
 <fieldset><legend>Print plates</legend>`+['Cyan','Magenta','Yellow','Black'].map((n,i)=>'<label>'+n+'<input name="channel" value="'+i+'" type="checkbox" checked></label>').join('')+`
 <label>Spot ink<input type="checkbox" name="channel" value="4"></label>
 <label>Spot swatch<input type="color" name="spot" value="#e51c78"></label></fieldset>
 <label>Registration and trim marks<input type="checkbox" name="marks" checked></label>
 <p>One sheet per ink per page. Spot matches exact text and vector colors. Pure black uses K only. Print at 100% with background graphics enabled.</p>`,data=>{
  const channels=data.getAll('channel').map(Number)
  if(!channels.length)return 'Choose a plate.'
  const spot=channels.includes(4)?data.get('spot'):null
  if(spot==='#ffffff'||spot==='#000000')return 'Choose a spot color other than black or paper.'
  const pages=[...doc.pages.entries()].filter(([i])=>data.get('scope')==='all'||i===index)
  const settings={pages,channels,profile:data.get('profile'),spot,marks:data.has('marks')}
  $('popup').close()
  printPlates(settings)
 })
 if(window.aksharaDesktop)fetch('/profiles').then(r=>r.json()).then(profiles=>{
  for(const name of profiles)form.elements.profile.add(new Option(name,name))
  if(profiles.includes('RSWOP.icm'))form.elements.profile.value='RSWOP.icm'
 }).catch(()=>note('Windows profiles unavailable · Basic CMYK only'))
}
async function printPlates(options){
 if(separationActive)return
 separationActive=true
 try{
  note('Preparing plates…')
  await renderPlates(options)
  await Promise.all([...$('output').querySelectorAll('img')].map(i=>i.decode()))
  await document.fonts.ready
  window.print()
 }catch(e){
  separationActive=false;$('output').replaceChildren();dialog('Separation failed',e.message)
 }
}
function alignObjects(){
 if(selectedFrames().some(f=>f.locked))return note('Position locked')
 const items=selectedFrames()
 if(items.length<2)return note('Shift-click two or more objects with the pointer')
 settingsForm('Align Objects',`
 <label>Horizontal<select name="x"><option value="">Unchanged</option><option value="start">Left</option><option value="center">Center</option><option value="end">Right</option><option value="space">Equal gaps</option></select></label>
 <label>Vertical<select name="y"><option value="">Unchanged</option><option value="start">Top</option><option value="center">Middle</option><option value="end">Bottom</option><option value="space">Equal gaps</option></select></label>
 <label>Relative to<select name="ref"><option value="selection">Selection</option><option value="page">Page</option><option value="margin">Margins</option></select></label>`,v=>{
  if(!v.get('x')&&!v.get('y'))return 'Choose a direction.'
  change(()=>{
   const m=marginsOf(page())
   for(const [axis,size,before,after] of [['x','w','left','right'],['y','h','top','bottom']]){
    const mode=v.get(axis),ref=v.get('ref')
    if(!mode)continue
    const a=ref==='selection'?Math.min(...items.map(t=>t[axis])):ref==='margin'?m[before]:0
    const b=ref==='selection'?Math.max(...items.map(t=>t[axis]+t[size])):page()[size]-(ref==='margin'?m[after]:0)
    const gap=(b-a-items.reduce((n,t)=>n+t[size],0))/(items.length-1)
    let pos=a
    for(const t of [...items].sort((u,v)=>u[axis]-v[axis])){
     t[axis]=mode==='space'?pos:mode==='start'?a:mode==='end'?b-t[size]:(a+b-t[size])/2
     pos+=t[size]+gap
    }
   }
   reflowAll()
  })
 })
}
function rotateSelection(){
 if(selectedFrames().some(f=>f.locked))return note('Position locked')
 const items=selectedFrames()
 if(!items.length)return
 const single=items.length===1
 const a=prompt(single?'Angle in degrees':'Rotate selection by degrees',single?current().angle||0:0)
 if(a===null||!Number.isFinite(+a))return
 const x=(Math.min(...items.map(f=>f.x))+Math.max(...items.map(f=>f.x+f.w)))/2
 const y=(Math.min(...items.map(f=>f.y))+Math.max(...items.map(f=>f.y+f.h)))/2
 const angle=Number(a)*Math.PI/180
 change(()=>{
  for(const f of items){
   if(single){f.angle=+a;continue}
   const w=f.kind==='line'?0:f.w/2,h=f.h/2
   const dx=f.x+w-x,dy=f.y+h-y
   f.x=x+Math.cos(angle)*dx-Math.sin(angle)*dy-w
   f.y=y+Math.sin(angle)*dx+Math.cos(angle)*dy-h
   f.angle=(f.angle||0)+Number(a)
  }
  reflowAll()
 })
}
