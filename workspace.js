'use strict'
const view={masters:true,nonprinting:true,zeroX:0,zeroY:0,zeroLock:false,lockGuides:false,snapGuides:false,snapRulers:false}
const visits=[],ahead=[],recent=[]
let navigating=false
function rememberFile(file){
 const old=recent.findIndex(r=>r.name===file.name&&r.lastModified===file.lastModified)
 if(old>=0)recent.splice(old,1)
 recent.unshift(file);recent.length=Math.min(8,recent.length)
}
function trackVisit(i){
 if(navigating||i===index)return
 visits.push(page());if(visits.length>80)visits.shift()
 ahead.length=0
}
function navigate(from,to){
 while(from.length){
  const i=doc.pages.indexOf(from.pop())
  if(i<0||i===index)continue
  to.push(page());navigating=true
  try{go(i)}finally{navigating=false}
  return
 }
 note('No more pages in the navigation history')
}
function entireBoard(){
 const p=page(),xs=p.frames.map(f=>f.x),ys=p.frames.map(f=>f.y)
 const left=Math.min(-p.w*.8,...xs),top=Math.min(-p.h*.4,...ys)
 const right=Math.max(p.w*1.8,...p.frames.map(f=>f.x+f.w))
 const bottom=Math.max(p.h*1.4,...p.frames.map(f=>f.y+f.h))
 zoomAt(75*Math.min((desk.clientWidth-32)/(right-left),(desk.clientHeight-32)/(bottom-top)))
 desk.scrollLeft=boardMetrics.x+(left+right)*scale/2-desk.clientWidth/2
 desk.scrollTop=boardMetrics.y+(top+bottom)*scale/2-desk.clientHeight/2
}
function snapDelta(start,delta,axis,resize){
 if(!view.snapGuides&&!view.snapRulers)return delta
 const x=axis==='x',p=page(),m=marginsOf(p),end=x?p.w:p.h
 const guides=view.snapGuides?[0,end,x?m.left:m.top,end-(x?m.right:m.bottom),...(p.guides||[]).filter(g=>g.axis===axis).map(g=>g.pos)]:[]
 if(view.snapGuides&&x)for(let i=1;i<p.columns;i++)guides.push(m.left+(end-m.left-m.right)*i/p.columns)
 let best=5/scale,adjust=0
 const size=x?start.w:start.h
 for(const offset of resize?[size]:[0,size]){
  const pos=start[axis]+offset+delta,zero=x?view.zeroX:view.zeroY
  const targets=view.snapRulers?[...guides,Math.round((pos-zero)*scale/rulerGrid().step)*rulerGrid().step/scale+zero]:guides
  for(const target of targets)if(Math.abs(target-pos)<best){adjust=target-pos;best=Math.abs(adjust)}
 }
 return delta+adjust
}
function setupNavigation(){
 const corner=button('',()=>{},'Drag onto the page to set ruler zero. Double-click to reset.')
 corner.id='zeroPoint';$('workspace').append(corner)
 corner.onpointerdown=e=>{
  if(view.zeroLock)return
  corner.setPointerCapture(e.pointerId)
  corner.onpointerup=m=>{
   const r=$('sheet').getBoundingClientRect()
   if(m.clientX<desk.getBoundingClientRect().left||m.clientY<desk.getBoundingClientRect().top)return
   view.zeroX=(m.clientX-r.left)/scale;view.zeroY=(m.clientY-r.top)/scale;rulers()
  }
 }
 corner.ondblclick=()=>{if(!view.zeroLock){view.zeroX=view.zeroY=0;rulers()}}
 let space=false
 const release=()=>{space=false;board.classList.remove('gripReady')}
 window.addEventListener('blur',release)
 window.addEventListener('keyup',e=>{if(e.code==='Space')release()})
 document.addEventListener('keydown',e=>{
  if(e.target.closest('input,textarea,select,dialog,[contenteditable]'))return
  if(e.code==='Space'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&(!e.target.closest('button:focus-visible,summary:focus-visible')||e.target.closest('#tools'))){
   e.preventDefault();space=true;board.classList.add('gripReady')
  }
  if(!e.ctrlKey)return
  if(e.shiftKey&&['Digit0','Numpad0'].includes(e.code)){e.preventDefault();e.stopImmediatePropagation();entireBoard()}
  if(e.key==='PageUp'||e.key==='PageDown'){
   e.preventDefault();e.stopImmediatePropagation()
   e.key==='PageUp'?navigate(visits,ahead):navigate(ahead,visits)
  }
 },true)
 desk.addEventListener('pointerdown',e=>{
  if(!board.contains(e.target)||!(e.button===1||e.button===0&&(space||e.altKey&&tool==='pointer')))return
  e.preventDefault();e.stopPropagation()
  const x=desk.scrollLeft,y=desk.scrollTop
  desk.setPointerCapture(e.pointerId);board.classList.add('gripping')
  desk.onpointermove=m=>{desk.scrollLeft=x+e.clientX-m.clientX;desk.scrollTop=y+e.clientY-m.clientY}
  desk.onlostpointercapture=()=>{desk.onpointermove=null;board.classList.remove('gripping')}
 },true)
 const panel=$('pagePanel')
 const jump=button('Go to…',()=>goDialog(),'Go to page (Ctrl+G)')
 jump.id='jumpPage';panel.insertBefore(jump,$('pages'))
 $('pages').addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY)return
  e.preventDefault();$('pages').scrollLeft+=e.deltaY
 },{passive:false})
 for(const [label,dir] of [['◀',-1],['▶',1]]){
  const b=button(label,()=>go(index+dir),dir<0?'Previous page':'Next page')
  panel.insertBefore(b,dir<0?$('pages'):$('copyPage'))
 }
 const tools=$('tools'),handle=el('div','toolGrip')
 handle.title='Drag toolbox · double-click to reset';tools.prepend(handle)
 handle.onpointerdown=e=>{
  e.preventDefault();const x=tools.offsetLeft,y=tools.offsetTop
  handle.setPointerCapture(e.pointerId)
  handle.onpointermove=m=>{
   tools.style.left=Math.max(0,Math.min($('workspace').clientWidth-tools.offsetWidth,x+m.clientX-e.clientX))+'px'
   tools.style.top=Math.max(0,Math.min($('workspace').clientHeight-handle.offsetHeight,y+m.clientY-e.clientY))+'px'
  }
  handle.onlostpointercapture=()=>handle.onpointermove=null
 }
 handle.ondblclick=()=>{tools.style.left=tools.style.top=''}
}
function paragraphStyle(body,f){
 const factor=Math.min(4,Math.max(.25,Number(f.horizontalScale||100)/100))
 Object.assign(body.style,{textIndent:(f.firstLine||0)+'px',paddingLeft:(f.leftIndent||0)+'px',paddingRight:(f.rightIndent||0)+'px',
  tabSize:f.tabStop?f.tabStop+'px':'',hyphens:f.hyphenate?'auto':'manual',textAlignLast:f.forceJustify?'justify':'auto',
  width:factor===1?'':100/factor+'%',transformOrigin:'left top',transform:factor===1?'':'scaleX('+factor+')'})
 body.lang=f.lang||'en'
}
function polygonPoints(f){
 if(f.vertices)return f.vertices
 if(!f.sides)return [[25,0],[75,0],[100,50],[75,100],[25,100],[0,50]]
 const n=Math.min(100,Math.max(3,f.sides))*(f.star?2:1)
 return Array.from({length:n},(_,i)=>{
  const a=2*Math.PI*i/n,r=f.star&&i%2?50-f.star/2:50
  return [50+r*Math.sin(a),50-r*Math.cos(a)]
 })
}
function decorateFrame(node,body,f){
 if(f.mask){
  body.style.clipPath=maskPath(f.mask,f)
  const {outline,x,y,w,h}=f.mask
  if(outline.strokeWidth){
   const border=el('div','')
   Object.assign(border.style,{position:'absolute',pointerEvents:'none',left:100*x+'%',top:100*y+'%',width:100*w+'%',height:100*h+'%'})
   border.style.transform='rotate('+(f.mask.rotation||0)+'deg)'
   framePaint(border,border,{...outline,fill:'transparent'})
   node.append(border)
  }
 }
 if(doc.layers)node.style.zIndex=1+doc.layers.findIndex(l=>l.id===(f.layer??0))
 if(f.href&&/^https?:\/\//i.test(f.href))node.dataset.href=f.href
 if(f.locked)node.classList.add('fixedPosition')
 if(f.nonprinting)node.classList.add('noPrint')
 if(f.radius)body.style.borderRadius=f.radius+'px'
 if(f.kind==='polygon'||f.shape==='polygon')body.style.clipPath='polygon('+polygonPoints(f).map(([x,y])=>x+'% '+y+'%').join(',')+')'
 if(f.kind==='image'&&body.firstChild)body.firstChild.style.filter='brightness('+(f.brightness??100)+'%) contrast('+(f.contrast??100)+'%) grayscale('+(f.gray??0)+'%)'
}
function modify(props,text=false){
 const list=selectedFrames().filter(f=>!text||f.kind==='text')
 if(!list.length)return note(text?'Select a text frame first':'Select an object first')
 change(()=>{for(const f of list)Object.assign(f,props);if(text)reflowAll()})
}
function values(title,fields,apply){
 const form=settingsForm(title,'<div class="grid"></div>',v=>{
  const obj={}
  for(const [key] of fields)obj[key]=Number(v.get(key))
  return apply(obj)
 })
 for(const [key,label,value,min,max] of fields){
  const l=el('label',''),input=el('input','')
  Object.assign(input,{name:key,type:'number',value,min,max,step:key==='sides'||key==='count'?'1':'any',required:true})
  l.textContent=label;l.append(input);form.querySelector('.grid').append(l)
 }
}
function paragraphDialog(){
 const f=current()
 if(f?.kind!=='text')return note('Select a text frame first')
 values('Paragraph · Indents / Tabs',[
 ['leftIndent','Left indent (pt)',f.leftIndent||0,0,f.w],['rightIndent','Right indent (pt)',f.rightIndent||0,0,f.w],
 ['firstLine','First line (pt)',f.firstLine||0,-f.w,f.w],['tabStop','Tab interval (pt)',f.tabStop||36,1,1440],
 ['leading','Leading ×',f.leading||1.4,.5,10],['horizontalScale','Horizontal scale (%)',f.horizontalScale||100,25,400]
 ],obj=>{
  if(obj.leftIndent+obj.firstLine<0||obj.leftIndent+obj.rightIndent+Math.max(0,obj.firstLine)>=f.w*100/obj.horizontalScale)return 'Leave room for text between indents.'
  modify(obj,true)
 })
}
function indent(n){if(current()?.kind==='text')modify({leftIndent:Math.max(0,Math.min(current().w-(current().rightIndent||0)-Math.max(0,current().firstLine||0)-10,(current().leftIndent||0)+n))},true);else note('Select a text frame first')}
function changeList(mode){
 const f=current()
 if(f?.kind!=='text')return note('Select a text frame first')
 const runs=[];let pos=0,num=0
 for(const line of f.text.split('\n')){
  const prefix=line.match(/^(?:[•◦▪]|\d+[.)])\s+/)?.[0]||''
  if(line.trim()&&mode)runs.push({...styleAt(f,pos),text:mode===1?'•\t':(++num)+'.\t'})
  runs.push(...sliceRuns(f,pos+prefix.length,Math.min(f.text.length,pos+line.length+1)))
  pos+=line.length+1
 }
 change(()=>{putRuns(f,runs);f.tabStop??=22;reflow(f)})
}
function listDialog(){
 if(current()?.kind!=='text')return note('Select a text frame first')
 settingsForm('Bullets and Numbering','<label>Apply to lines in this frame<select name="mode"><option value="1">Bullets</option><option value="2">Numbers</option><option value="0">Remove</option></select></label>',v=>{changeList(+v.get('mode'))})
}
function storyEditor(spell=false){
 const f=current()
 if(f?.kind!=='text')return note('Select a text frame first')
 const form=settingsForm(spell?'Spelling · system dictionary':'Edit Story','<textarea rows="12" cols="48" aria-label="Story"></textarea><p>Edits apply to the selected frame. Right-click underlined words for system suggestions.</p>',()=>{
  const t=area.value,old=f.text
  if(t===old)return
  let a=0,b=0
  while(a<t.length&&a<old.length&&t[a]===old[a])a++
  while(b<Math.min(t.length,old.length)-a&&t[ t.length-1-b ]===old[old.length-1-b])b++
  change(()=>{putRuns(f,[...sliceRuns(f,0,a),{...styleAt(f,a),text:t.slice(a,t.length-b)},...sliceRuns(f,old.length-b,old.length)]);reflow(f)})
 })
 const area=form.querySelector('textarea')
 area.value=f.text;area.spellcheck=spell;area.focus()
}

const flyout=el('div','menuItems flyout')
flyout.hidden=true;document.body.append(flyout)
function hideFlyout(){flyout.hidden=true}
function runCommand(action){
 closeMenus()
 if(typeof action==='string')$(action).click()
 else action()
}
function attachFlyout(b,action){
 b.setAttribute('aria-haspopup','menu')
 b.append(Object.assign(el('span',''),{textContent:'▶'}))
 function expand(){
  const r=b.getBoundingClientRect()
  flyout.replaceChildren()
  for(const [name,callback] of action.choices()){
   const row=button(name,()=>runCommand(callback))
   row.onkeydown=e=>{if(e.key==='ArrowLeft'){hideFlyout();b.focus()}}
   flyout.append(row)
  }
  flyout.hidden=false
  flyout.style.left=(r.right+flyout.offsetWidth<innerWidth?r.right-3:Math.max(0,r.left-flyout.offsetWidth+3))+'px'
  flyout.style.top=Math.max(0,Math.min(innerHeight-flyout.offsetHeight,r.top-3))+'px'
 }
 b.onmouseenter=expand;b.onclick=expand
 b.onkeydown=e=>{if(e.key==='ArrowRight'){expand();flyout.firstChild?.focus()}}
}
function branch(name,choices){return [name,{choices:typeof choices==='function'?choices:()=>choices}]}
function imagePanel(){
 const f=current()
 if(f?.kind!=='image')return note('Select a placed image first')
 values('Image Control',[['brightness','Brightness (%)',f.brightness??100,0,300],['contrast','Contrast (%)',f.contrast??100,0,300],['gray','Grayscale (%)',f.gray??0,0,100]],obj=>{modify(obj)})
}
// Conversion is explicit and isolated. Keep the source tab and destination
// unchanged until the native writer and a fresh import agree on the contents.
async function independentTable(publication,origin,at){
 const bytes=await encodePublication(publication,origin,true)
 const file=new File([bytes],'Table.pmd')
 const {next}=await decodePublication(file)
 const out=PM.separateTable(bytes,next,at)
 const result=await decodePublication(new File([out],'Table frames.pmd'))
 if(result.next.pages.length!==next.pages.length)throw Error('Table conversion changed the page count')
 for(const [i,p] of next.pages.entries()){
  const remaining=result.next.pages[i].frames.slice()
  if(i===at&&remaining.some(f=>f.tableSource||f.backgroundId!=null&&!f.pasteboard))
   throw Error('A table object is still attached to its source')
  for(const f of p.frames){
   const j=remaining.findIndex(g=>g.kind===f.kind&&g.text===f.text&&
    ['x','y','w','h','angle'].every(k=>Math.abs((f[k]||0)-(g[k]||0))<.12))
   if(j<0)throw Error('Page '+(i+1)+' changed during table conversion ('+f.kind+')')
   const [g]=remaining.splice(j,1)
   if(f.tableSource){
    const style=r=>[r.font,r.size,r.color,!!r.bold,!!r.italic,!!r.underline,r.script]
    if(JSON.stringify(runsOf(f).map(style))!==JSON.stringify(runsOf(g).map(style)))
     throw Error('Cell formatting changed on page '+(i+1))
   }
  }
  if(remaining.length)throw Error('Unexpected extra frame on page '+(i+1))
 }
 return result
}
async function separateTableCopy(){
 if(!sourcePMD||!page().tableBounds||savingPMD)return note('Choose a recovered PMD table page first')
 const at=index,original=doc
 try{
  note('Checking independent table frames…')
  const {next,origin}=await independentTable(structuredClone(doc),sourcePMD,at)
  if(doc!==original)return
  next.name=original.name+' - Table frames'
  origin.newCopy=true
  newTab(next)
  sourcePMD=origin;destination=null;dirty=true
  go(at);setTool('pointer');paintTabs()
  note('Independent cells and rules · Save this copy under a new name')
 }catch(e){dialog('Convert table',e.message)}
}
// Read just the numeric span. Anu encodes ASCII glyphs in the private use
// area, including commas and decimal points. Never replace currency labels.
function tableAmount(text){
 const ascii=text.replace(/[\uf020-\uf07e]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xf000))
 const tokens=[...ascii.matchAll(/[0-9][0-9,]*(?:\.\d+)?/g)]
 if(tokens.length!==1)return
 const [{index:start,0:value}]=tokens
 if(!/^(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)||
    /[-−(]/.test(ascii.slice(0,start))||/[.%]/.test(ascii.slice(start+value.length)))return
 const [whole,fraction='']=value.split('.')
 return {start,end:start+value.length,anu:text.charCodeAt(start)>=0xf000,
  paise:BigInt(whole.replaceAll(',',''))*100n+BigInt(fraction.padEnd(2,'0')),decimals:!!fraction}
}
function independentGrid(p,cell){
 const boxes=p.frames.filter(b=>b.kind==='box'&&!b.angle&&cell.x>=b.x-.2&&cell.y>=b.y-.2&&
  cell.x+cell.w<=b.x+b.w+.2&&cell.y+cell.h<=b.y+b.h+.2)
 if(boxes.length!==1)return
 const box=boxes[0],rows=[]
 const cells=p.frames.filter(f=>f.kind==='text'&&f.x>=box.x-.2&&f.y>=box.y-.2&&
  f.x+f.w<=box.x+box.w+.2&&f.y+f.h<=box.y+box.h+.2).sort((a,b)=>a.y-b.y)
 for(const f of cells){
  if(!rows.length||Math.abs(rows.at(-1)[0].y-f.y)>.15)rows.push([])
  rows.at(-1).push(f)
 }
 for(const r of rows)r.sort((a,b)=>a.x-b.x)
 return {box,rows,cells}
}
function tableHeader(g){
 return JSON.stringify(g.rows[0].map(t=>[Math.round(t.x),Math.round(t.w),t.text]))
}
function writeTableAmount(f,target,value){
 const digits=target.anu?value.replace(/./g,c=>String.fromCharCode(c.charCodeAt(0)+0xf000)):value
 putRuns(f,[...sliceRuns(f,0,target.start),{...sliceRuns(f,target.start,target.start+1)[0],text:digits},
  ...sliceRuns(f,target.end,f.text.length)])
}
// Store only geometry, digests and the links the user confirmed.
// PageMaker displays ordinary text. Akshara alone reads these links.
async function tableDigest(value){
 const data=typeof value==='string'?new TextEncoder().encode(value):value
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('')
}
async function describeTableLinks(publication){
  const all=publication.pages.flatMap((p,i)=>p.frames.map(f=>({i,f})))
  const loc=({i,f})=>[i,f.x,f.y,f.w]
  const links=[]
  for(const item of all.filter(t=>t.f.sumColumn)){
   const boxes=all.filter(t=>t.f.sumTable===item.f.sumColumn)
   if(!boxes.length||!boxes[0].f.sumStart)continue
   const g=independentGrid(publication.pages[item.i],item.f)
   if(!g?.rows.length)continue
   const words=all.filter(t=>item.f.wordsId&&t.f.wordsFor===item.f.wordsId)
   links.push({total:loc(item),boxes:boxes.map(loc),header:await tableDigest(tableHeader(g)),
    words:await Promise.all(words.map(async w=>[loc(w),await tableDigest(w.f.text)]))})
  }
  return links
}
async function portableTotals(publication,bytes){
 const links=await describeTableLinks(publication)
 const count=publication.pages.reduce((n,p)=>n+p.frames.filter(f=>f.sumColumn).length,0)
 if(links.length!==count&&!confirm('Some tables no longer match. Save the affected totals as ordinary text?'))
  throw Error('Save cancelled. Reconnect the affected column totals before saving.')
 if(!links.length)return bytes
 const data=PM.stream(bytes)
 const info={version:1,links,digest:await tableDigest(data)}
 const payload=new TextEncoder().encode(JSON.stringify(info))
 if(payload.length>1024*1024)throw Error('Too many links for the PMD table directory')
 return PM.compound(data,payload)
}
async function saveTableLinks(publication,key,bytes){
 if(!key)return
 const name='akshara.totals.1.'+key
 try{
  const links=await describeTableLinks(publication)
  localStorage.removeItem(name)
  if(links.length)localStorage.setItem(name,JSON.stringify({digest:await tableDigest(bytes),links}))
 }catch{return 'Automatic links could not be stored locally'}
}
async function restoreTableLinks(publication,key,file){
 try{
  const raw=new Uint8Array(await file.arrayBuffer()),meta={}
  let data,saved
  try{data=PM.stream(raw,meta)}catch{ /* Legacy files may not be writable. */ }
  if(meta.bytes){
   const zero=meta.bytes.indexOf(0)
   saved=JSON.parse(new TextDecoder().decode(zero<0?meta.bytes:meta.bytes.subarray(0,zero)))
   if(saved.version!==1)return 'Unknown automatic totals version · review figures'
  }else if(key)saved=JSON.parse(localStorage.getItem('akshara.totals.1.'+key))
  if(!saved?.links?.length)return
  const changed=saved.digest!==await tableDigest(meta.bytes?data:raw)
  const find=([i,x,y,w],kind)=>{
   const hits=publication.pages[i]?.frames.filter(f=>f.kind===kind&&!f.locked&&!f.group&&!f.angle&&!f.chain&&
    Math.abs(f.x-x)<.2&&Math.abs(f.y-y)<.2&&Math.abs(f.w-w)<.2)
   return hits?.length===1?hits[0]:null
  }
  const plans=[],used=new Set()
  for(const link of saved.links){
   const total=find(link.total,'text'),boxes=link.boxes.map(b=>find(b,'box')),words=[]
   if(!total||!tableAmount(total.text)||used.has(total)||boxes.includes(null)||!boxes.length||
      link.boxes.some(([i],k)=>i!==link.total[0]-boxes.length+1+k))continue
   used.add(total)
   const grids=boxes.map((b,j)=>independentGrid(publication.pages[link.boxes[j][0]],b))
   if(grids.some(g=>!g?.rows.length)||!grids.at(-1).rows.at(-1).includes(total)||
      await tableDigest(tableHeader(grids[0]))!==link.header||grids.some(g=>tableHeader(g)!==tableHeader(grids[0])))continue
   for(const [loc,hash] of link.words){
    const f=find(loc,'text')
    if(f&&!used.has(f)&&!independentGrid(publication.pages[loc[0]],f)&&await tableDigest(f.text)===hash){
     words.push(f);used.add(f)
    }
   }
   if(words.length===link.words.length)plans.push({total,boxes,words})
  }
  if(plans.length!==saved.links.length)return 'Table or wording changed · relink totals from Element → Table'
  if(changed&&!confirm('This PMD changed outside Akshara. Restore '+plans.length+' matching automatic total(s) and their wording links?'))return
  for(const {total,boxes,words} of plans){
   const id=boxes[0].sumTable||crypto.randomUUID()
   boxes.forEach((box,j)=>{box.sumTable=id;box.sumStart=j===0})
   total.sumColumn=id
   if(words.length){
    total.wordsId=crypto.randomUUID()
    for(const f of words)f.wordsFor=total.wordsId
   }
  }
  return true
 }catch{return 'Automatic links unavailable · relink totals from Element → Table'}
}
function teluguMoney(paise){
 if(paise<0n||paise>=100000000000n)return
 const n=Number(paise/100n),p=Number(paise%100n)
 const rupees=n===1?'ఒక రూపాయి':rupeeWords(n)+' రూపాయలు'
 const coins=p===1?'ఒక పైసా':smallNumber(p)+' పైసలు'
 return 'అక్షరాలా '+rupees+(p?' '+coins:'')+' మాత్రమే'
}
function moneyGlyphs(paise){
 const words=teluguMoney(paise)
 if(!words)return
 try{return words.split(' ').map(word=>PM.anuTelugu(word)).join(' ')}catch{return}
}
function linkAmountWords(){
 const target=current()
 if(!target||target.kind!=='text'||target.locked||target.angle||target.group||target.chain||target.tableSource||
    target.sumColumn||independentGrid(page(),target))return note('Select a separate unlocked text frame outside the table')
 const totals=doc.pages.flatMap((p,i)=>p.frames.filter(f=>f.sumColumn&&tableAmount(f.text)).map(f=>({f,i})))
 if(!totals.length)return note('First choose Calculate Column Total')
 const choice=totals.length===1?1:Number(prompt(totals.map(({f,i},j)=>(j+1)+'. Page '+(i+1)+' · '+formatAmount(tableAmount(f.text).paise,tableAmount(f.text))).join('\n')+'\nEnter the number of the total'))
 const f=totals[choice-1]?.f
 if(!f)return
 const amount=tableAmount(f.text).paise,text=moneyGlyphs(amount)
 if(!text)return note('Cannot encode this amount in Anu Telugu')
 const font=anu.fonts.has(target.font)?target.font:'AnupamaThin'
 if(!confirm('Replace the entire selected frame with linked wording in '+font+'?\n'+teluguMoney(amount)))return
 change(()=>{
  f.wordsId??=crypto.randomUUID()
  target.wordsFor=f.wordsId
  putRuns(target,[{...styleOf(target),font,text}])
 })
 note('Telugu amount linked · check frame size before printing')
}
function refreshTotals(edited,checkOnly=false){
 let warning=''
 if(edited?.wordsFor)delete edited.wordsFor
 const linked=doc.pages.flatMap(p=>p.frames.filter(t=>t.wordsFor))
 for(const [i,p] of doc.pages.entries())for(const f of p.frames){
  if(!f.sumColumn)continue
  if(f===edited){
   for(const t of linked)if(t.wordsFor===f.wordsId)delete t.wordsFor
   delete f.sumColumn;delete f.wordsId;continue
  }
  const tables=[]
  for(let j=i;j>=0;j--){
   const sheet=doc.pages[j],boxes=sheet.frames.filter(t=>t.sumTable===f.sumColumn)
   if(boxes.length!==1)break
   const g=independentGrid(sheet,boxes[0])
   if(!g||g.rows.length<2||tables.length&&tableHeader(g)!==tableHeader(tables[0]))break
   tables.unshift(g)
   if(boxes[0].sumStart)break
  }
  if(edited&&!tables.some(g=>g.cells.includes(edited)))continue
  const target=tableAmount(f.text)
  const valid=target&&!f.locked&&!f.group&&!f.chain&&tables[0]?.box.sumStart&&tables.at(-1).rows.at(-1).includes(f)
  const rows=tables.flatMap((g,k)=>g.rows.slice(1,k===tables.length-1?-1:undefined))
  const values=rows.map(row=>{
   const hits=row.filter(t=>Math.abs(t.x-f.x)<.2&&Math.abs(t.w-f.w)<.2)
   return hits.length===1?tableAmount(hits[0].text)?.paise:undefined
  })
  if(!valid||!rows.length||values.includes(undefined)){
   warning='Check table amounts and layout · total unchanged'
   continue
  }
  const sum=values.reduce((x,y)=>x+y,0n)
  const words=linked.filter(t=>t.wordsFor===f.wordsId)
  const text=words.length&&moneyGlyphs(sum)
  if(words.length&&(!text||words.some(t=>t.locked||t.chain||t.group))){
   warning='Check linked Telugu wording · total unchanged'
   continue
  }
  if(sum===target.paise&&words.every(t=>t.text===text))continue
  if(checkOnly)return 'A linked column total is out of date'
  if(sum!==target.paise)writeTableAmount(f,target,formatAmount(sum,target))
  for(const t of words)putRuns(t,[{...styleOf(t),text}])
  if(edited)for(const t of [f,...words]){
   const body=$('sheet').querySelector('[data-i="'+page().frames.indexOf(t)+'"] .body')
   if(body)paintStory(body,t)
  }
 }
 return warning
}
function formatAmount(n,target){
 return (n/100n).toLocaleString('en-IN')+(n%100n||target.decimals?'.'+String(n%100n).padStart(2,'0'):'')
}
function calculateTableTotal(){
 const f=current(),grid=f?.kind==='text'&&independentGrid(page(),f)
 if(!grid||f.tableSource||f.locked||f.chain||f.group||f.angle||!grid.rows.at(-1).includes(f))
  return note('Select the amount in the last row of an independent table')
 const target=tableAmount(f.text)
 if(!target)return note('Select a total containing one non-negative amount')
 const boxes=[grid.box]
 const rows=grid.rows.slice(1,-1)
 let first=index
 while(first>0){
  const p=doc.pages[first-1],matches=p.frames.filter(t=>t.kind==='box'&&Math.abs(t.x-grid.box.x)<.2&&Math.abs(t.w-grid.box.w)<.2)
  if(matches.length!==1)break
  const g=independentGrid(p,matches[0])
  if(!g||g.rows.length<2||tableHeader(g)!==tableHeader(grid))break
  if(!confirm('Include matching table on page '+first+'? Check that this is the same table.'))break
  boxes.unshift(g.box);rows.unshift(...g.rows.slice(1));first--
 }
 if(!rows.length)return note('No body amounts above this total')
 let total=0n
 const amounts=[]
 for(const r of rows){
  const hits=r.filter(t=>Math.abs(t.x-f.x)<.2&&Math.abs(t.w-f.w)<.2)
  const v=hits.length===1&&tableAmount(hits[0].text)
  if(!v)return note('Missing or ambiguous amount in row '+(amounts.length+2)+' · total unchanged')
  total+=v.paise;amounts.push(v.paise)
 }
 const format=n=>formatAmount(n,target)
 const value=format(total)
 if(!confirm('Pages '+(first+1)+'–'+(index+1)+' · '+amounts.length+' amounts\n'+amounts.map(format).join(' + ')+
  '\nReplace '+format(target.paise)+' with '+value+' and enable automatic updates? Linked Telugu wording will follow. Save to keep the links in the PMD.'))return
 change(()=>{
  const id=crypto.randomUUID()
  for(const t of grid.cells)if(t.sumColumn===grid.box.sumTable&&t.sumColumn)t.sumColumn=id
  for(const [j,box] of boxes.entries()){box.sumTable=id;box.sumStart=j===0}
  f.sumColumn=id
  writeTableAmount(f,target,value)
  refreshTotals()
 })
 note('Total '+value+' · check amounts in words before saving')
 return true
}
// Split only at a complete body-row boundary. Move the last row and
// footer as one unit and repeat the original header on a fresh page.
function nextTable(box,rows){
 const q=doc.pages[index+1]
 if(!q||q.spreadWith!=null||q.w!==page().w||q.h!==page().h)return false
 const candidates=q.frames.filter(t=>t.kind==='box'&&Math.abs(t.x-box.x)<.2&&Math.abs(t.w-box.w)<.2&&
  Math.abs(t.y-marginsOf(q).top)<.2)
 const g=candidates.length===1&&independentGrid(q,candidates[0])
 return g&&g.rows.length>=2&&tableHeader(g)===tableHeader({rows})
}
function continueTable(box,rows,updates,clones,horizontal,typing=null){
 const middle=horizontal.length===1&&nextTable(box,rows)
 const p=page(),head=rows[0],footer=middle?[]:rows.at(-1)
 if(p.spreadWith!=null||rows.length<3||!middle&&horizontal.length!==2||head.length<2||clones.some(f=>f.kind!=='text'))return false
 const [start,end]=horizontal.slice().sort((a,b)=>a.y-b.y)
 if(start.y<=head[0].y||start.y>rows[1][0].y||end&&(end.y>footer[0].y||end.y<=rows.at(-2)[0].y))return false
 const all=rows.slice(1,middle?undefined:-1).flat().concat(clones)
 const after=f=>updates.find(([g])=>g===f)?.[1].y??f.y
 const y=Math.max(...all.map(after)),last=all.filter(f=>Math.abs(after(f)-y)<.15)
 const ordered=last.slice().sort((a,b)=>a.x-b.x)
 if(!ordered.length||ordered.some((f,j)=>j&&ordered[j-1].x+ordered[j-1].w>f.x+.15)||
    all.some(f=>!last.includes(f)&&after(f)+(updates.find(([g])=>g===f)?.[1].h??f.h)>y+.1))return false
 const dest=blank(p.w,p.h,p.margins),top=marginsOf(p).top,dy=top-box.y
 const offset=rows[1][0].y-y,cut=y-(rows[1][0].y-start.y)
 const height=updates.find(([f])=>f===box)[1].h+offset
 if(height<=0||height+top>p.h-marginsOf(p).bottom)return false
 const copy=(f,shift=0)=>({...separateCopy(f),...updates.find(([g])=>g===f)?.[1],y:after(f)+dy+shift})
 dest.frames=[{...copy(box),sumStart:false,h:height},copy(start),...(end?[copy(end,offset)]:[]),...head.map(f=>copy(f)),
  ...[...last,...footer].map(f=>copy(f,offset))]
 const remove=new Set([end,...footer,...last])
 const edits=[]
 for(const [f,edit] of updates){
  if(remove.has(f))continue
  if(f===box)edits.push([box,{h:cut-box.y}])
  else if(f.kind==='line'&&f!==start){
   const [a,b]=lineEnds({...f,...edit}).sort((a,b)=>a.y-b.y)
   if(a.y>start.y||b.y<(end?after(end):y)-2)return false
   edits.push([f,segment(a,{...b,y:cut})])
   dest.frames.push({...separateCopy(f),...segment({...a,y:a.y+dy},{...b,y:b.y+offset+dy})})
  }else if(f.kind==='text')edits.push([f,edit])
  else return false
 }
 const commit=()=>{
  const active=typing&&[...last,...footer].indexOf(typing)
  for(const [f,edit] of edits)Object.assign(f,edit)
  p.frames=p.frames.concat(clones).filter(f=>!remove.has(f))
  doc.pages.splice(index+1,0,dest);picked.clear()
  if(!typing||active>=0)index++
  sel=!typing?-1:active>=0?(end?3:2)+head.length+active:p.frames.indexOf(typing)
 }
 if(typing)commit();else change(()=>{commit();refreshTotals()})
 note('Table continued on page '+(index+1)+' · review the copied row and total')
 return true
}
// A continuation has just one header, one body band and a footer. A
// PageMaker save may renumber objects, so compare geometry and text.
function joinContinuation(at,removeRow,sourceBox){
 const p=doc.pages[at],q=doc.pages[at+1]
 if(!p||!q||p.spreadWith!=null||q.spreadWith!=null||p.w!==q.w||p.h!==q.h||
    q.master||q.boardArt||/<(?:svg:)?(?:path|rect|polygon|ellipse|polyline|line|image|use)\b/.test(q.art||''))return false
 const get=(sheet)=>{
  const matches=sheet.frames.filter(f=>f.kind==='box'&&!f.pasteboard&&!f.angle&&
   Math.abs(f.x-sourceBox.x)<.2&&Math.abs(f.w-sourceBox.w)<.2)
  if(matches.length!==1)return
  const b=matches[0],g=independentGrid(sheet,b)
  if(!g||g.rows.length<2||g.rows.some((r,i)=>g.rows[i+1]&&r.some(t=>t.y+t.h>g.rows[i+1][0].y+.2)))return
  const lines=sheet.frames.filter(f=>f.kind==='line'&&!f.pasteboard&&[...lineEnds(f)].every(a=>
   a.x>=b.x-2&&a.x<=b.x+b.w+2&&a.y>=b.y-2&&a.y<=b.y+b.h+2))
  const v=lines.filter(f=>objectBounds(f).w<.1).sort((a,b)=>a.x-b.x)
  const h=lines.filter(f=>objectBounds(f).h<.1).sort((a,b)=>a.y-b.y)
  const all=[b,...g.cells,...lines]
  if(!v.length||v.length+h.length!==lines.length||all.some(f=>f.group||f.locked||f.chain||f.wrap||
    f.backgroundId!=null||f.tableSource||f.nonprinting||f.layer||f.mask||f.kind==='text'&&f.angle))return
  return {...g,v,h,all}
 }
 const a=get(p),b=get(q)
 if(!a||!b||a.h.length!==1||![1,2].includes(b.h.length)||b.rows.length<b.h.length+1||a.v.length!==b.v.length||
    a.v.some((f,j)=>Math.abs(f.x-b.v[j].x)>1)||q.frames.some(f=>!b.all.includes(f)&&
      !(f.pasteboard&&p.frames.some(g=>g.pasteboard&&g.kind===f.kind&&g.text===f.text&&g.x===f.x&&g.y===f.y&&g.src===f.src))))return false
 const head=g=>JSON.stringify(g.rows[0].map(t=>[t.text,t.x,t.w,t.font,t.size]))
 if(head(a)!==head(b)||!removeRow.length)return false
 const i=a.rows.findIndex(r=>r.includes(removeRow[0]))
 const j=b.rows.findIndex(r=>r.includes(removeRow[0]))
 const there=j>0&&j<=b.rows.length-b.h.length
 if(b.h.length===1){
  const next=doc.pages[at+2]
  const tail=next&&get(next)
  if(!tail||tableHeader(tail)!==tableHeader(b))return false
 }
 if(!there&&i<1)return false
 const boundary=a.box.y+a.box.h
 const step=there?0:(a.rows[i+1]?.[0].y??boundary+(a.rows[1][0].y-a.h[0].y))-a.rows[i][0].y
 if(step<0||!there&&step<Math.max(...removeRow.map(f=>f.h))-.2)return false
 const shift=boundary-step-b.h[0].y
 // For a single remaining body row, include padding right up to the next rule.
 const drop=!there?0:b.rows.length===b.h.length+1?
  (b.h[1]?.y??b.box.y+b.box.h)-b.h[0].y:
  (b.rows[j+1]?.[0].y??b.box.y+b.box.h)-b.rows[j][0].y
 if(drop<0||there&&drop<Math.max(...removeRow.map(f=>f.h))-.2)return false
 const bottom=b.box.y+b.box.h+shift-drop
 if(bottom>p.h-marginsOf(p).bottom||p.frames.some(f=>{
  const r=objectBounds(f)
  return !a.all.includes(f)&&r.x<a.box.x+a.box.w&&r.x+r.w>a.box.x&&r.y<bottom&&r.y+r.h>a.box.y
 }))return false
 const additions=[...b.rows.slice(1).flat(),...b.h.slice(1)].filter(f=>!removeRow.includes(f))
   .map(f=>({...separateCopy(f),y:f.y+shift-(there&&f.y>removeRow[0].y+.15?drop:0)}))
 if(!confirm('Delete this row, move the remaining table onto page '+(at+1)+' and remove continuation page '+(at+2)+'? Review totals and page references afterwards.'))return 'cancel'
 change(()=>{
  if(!there)for(const r of a.rows.slice(i+1))for(const f of r)f.y-=step
  a.box.h=bottom-a.box.y
  for(const [j,f] of a.v.entries()){
   const ends=lineEnds(f).sort((x,y)=>x.y-y.y)
   Object.assign(f,segment(ends[0],{x:ends[0].x,y:objectBounds(b.v[j]).y+objectBounds(b.v[j]).h+shift-drop}))
  }
  p.frames=p.frames.filter(f=>!removeRow.includes(f)).concat(additions)
  doc.pages.splice(at+1,1);index=at;sel=-1;picked.clear();refreshTotals()
 })
 note('Table consolidated · check totals and page references')
 return true
}
// Infer the grid afresh so it also works after a PageMaker save changes IDs.
function reflowShortColumn(cell,box,duplicate,typing=null){
 // A short run of horizontal rules defines slots inside a larger
 // merged region. Leave the spanning cells and drawing positions intact.
 const frames=page().frames,xc=cell.x+cell.w/2
 const rules=frames.filter(f=>f.kind==='line'&&Math.abs(Math.sin((f.angle||0)*Math.PI/180))<.001&&
  f.y>box.y&&f.y<box.y+box.h&&objectBounds(f).x<xc&&objectBounds(f).x+f.w>xc)
 const full=rules.filter(f=>f.w>box.w*.9)
 const top=Math.max(box.y,...full.filter(f=>f.y<cell.y).map(f=>f.y))
 const bottom=Math.min(box.y+box.h,...full.filter(f=>f.y>cell.y).map(f=>f.y))
 const short=rules.filter(f=>f.y>top&&f.y<bottom&&f.w<box.w*.85).sort((a,b)=>a.y-b.y)
 if(short.length<2||short.some(f=>Math.abs(f.w-short[0].w)>.2||Math.abs(objectBounds(f).x-objectBounds(short[0]).x)>.2))return false
 const slots=short.map(f=>f.y),at=slots.findLastIndex(y=>y<=cell.y+.1)
 if(at<0||cell.y-slots[at]>3)return false
 const x=objectBounds(short[0]).x
 const occupied=frames.filter(f=>f.kind==='text'&&f.x+f.w>x&&f.x<x+short[0].w&&f.y>=slots[at]-.1&&f.y<bottom)
 const members=slots.map(y=>occupied.filter(f=>Math.abs(f.y-y)<=3))
 if(members.flat().length!==occupied.length||members.some(m=>m.length>1)||members[at][0]!==cell||
    occupied.some(f=>f.locked||f.group||f.chain||f.angle||f.tableSource||Math.abs(f.x-cell.x)>.2||Math.abs(f.w-cell.w)>.2))return false
 const expand=!!typing||duplicate
 const gap=members.findIndex((m,j)=>j>at&&!m.length)
 if(expand&&gap<0)return false
 if(typing){
  const divider=short[at+1]
  if(!divider||divider.locked||divider.group||divider.backgroundId!=null||divider.mask||
     typing.height<=cell.h||cell.y+typing.height>(slots[at+2]??bottom)+.1)return false
 }
 const shifts=[]
 for(let j=at;j<slots.length;j++){
  if(expand&&j===gap)break
  const f=members[j][0]
  if(!f||j===at&&!duplicate)continue
  const to=j+(expand?1:-1)
  if(to>=slots.length)return false
  const y=f.y+slots[to]-slots[j]
  if(y+f.h>(slots[to+1]??bottom)+2.5)return false
  shifts.push([f,y])
 }
 if(typing){
  for(const [f,y] of shifts)f.y=y
  frames.splice(frames.indexOf(short[at+1]),1)
  cell.h=typing.height
  sel=frames.indexOf(cell)
  return true
 }
 const copy=duplicate&&separateCopy(cell)
 change(()=>{
  for(const [f,y] of shifts)f.y=y
  if(copy)frames.push(copy)
  else frames.splice(frames.indexOf(cell),1)
  picked.clear();sel=-1
 })
 note('Reflowed the short column · spanning artwork retained')
 return true
}
function coversCell(rules,t){
 const intervals=rules.map(pair=>pair.map(p=>p.x).sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0])
 let edge=t.x
 for(const [left,right] of intervals){
  if(left>edge+.5)break
  edge=Math.max(edge,right)
 }
 return edge>=t.x+t.w-.5
}
// Different text insets do not create separate rows. Require a ruled band
// with disjoint columns and enough border coverage for every local cell.
function ruledBand(frames,box,cells,cell){
 const rules=frames.filter(f=>f.kind==='line').map(lineEnds).filter(([a,b])=>
  Math.abs(a.y-b.y)<.1&&Math.min(a.x,b.x)>=box.x-1&&Math.max(a.x,b.x)<=box.x+box.w+1)
 const ys=rules.map(([a])=>a.y)
 const top=Math.max(...ys.filter(y=>y<=cell.y+.1)),bottom=Math.min(...ys.filter(y=>y>cell.y+.1))
 if(!(top>=box.y-.2&&bottom<=box.y+box.h+.2&&bottom-top>=1))return
 const row=cells.filter(f=>f.y>=top-.1&&f.y<bottom-.1).sort((a,b)=>a.x-b.x)
 if(row.length<2||row.some((f,i)=>i&&row[i-1].x+row[i-1].w>f.x+.15))return
 if(row.every(f=>Math.abs(f.y-cell.y)<.15))return
 const local=row.filter(f=>f.y+f.h<=bottom+.15)
 if(!local.includes(cell))return
 for(const y of [top,bottom]){
  const edges=rules.filter(([a])=>Math.abs(a.y-y)<.2)
  if(!local.every(t=>coversCell(edges,t)))return
 }
 return {top,bottom,row}
}
function reflowTableRow(duplicate,typing=null){
 const cell=typing?.cell||current(),frames=page().frames
 const fail=()=>{if(!typing)note('Choose a body cell with matching rows and enough room in its column');return false}
 if(!cell||cell.kind!=='text'||cell.tableSource)return fail()
 const grid=independentGrid(page(),cell)
 if(!grid)return fail()
 const {box,cells,rows}=grid
 if(box.locked||box.group||box.backgroundId!=null)return fail()
 const ruled=ruledBand(frames,box,cells,cell)
 if(ruled){
  const first=rows.findIndex(r=>r.some(t=>ruled.row.includes(t)))
  const count=rows.filter(r=>r.some(t=>ruled.row.includes(t))).length
  if(rows.slice(first,first+count).flat().some(t=>!ruled.row.includes(t)))return fail()
  rows.splice(first,count,ruled.row)
 }
 const i=rows.findIndex(r=>r.includes(cell)),row=rows[i]
 if(!row)return fail()
 if(!typing&&!duplicate&&i>0){
  const joined=joinContinuation(index-1,row,box)||joinContinuation(index,row,box)
  if(joined)return joined===true
 }
 if(row.length===1&&cell.w<box.w*.85&&!cells.some(f=>f.y<cell.y-.15&&f.y+f.h>cell.y+.15)){
  if(!reflowShortColumn(cell,box,duplicate,typing))return fail()
  if(!typing){const warning=refreshTotals();if(warning)note(warning)}
  return true
 }
 const top=ruled?Math.min(...row.map(t=>t.y)):row[0].y
 // Include earlier cells still covering this band when comparing outer edges.
 const band=y=>cells.filter(f=>f.y<=y+.15&&f.y+f.h>y+.15).sort((a,b)=>a.x-b.x)
 const here=band(top)
 const matches=r=>{
  if(!r)return false
  const other=band(r[0].y)
  return here.length&&other.length&&Math.abs(other[0].x-here[0].x)<.2&&
   Math.abs(other.at(-1).x+other.at(-1).w-here.at(-1).x-here.at(-1).w)<.2
 }
 if(row.some((f,j)=>j&&row[j-1].x+row[j-1].w>f.x+.15))return fail()
 const nextY=rows[i+1]?.[0].y
 if(nextY==null||i===0)return fail()
 const pitch=ruled?ruled.bottom-ruled.top:nextY-top
 const spans=row.filter(f=>ruled?f.y+f.h>ruled.bottom+.15:f.h>pitch+.15),local=row.filter(f=>!spans.includes(f))
 if(!local.length||spans.some(f=>cells.some(t=>t.y>=nextY-.15&&t.y<f.y+f.h-.15&&
   t.x<f.x+f.w-.15&&t.x+t.w>f.x+.15)))return fail()
 const delta=typing?typing.height-cell.h:duplicate?pitch:-pitch
 if(!typing&&!ruled&&row.length>1&&!matches(rows[i-1])&&!matches(rows[i+1]))return fail()
 const cut=(ruled?ruled.bottom:top+Math.max(...local.map(f=>f.h)))-.15,updates=[],clones=[],horizontal=[]
 if(!typing)for(const f of spans){
  if(f.h+delta<1)return fail()
  updates.push([f,{h:f.h+delta}])
 }
 const removedRules=new Set(),move=y=>y>=cut?y+delta:y
 if(typing){
  if(delta<=0||rows.length<3||rows[i+1][0].y<cut)return false
  for(const f of row)updates.push([f,{h:f.h+delta}])
 }
 let vertical=0
 for(const f of frames){
  const b=objectBounds(f)
  if(b.x+b.w<box.x-1||b.x>box.x+box.w+1||b.y+b.h<box.y-.2||b.y>box.y+box.h+.2)continue
  if(f.angle&&f.kind!=='line'||f.locked||f.group||f.chain||f.backgroundId!=null||f.wrap||f.mask||f.nonprinting)return fail()
  if(f===box)updates.push([f,{h:f.h+delta}])
  else if(cells.includes(f)){
   if(f.y>=cut)updates.push([f,{y:f.y+delta}])
   else if(!row.includes(f)&&f.y>top+.15)return fail()
   else if(!row.includes(f)&&f.y<top&&f.y+f.h>top+.15){
    if(f.y+f.h<cut||row.some(t=>f.x<t.x+t.w-.15&&f.x+f.w>t.x+.15)||f.h+delta<1)return fail()
    updates.push([f,{h:f.h+delta}])
   }
  }else if(f.kind==='line'){
   const [a,b]=lineEnds(f)
   if(Math.abs(a.x-b.x)<.1){
    if(Math.min(a.y,b.y)<box.y-2||Math.max(a.y,b.y)>box.y+box.h+2)return fail()
    if(Math.min(a.y,b.y)<=top&&Math.max(a.y,b.y)>=cut)vertical++
    const extent=move(b.y)-move(a.y)
    // A short divider may exist only within this row between two merges.
    if(!typing&&!duplicate&&Math.abs(extent)<.15&&Math.abs(Math.min(a.y,b.y)-top)<pitch/2){
     removedRules.add(f)
     continue
    }
    if(Math.abs(extent)<1||extent*(b.y-a.y)<=0)return fail()
    updates.push([f,segment({...a,y:move(a.y)},{...b,y:move(b.y)})])
   }else if(Math.abs(a.y-b.y)<.1&&Math.min(a.x,b.x)>=box.x-1&&Math.max(a.x,b.x)<=box.x+box.w+1){
    if(a.y>top+.15&&a.y<cut)return fail()
    horizontal.push(f)
   }else return fail()
  }else if(['box','circle','polygon','image'].includes(f.kind)&&b.x>=box.x&&b.x+b.w<=box.x+box.w&&
    b.y>=box.y&&b.y+b.h<=box.y+box.h&&b.x+b.w<row[0].x){
   if(b.y>=cut)updates.push([f,{y:f.y+delta}])
   else if(!duplicate&&b.y+b.h>top&&b.y+b.h>box.y+box.h+delta)return fail()
  }else return fail()
 }
 if(!vertical)return fail()
 if(typing){
  for(const f of horizontal)if(f.y>=cut)updates.push([f,{y:f.y+delta}])
  const bottom=box.y+box.h
  if(bottom+delta>page().h-marginsOf(page()).bottom||frames.some(f=>{
   const r=objectBounds(f)
   return r.y>bottom+.2&&r.y<bottom+delta&&r.x<box.x+box.w&&r.x+r.w>box.x
  })){
   if(rows.length<4||rows.at(-2)[0].y+(i<rows.length-2?delta:0)>bottom)return false
   return continueTable(box,rows,updates,[],horizontal,cell)
  }
  for(const [f,edit] of updates)Object.assign(f,edit)
  return true
 }
 // If every body row has a rule, remove or duplicate its lower rule too.
 // A shared header or total rule simply follows the cells beneath it.
 const upper=horizontal.filter(f=>ruled?Math.abs(f.y-ruled.top)<.2:f.y<=top&&f.y>top-pitch/2)
 const lower=horizontal.filter(f=>ruled?Math.abs(f.y-ruled.bottom)<.2:f.y>=cut&&f.y<=top+pitch+.2)
 const separators=new Set()
 for(const rule of removedRules){
  const [a,b]=lineEnds(rule)
  if(!upper.some(f=>Math.abs(f.y-Math.min(a.y,b.y))<.2)||
     !lower.some(f=>Math.abs(f.y-Math.max(a.y,b.y))<.2))return fail()
 }
 if(upper.length&&lower.length){
  // Compare coverage over the affected cells, independent of the number
  // of segments, the line direction and gaps inside a spanning neighbor.
  const y=upper[0].y
  if(upper.some(f=>Math.abs(f.y-y)>.2)||lower.some(f=>Math.abs(f.y-y-pitch)>.5))return fail()
  const topRules=upper.map(lineEnds),bottomRules=lower.map(lineEnds)
  if(local.some(t=>!coversCell(topRules,t)||!coversCell(bottomRules,t)))return fail()
  for(const f of lower)separators.add(f)
  // A vertical merge ending here has no upper rule across its column.
  // Retain the complete lower border and copy only the unmerged sections.
  const ends=here.filter(t=>!row.includes(t)&&t.y+t.h<=nextY+.15)
  if(ends.length){
   const ranges=upper.map(f=>lineEnds(f).map(p=>p.x).sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0])
   if(ranges.some(([x],j)=>j&&x<ranges[j-1][1]-.1))return fail()
   for(const f of lower){
    const [a,b]=lineEnds(f),left=Math.min(a.x,b.x),right=Math.max(a.x,b.x)
    if(!ends.some(t=>t.x<right&&t.x+t.w>left))continue
    separators.delete(f)
    if(duplicate){
     for(const [x1,x2] of ranges){
      const x=Math.max(x1,left),end=Math.min(x2,right)
      if(end-x>=1)clones.push({...separateCopy(f),x,w:end-x,angle:0})
     }
    }else{
     // Opposite columns can end and start merges on the same row.
     // Collapse the two borders to their union without doubling any ink.
     for(const u of upper){
      let parts=[lineEnds(u).map(p=>p.x).sort((a,b)=>a-b)]
      for(const l of lower){
       const [lo,hi]=lineEnds(l).map(p=>p.x).sort((a,b)=>a-b)
       parts=parts.flatMap(([a,b])=>hi<=a||lo>=b?[[a,b]]:
        [[a,lo],[hi,b]].filter(([x,y])=>y-x>.1))
      }
      if(parts.some(([a,b])=>b-a<1))return fail()
      if(!parts.length)removedRules.add(u)
      else for(const [j,[x,end]] of parts.entries()){
       const edit={x,w:end-x,angle:0}
       if(j)clones.push({...separateCopy(u),...edit})
       else updates.push([u,edit])
      }
     }
     for(const l of lower)separators.delete(l)
     break
    }
   }
  }
 }
 for(const f of horizontal){
  if(separators.has(f)){
   if(duplicate)clones.push({...separateCopy(f),y:f.y+pitch})
  }else if(f.y>=cut)updates.push([f,{y:f.y+delta}])
 }
 if(duplicate){
  const bottom=box.y+box.h
  for(const f of local)clones.push({...separateCopy(f),y:f.y+pitch})
  if(bottom+pitch>page().h-marginsOf(page()).bottom||frames.some(f=>{
   const b=objectBounds(f)
   return b.y>bottom+1&&b.y<bottom+pitch&&b.x<box.x+box.w&&b.x+b.w>box.x
  })){
   if(continueTable(box,rows,updates,clones,horizontal))return true
   note('Cannot split this grid safely · make space below the table')
   return false
  }
 }
 change(()=>{
  for(const [f,edit] of updates)Object.assign(f,edit)
  page().frames=duplicate?[...frames,...clones]:frames.filter(f=>!local.includes(f)&&!separators.has(f)&&!removedRules.has(f)).concat(clones)
  picked.clear();sel=-1;refreshTotals()
 })
 note(duplicate?'Row duplicated · edit the copied values':'Row removed · check the totals')
 return true
}
function selectCellBand(axis){
 const f=current()
 if(!f||f.kind!=='text'||f.tableSource)return note('Select a text cell after converting the table to frames')
 const edge=axis==='x'?'w':'h'
 const aligned=page().frames.filter(g=>g.kind==='text'&&!g.tableSource&&!g.pasteboard&&!g.locked&&!g.angle&&
  Math.abs(g[axis]-f[axis])<=.15&&Math.abs(g[edge]-f[edge])<=.15)
 if(!aligned.includes(f))return note('Choose an unlocked, unrotated cell')
 setTool('pointer')
 pickedPage=page();picked=new Set(aligned);select(sel);markGroup()
 note(aligned.length+' aligned frames selected · check the selection before editing')
}
function artworkPalette(){
 const items=page().frames.flatMap((f,i)=>f.kind==='text'||hiddenLayer(f)||f.nonprinting&&!view.nonprinting?[]:[{f,i}])
 dialog('Artwork · Page '+(index+1),items.length?'Choose a drawing, even when another object covers it. Coordinates are in points.':'No visible drawings on this page.')
 for(const {f,i} of items){
  const b=objectBounds(f)
  const name=({circle:'Ellipse',box:'Rectangle',line:'Line',polygon:'Polygon',image:'Image'})[f.kind]||f.kind
  const label=(i+1)+' · '+name+(f.backgroundId!=null||f.behindText?' · Background':'')+
   ' · X '+b.x.toFixed(2)+'  Y '+b.y.toFixed(2)+' · '+b.w.toFixed(2)+' × '+b.h.toFixed(2)
  const entry=button(label,()=>{
   $('popup').close()
   setTool('pointer')
   view.editArt=true
   render()
   pickFrame(i,false)
   $('sheet').querySelector('[data-i="'+i+'"]')?.scrollIntoView({block:'center',inline:'center'})
  })
  entry.style.display='block'
  entry.dataset.artwork=i
  $('contents').append(entry)
 }
}
function pictures(){
 const external=doc.pages.some(p=>p.frames.some(f=>f.linkName))
 dialog('Picture Palette','Click a picture to locate its frame.'+(external?' Akshara checks the PMD folder, Links and Images for a matching TIFF. Locate missing originals manually for this session. The PMD keeps its existing link.':''))
 doc.pages.forEach((p,i)=>p.frames.forEach((f,j)=>{
  if(f.kind!=='image'||!f.src)return
  const b=button('Page '+(i+1)+' · '+(f.linkName||f.fileName||'Embedded image'),()=>{$('popup').close();go(i);setTool('pointer');pickFrame(j,false);$('sheet').querySelector('.selected')?.scrollIntoView({block:'center',inline:'center'})})
  const img=el('img','');img.src=linkedSource(f)||f.src;img.width=68;img.height=48;img.style.objectFit='contain';b.prepend(img);$('contents').append(b)
  if(f.linkName){
   const load=button(!!linkedSource(f)?'Original loaded':'Locate original TIFF…',()=>{
    pick('image/tiff,.tif,.tiff',async file=>{
     if(file.name.toLowerCase()!==f.linkName.toLowerCase()||file.size!==f.linkSize)
      throw Error('Choose the original '+f.linkName+' with the same file size.')
     if(file.size>8*1024*1024)throw Error('Linked TIFF exceeds the 8 MB limit.')
     const src=await matchLinkedImage(f,new Uint8Array(await file.arrayBuffer()))
     const native=sourcePMD?.pictures?.get(f.pictureId)
     if(native?.src===f.src)native.original=src
     linkedOriginals.set(f,src)
     img.src=src;load.textContent='Original loaded';load.disabled=true;render()
    })
   })
   load.disabled=!!linkedSource(f)
   $('contents').append(load)
  }
 }))
 $('contents').append(button('Place image…',()=>{$('popup').close();$('photo').click()}))
}
async function exportHTML(){
 const out=document.implementation.createHTMLDocument(doc.name)
 out.head.prepend(Object.assign(el('meta',''),{charset:'utf-8'}))
 const css=el('style','')
 css.textContent=Array.from(document.styleSheets).flatMap(s=>Array.from(s.cssRules,r=>r.cssText)).join('\n')+
 'body{overflow:auto;background:#aaa}.page{margin:20px auto;break-after:page}@media print{.page{margin:0}}'
 out.head.append(css)
 for(const p of doc.pages)out.body.append(draw(p))
 for(const node of out.querySelectorAll('[data-href]')){
  const link=out.createElement('a')
  link.href=node.dataset.href;link.rel='noopener noreferrer';link.title=link.href
  Object.assign(link.style,{position:'absolute',inset:0})
  node.append(link)
 }
 const a=el('a','')
 a.href=URL.createObjectURL(new Blob(['<!doctype html>',out.documentElement.outerHTML],{type:'text/html'}))
 a.download=doc.name+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 note('HTML export requested · Readers need the document fonts installed')
}
function customStyle(){
 const s=activeState()
 if(!s)return note('Select formatted text first')
 const name=prompt('Name for the selected character style')?.trim()
 if(!name)return
 change(()=>{doc.namedStyles=[...(doc.namedStyles||[]).filter(t=>t.name!==name),{name,style:styleOf(s.style)}]})
}
function defineColor(){
 const form=settingsForm('Define Colors','<label>Name<input name="label" required maxlength="60"></label><label>Color<input name="rgb" type="color"></label>',v=>{
  const name=v.get('label').trim()
  if(!name)return 'Enter a name'
  change(()=>{doc.swatches=[...(doc.swatches||[]).filter(t=>t.name!==name),{name,color:v.get('rgb')}]})
 })
 form.elements.rgb.value=current()?.color||'#000000'
}
function refreshSwatches(){
 colors.querySelectorAll('.namedColor').forEach(b=>b.remove())
 for(const {name,color} of doc.swatches||[]){
  const b=button('',()=>current()?.kind==='text'?formatText('color',color):modify({fill:color,color,stroke:current()?.kind==='line'?color:current()?.stroke}),name)
  b.className='namedColor';b.style.background=color;colors.append(b)
 }
}
function pasteMultiple(){
 if(!copied?.length)return note('Copy objects with the pointer tool first')
 values('Paste Multiple',[['count','Copies',3,1,100],['dx','Across (pt)',12,-2000,2000],['dy','Down (pt)',12,-2000,2000]],({count,dx,dy})=>{
  const items=[]
  for(let i=1;i<=count;i++){
   const groups=new Map()
   for(const src of copied){
    const f=separateCopy(src);f.x+=i*dx;f.y+=i*dy
    remapGroups(f,groups)
    items.push(f)
   }
  }
  change(()=>{sel=page().frames.push(...items)-items.length;setTool('pointer');pickedPage=page();picked=new Set(items);reflowAll()})
 })
}
function pageRange(){
 const n=doc.pages.length
 values('Remove Pages',[['start','First page',index+1,1,n],['end','Last page',index+1,1,n]],({start,end})=>{
  if(start>end)return 'The first page must precede the last page.'
  change(()=>{
   for(const p of doc.pages.slice(start-1,end))for(const f of p.frames)if(f.chain)detachFrame(f)
   doc.pages.splice(start-1,end-start+1)
   if(!doc.pages.length)doc.pages.push(blank())
   index=Math.min(start-1,doc.pages.length-1);sel=-1
  })
 })
}
function outline(kind){
 const lines=[]
 doc.pages.forEach((p,i)=>p.frames.forEach(f=>{
  if(kind==='Index'){
   for(const entry of f.indexTerms||[])lines.push(entry+'\t'+(i+1))
  }else if(f.kind==='text'&&f.text.trim()&&(f.size>=18||f.bold))lines.push(f.text.trim().split('\n')[0]+'\t'+(i+1))
 }))
 if(kind==='Index')lines.sort((a,b)=>a.localeCompare(b))
 dialog(kind,lines.length?lines.join('\n'):kind==='Index'?'Add index entries to text frames first.':'Headings are bold frames or frames set at 18 pt or larger.')
 if(lines.length)$('contents').append(button('Append as a new page',()=>{
  $('popup').close()
  change(()=>{const p=blank(page().w,page().h,page().margins),m=marginsOf(p)
   p.frames=[frame('text',m.left,m.top,p.w-m.left-m.right,p.h-m.top-m.bottom,lines.join('\n'),12)]
   index=doc.pages.push(p)-1;sel=0})
 }))
}
function configureMenus(m){
 const old={...m}
 const get=(name,prefix)=>old[name].find(([title])=>title.startsWith(prefix))
 const toggle=(key,label,fn=()=>{})=>[label,()=>{view[key]=!view[key];fn();note(label+' · '+(view[key]?'on':'off'))}]
 const type=(key,entries)=>entries.map(([name,value])=>[name,()=>formatText(key,value)])
 const preset=(key,entries)=>entries.map(value=>[value+'%',()=>modify({[key]:value},true)])
 const arrangeMenu=old.Element.slice(10,14)
 const align=['left','center','right','justify','Force Justify'].map(a=>[a,()=>alignParagraphs(a==='Force Justify'?'force':a)])
 const fonts=()=>Array.from(new Set([...Array.from($('fonts').options,o=>o.value),...anu.fonts.keys()])).map(f=>[f,()=>formatText('font',f)])
 const pdf=['Export PDF via Print…','printDoc'],html=['Export HTML…',exportHTML]
 m.File=[...old.File.slice(0,2),branch('Recent Publications',()=>recent.length?recent.map(f=>[f.name,()=>f.nativeToken!=null?openNative("/recent-pmd",{headers:{"X-Destination":f.nativeToken}}):openPublication(f).catch(e=>alert(e.message))]):[['Open…','openFile']]),
 ['New from Current PMD…',newFromCurrentPMD],['Close',()=>closeTab(activeTab)],
 ['Save','save','Ctrl+S'],['Save As…',chooseSaveFormat,'Ctrl+Shift+S'],
 ['Revert',()=>{if(!lastSaved||doc!==savedOwner)return note('Open or save this publication first');if(confirm('Restore the saved publication?'))change(()=>{doc=structuredClone(lastSaved);savedOwner=doc;index=0;sel=-1})}],
 old.File[4],branch('Export',[html,pdf,old.File[7]]),['Links Manager…',pictures],old.File[5],old.File[7],old.File[8],old.File[6]]
 m.Edit=[...old.Edit.slice(0,7),['Deselect All',()=>{document.activeElement.blur();window.getSelection().removeAllRanges();picked.clear();select(-1)},'Ctrl+Shift+A'],
 ['Paste Multiple…',pasteMultiple],['Paste Special · Plain Text…',async()=>{const s=activeState();if(!s)return note('Select a text frame');try{const t=await navigator.clipboard.readText();if(t&&current()===s.f)insert(s,t)}catch{note('Clipboard read unavailable')}}],
 ['Edit Story…',()=>storyEditor()],old.Edit[7]]
 m.Layout=[...['Go to','Insert Pages'].map(t=>get('Layout',t)),['Remove Pages…',pageRange],get('Layout','Sort'),
 ['Go Back',()=>navigate(visits,ahead),'Ctrl+PgUp'],['Go Forward',()=>navigate(ahead,visits),'Ctrl+PgDn'],
 ...['Column','Copy Master','Autoflow','Margin','Save Page','Apply Master','First','Previous','Next','Last','Duplicate'].map(t=>get('Layout',t))]
 m.Type=[branch('Font',fonts),branch('Size',[...[6,7,8,9,10,11,12,14,16,18,20,24,30,36,48,60,72].map(n=>[n+' pt',()=>formatText('size',n)]),old.Type[2]]),
 branch('Leading',[['Auto',()=>modify({leading:1.2},true)],...[9,10,12,14,16,18,24,36,48,60,72].map(n=>[n+' pt',()=>modify({leading:n/(current()?.size||12)},true)]),old.Type[3]]),
 branch('Type Style',[['Normal',()=>{for(const k of ['bold','italic','underline','strike'])formatText(k,false);formatText('script',false)}],...old.Type.slice(4,7),['Superscript',()=>scriptStyle('super')],['Subscript',()=>scriptStyle('sub')],['Fraction',formatFraction],['Strikethru',()=>formatText('strike')]]),
 ['Expert Kerning…',characterDialog],branch('Expert Tracking',type('tracking',[['Very Loose',100],['Loose',50],['Normal',0],['Tight',-25],['Very Tight',-50]])),
 branch('Horizontal Scale',preset('horizontalScale',[70,80,90,100,110,120,130])),old.Type[0],['Paragraph…',paragraphDialog],['Indents/Tabs…',paragraphDialog],
 ['Hyphenation',()=>modify({hyphenate:!current()?.hyphenate},true)],branch('Alignment',align),
 branch('Style',()=>[...Array.from(presets.children,b=>[b.textContent,()=>b.click()]),...(doc.namedStyles||[]).map(({name,style})=>[name,()=>{for(const [key,value] of Object.entries(style))if(value!==undefined)formatText(key,value)}])]),['Define Styles…',customStyle]]
 m.Element=[branch('Table',[['Convert to Independent Frames (New Copy)…',separateTableCopy],
 ['Select Aligned Row',()=>selectCellBand('y')],['Select Aligned Column',()=>selectCellBand('x')],['Calculate Column Total…',calculateTableTotal],
 ['Link Telugu Amount in Words…',linkAmountWords],
 ['Delete Row and Reflow',()=>reflowTableRow(false)],['Duplicate Row and Reflow',()=>reflowTableRow(true)]]),branch('Fill',[['None',()=>modify({fill:'transparent'})],['Paper',()=>modify({fill:'#ffffff'})],['Solid',()=>modify({fill:'#000000'})],old.Element[4]]),
 branch('Stroke',[...[0,.25,.5,1,2,4,6,8,12].map(w=>[w?w+' pt':'None',()=>modify({strokeWidth:w})]),old.Element[3]]),
 ['Fill and Stroke…',()=>paintDialog('fill')],branch('Frame',[old.Element[5],old.Element[6],['Frame Options…',frameOptions]]),
 branch('Arrange',arrangeMenu),old.Element[7],old.Element[2],...old.Element.slice(0,2),
 ['Lock Position',()=>modify({locked:true})],['Unlock',()=>modify({locked:false})],['Mask',()=>maskSelection()],['Rotate Mask…',rotateMask],['Unmask',()=>maskSelection(true)],
 branch('Image',[['Image Control…',imagePanel],old.Element[9]]),
 ['Polygon Settings…',()=>{const f=current();if(f?.kind!=='polygon'&&f?.shape!=='polygon')return note('Select a polygon');values('Polygon Settings',[['sides','Sides',f.sides||6,3,100],['star','Star inset (%)',f.star||0,0,95]],o=>{modify({...o,vertices:undefined})})}],
 ['Rounded Corners…',()=>{if(!current())return note('Select a rectangle');values('Rounded Corners',[['radius','Radius (pt)',current().radius||0,0,1000]],o=>{modify(o)})}],
 ['Link Info…',()=>dialog('Link Info',current()?.linkName||current()?.fileName||'No source filename for this object')],
 ['Non-Printing',()=>modify({nonprinting:!current()?.nonprinting})],['Remove Transformation',()=>modify({angle:0,crop:null,horizontalScale:100})],
 old.Element[8],old.Element[9],...old.Element.slice(14)]
 m.Utilities=[branch('Plug-ins',[['Bullets and Numbering…',listDialog],['Picture Palette…',pictures],html]),['Check PMD Folder…',checkPMDFolder],...old.Utilities.slice(0,3),
 ['Spelling…',()=>storyEditor(true)],['Index Entry…',()=>{const f=current();if(!f)return note('Choose a frame');const term=prompt('Index term')?.trim();if(term)change(()=>{(f.indexTerms??=[]).push(term)})}],
 ['Show Index…',()=>outline('Index')],['Create Index…',()=>outline('Index')],['Create TOC…',()=>outline('Table of Contents')],['Define Colors…',defineColor],...old.Utilities.slice(3)]
 m.View=[['Artwork on This Page…',artworkPalette],toggle('editArt','Select Background Artwork',()=>{
  sel=-1;picked.clear()
  if(view.editArt)setTool('pointer')
  render()
 }),toggle('masters','Display Master Items',render),toggle('nonprinting','Display Non-Printing Items',()=>{sel=-1;render()}),old.View[2],old.View[3],old.View[1],old.View[0],
 ['Entire Pasteboard',entireBoard,'Ctrl+Shift+0'],branch('Zoom To',levels.map(n=>[n+'%',()=>zoomAt(n)])),old.View[4],old.View[6],
 branch('Ruler Units',[['Inches','in'],['Centimeters','cm'],['Points','pt']].map(([name,u])=>[name,()=>{rulerUnit=u;rulers();note($('hRule').title)}])),
 toggle('snapRulers','Snap to Rulers'),toggle('zeroLock','Zero Lock'),old.View[5],toggle('snapGuides','Snap to Guides'),toggle('lockGuides','Lock Guides'),
 ['Clear Ruler Guides',()=>{if(!view.lockGuides)change(()=>page().guides=[]);else note('Unlock guides first')}],
 toggle('backGuides','Send Guides to Back',()=>$('workspace').classList.toggle('behind',view.backGuides)),
 ['Show / Hide Scroll Bars',()=>{desk.classList.toggle('noScroll');fit()}]]
 m.Window=[...old.Window,['Show Layers…',layersPanel],['Master Pages…',masterDialog],['Show Hyperlinks…',linkPanel],branch('Plug-in Palettes',[['Picture Palette…',pictures],['Script Manager',old.Utilities[4][1]]])]
 m.Help=[['Help Topics…',()=>dialog('Navigation','Drag with the Hand tool, middle mouse button, or hold Space outside text. Use Page Up / Down for pages and Ctrl+Page Up / Down for history. Drag from the ruler intersection to change zero. Double-click it to reset.')],...old.Help]
 for(const [title,entries] of Object.entries(m))if(entries.some(item=>!item))throw Error('Missing command in '+title)
}
function frameOptions(){
 const f=current();if(!f)return note('Select an object')
 if(f.locked)return note('Position locked')
 values('Frame Options',[['x','X (pt)',f.x,-10000,10000],['y','Y (pt)',f.y,-10000,10000],['w','Width (pt)',f.w,1,10000],['h','Height (pt)',f.h,1,10000]],obj=>{change(()=>{Object.assign(f,obj);reflowAll()})})
}
let lastSaved=null,savedOwner=null

function setupToolbar(){
 const h=document.querySelector('header'),title=$('title'),brand=h.querySelector('strong')
 const path=d=>'<path d="'+d+'"/>'
 const lines=path('M7 5h11M7 9h11M7 13h11M7 17h11')
 const pageIcon=path('M4 2h9l4 4v12H4zM13 2v5h4')
 const photo=path('M2 3h16v14H2zM3 15l5-6 3 3 2-2 5 5')+'<circle cx="13" cy="7" r="1"/>'
 const glyph=(t,n=15)=>'<text x="10" y="15" fill="#10274c" stroke="none" text-anchor="middle" font-size="'+n+'" font-family="Georgia" font-weight="bold">'+t+'</text>'
 const size=n=>()=>{const s=activeState();if(!s)return note('Select text first');formatText('size',Math.max(1,s.style.size+n))}
 const commands=[
 ['New','fresh',pageIcon],['Open','openFile',path('M2 16V4h6l2 2h6v3M2 16l3-7h14l-3 7z')],
 ['Save','save',path('M2 2h13l3 3v13H2zM5 2v6h9V2M5 18v-7h10v7M11 4v2')],
 ['Print','printDoc',path('M5 6V2h10v4M5 14H2V6h16v8h-3M5 11h10v7H5zM14 8h1')],
 ['Find',()=>findText(),'<circle cx="8" cy="8" r="5"/>'+path('M12 12l6 6')],
 ['Character Specs',characterDialog,glyph('A',18)],['Increase Font Size',size(1),glyph('A+',13)],['Decrease Font Size',size(-1),glyph('A−',13)],
 ['Spelling',()=>storyEditor(true),glyph('abc',10)+path('M6 16l3 2 6-4')],
 ['Fill and Stroke',()=>paintDialog('fill'),'<rect x="3" y="3" width="14" height="14" fill="#92b4dc"/>'+path('M3 17L17 3M3 11l8-8M9 17l8-8')],
 ['Paragraph Specs',paragraphDialog,glyph('¶',18)],['Indents / Tabs',paragraphDialog,path('M2 4v12M18 4v12M4 10h11m-4-4 4 4-4 4')],
 ['Bullets and Numbering',listDialog,lines+path('M2 5h2M2 9h2M2 13h2M2 17h2')],
 ['Outdent',()=>indent(-12),lines+path('M5 7l-4 4 4 4')],['Indent',()=>indent(12),lines+path('M1 7l4 4-4 4')],
 ['Insert Pages',()=>runCommand(menus.Layout[1][1]),pageIcon+glyph('+',13)],['Remove Pages',pageRange,pageIcon+glyph('−')],
 ['Frame Options',frameOptions,photo+path('M2 3l16 14M2 17L18 3')],
 ['Text Wrap',wrapDialog,path('M2 3h16M2 17h16M2 7h5M2 10h5M2 13h5M10 6h8v8h-8z')],
 ['Picture Palette',pictures,photo],['Place','photo',path('M2 2h11v12H2zM9 18h9V8m-5 5 5 5')],
 ['Image Control',imagePanel,glyph('◐',18)],['HTML Export',exportHTML,glyph('&lt;/&gt;',11)],
 ['Export PDF via Print',()=>$('printDoc').click(),glyph('PDF',9)],['Zoom In',()=>zoomStep(1),'<circle cx="10" cy="10" r="8"/>'+glyph('+')],
 ['Zoom Out',()=>zoomStep(-1),'<circle cx="10" cy="10" r="8"/>'+glyph('−')],
 ['Actual Size',()=>zoomAt(100),glyph('100',10)],['Fit in Window',()=>zoomAt(0),pageIcon+path('M1 10h18M4 7l-3 3 3 3M16 7l3 3-3 3')],
 ['Help Topics',menus.Help[0][1],glyph('?',18)]
 ]
 const controls=commands.map(([name,action,icon],i)=>{
  const b=typeof action==='string'&&$(action).parentElement===h?$(action):button('',()=>runCommand(action))
  b.title=name;b.setAttribute('aria-label',name);b.className='commandIcon'
  if([5,10,15,20,24].includes(i))b.classList.add('divider')
  b.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">'+icon+'</svg>'
  b.onmousedown=e=>e.preventDefault()
  return b
 })
 h.replaceChildren(...controls,$('undo'),$('redo'),title,brand)
}
window.addEventListener('DOMContentLoaded',()=>{setupToolbar();setupNavigation();fit()})


// Masks store the source outline in image-relative coordinates so resizing
// and duplication are reversible without resampling the image.
// Join one unbranched loop in either direction, allowing PMD coordinate rounding.
function closedMask(lines){
 if(lines.length<3||lines.length>200||lines.some(f=>f.kind!=='line'||f.backgroundId!=null||
  f.stroke!==lines[0].stroke||f.strokeType!==lines[0].strokeType||f.strokeWidth!==lines[0].strokeWidth||
  f.wrap||f.nonprinting||f.layer!==lines[0].layer))return
 const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<.11
 const remaining=lines.map(lineEnds),points=remaining.shift()
 while(remaining.length){
  const last=points.at(-1)
  const hits=remaining.filter(pair=>pair.some(p=>near(p,last)))
  if(hits.length!==1)return
  const pair=hits[0],next=pair.find(p=>!near(p,last))
  if(!next||remaining.length>1&&points.some(p=>near(p,next)))return
  points.push(next)
  remaining.splice(remaining.indexOf(pair),1)
 }
 if(!near(points.pop(),points[0]))return
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
 if(w<1||h<1)return
 return {...outlineShape('polygon',x,y,w,h),stroke:lines[0].stroke,strokeWidth:lines[0].strokeWidth,
  strokeType:lines[0].strokeType,vertices:points.map(p=>[(p.x-x)*100/w,(p.y-y)*100/h])}
}
// PMD polygon masks have straight edges. Sample quarter arcs within 0.05 pt
// where possible, staying below the 200-vertex native reader limit.
function roundedMask(shape){
 const {w,h}=shape,r=Math.min(shape.radius,w/2,h/2)
 const n=Math.min(49,Math.max(2,Math.ceil(Math.PI/4/Math.acos(1-Math.min(1,.05/r)))))
 const vertices=[]
 for(const [i,[x,y]] of [[w-r,r],[w-r,h-r],[r,h-r],[r,r]].entries()){
  for(let j=0;j<=n;j++){
   if(!j&&(i%2?h:w)===2*r)continue
   const a=(i-1+j/n)*Math.PI/2
   vertices.push([100*(x+r*Math.cos(a))/w,100*(y+r*Math.sin(a))/h])
  }
 }
 return {...shape,kind:'polygon',radius:0,vertices}
}
function maskSelection(remove=false){
 const items=selectedFrames(),img=items.find(f=>f.kind==='image')
 if(!img?.src)return note('Select a placed picture first')
 if(img.locked||img.group)return note('Unlock and ungroup the picture before changing its mask')
 if(remove){
  if(!img.mask)return note('This image has no mask')
  change(()=>{
   const {outline}=img.mask
   Object.assign(outline,PM.maskBounds(img))
   delete img.mask
   page().frames.splice(page().frames.indexOf(img)+1,0,outline);sel=page().frames.indexOf(img);picked.clear();reflowAll()
  })
  return
 }
 const outlines=items.filter(f=>f!==img)
 let shape=outlines.length===1?outlines[0]:closedMask(outlines)
 if(!shape||!['box','polygon','circle'].includes(shape.kind)||img.mask)
  return note('Select one picture and a shape or closed loop of matching lines')
 if(items.some(f=>f.group||f.locked))return note('Use ungrouped, unlocked objects')
 if(shape.kind==='box'&&shape.radius>0)shape=roundedMask(shape)
 if(shape.openPath)shape={...shape,openPath:false}
 const mask=PM.relativeMask(img,shape)
 const r=mask.rotation*Math.PI/180,c=Math.abs(Math.cos(r)),s=Math.abs(Math.sin(r))
 if(Math.abs((mask.x+mask.w/2-.5)*img.w)*2>=img.w+c*shape.w+s*shape.h||
    Math.abs((mask.y+mask.h/2-.5)*img.h)*2>=img.h+c*shape.h+s*shape.w)return note('Overlap the picture with the mask shape')
 change(()=>{
  img.mask=mask
  page().frames=page().frames.filter(f=>!outlines.includes(f))
  picked.clear();sel=page().frames.indexOf(img);reflowAll()
 })
}
function rotateMask(){
 const f=current()
 if(!f?.mask||f.locked||f.group)return note('Select one unlocked, ungrouped masked picture')
 values('Rotate Mask',[['angle','Mask angle on page (°)',PM.maskBounds(f).angle,-720,720]],({angle})=>{
  change(()=>{f.mask.rotation=angle-(f.angle||0)})
 })
}
function maskPath({outline,x,y,w,h,rotation=0},f){
 if(rotation%360){
  const a=rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  const cx=(x+w/2)*f.w,cy=(y+h/2)*f.h,rx=w*f.w/2,ry=h*f.h/2
  const pt=(x,y)=>[cx+c*x-s*y,cy+s*x+c*y].join(' ')
  if(outline.kind==='circle'){
   const arc=' A '+[rx,ry,rotation,0,1].join(' ')+' '
   return 'path("M '+pt(rx,0)+arc+pt(-rx,0)+arc+pt(rx,0)+' Z")'
  }
  const points=outline.kind==='polygon'?polygonPoints(outline):[[0,0],[100,0],[100,100],[0,100]]
  return 'polygon('+points.map(([x,y])=>pt((x/50-1)*rx,(y/50-1)*ry).split(' ').map(n=>n+'px').join(' ')).join(',')+')'
 }
 const pct=n=>100*n+'%'
 if(outline.kind==='circle')return 'ellipse('+pct(w/2)+' '+pct(h/2)+' at '+pct(x+w/2)+' '+pct(y+h/2)+')'
 if(outline.kind==='polygon')return 'polygon('+polygonPoints(outline).map(([a,b])=>pct(x+w*a/100)+' '+pct(y+h*b/100)).join(',')+')'
 return 'inset('+[y,1-x-w,1-y-h,x].map(pct).join(' ')+' round '+(outline.radius||0)+'px)'
}
function layersPanel(){
 dialog('Layers','Top layers appear first. Toggle visibility for editing and printing.')
 const list=doc.layers||[{name:'Layer 1',id:0}]
 const selection=selectedFrames()
 function again(action){
  $('popup').close()
  change(()=>{doc.layers=list;action();if(current()&&hiddenLayer(current()))sel=-1;reflowAll()})
  layersPanel()
 }
 for(const layer of [...list].reverse()){
  const row=el('div','layerRow')
  row.append(button(layer.hidden?'Show':'Hide',()=>again(()=>{layer.hidden=!layer.hidden})))
  const label=el('span','')
  label.textContent=layer.name+' ('+page().frames.filter(f=>(f.layer??0)===layer.id).length+')'
  row.append(label)
  const assign=button('Move here',()=>again(()=>{for(const f of selection)f.layer=layer.id}))
  assign.disabled=!selection.length;row.append(assign)
  const up=button('▲',()=>again(()=>{const i=list.indexOf(layer);list.splice(i,1);list.splice(i+1,0,layer)}),'Raise layer')
  up.disabled=layer===list.at(-1);row.append(up);$('contents').append(row)
 }
 $('contents').append(button('New Layer…',()=>{
  const name=prompt('Layer name','Layer '+(list.length+1))?.trim()
  if(name)again(()=>list.push({name,id:crypto.randomUUID()}))
 }))
}
function hiddenLayer(f){return doc.layers?.some(l=>l.id===(f.layer??0)&&l.hidden)}
function linkPanel(){
 const f=current()
 dialog('Hyperlinks','Select a frame to assign a web link. Links are clickable in HTML exports.')
 if(f){
  const input=el('input','');input.type='url';input.placeholder='https://';input.value=f.href||''
  $('contents').append(input,button('Apply',()=>{
   const url=input.value.trim()
   if(url&&(!input.checkValidity()||!/^https?:\/\//i.test(url)))return input.reportValidity()&&note('Use an HTTP or HTTPS address')
   $('popup').close();modify({href:url})
  }))
 }
 doc.pages.forEach((p,i)=>p.frames.forEach((item,j)=>{
  if(item.href)$('contents').append(button('Page '+(i+1)+' · '+item.href,()=>{$('popup').close();go(i);setTool('pointer');pickFrame(j,false)}))
 }))
}


// Keep the current publication in the editor and park inactive ones by reference.
const tabStates=[null],tabStrip=el('div','publications')
let activeTab=0
document.querySelector('main').before(tabStrip)
function unsavedTabs(){return dirty||tabStates.some(t=>t?.dirty)}
function parkTab(){
 document.activeElement.blur()
 tabStates[activeTab]={destination,doc,index,sel,past,future,sourcePMD,lastSaved,savedOwner,dirty,
  zoom:$('zoom').value,x:$('desk').scrollLeft,y:$('desk').scrollTop,back:[...visits],forward:[...ahead]}
}
function showTab(i){
 activeTab=i
 const t=tabStates[i]
 tabStates[i]=null
 ;({destination,doc,index,sel,past,future,sourcePMD,lastSaved,savedOwner,dirty}=t)
 $('zoom').value=t.zoom
 visits.splice(0,visits.length,...t.back);ahead.splice(0,ahead.length,...t.forward)
 picked.clear();pickedPage=null;selectionState=null;lastEdit=0
 paintTabs();render()
 if(t.x!=null){$('desk').scrollTo(t.x,t.y);rulers()}
}
function switchTab(i){
 if(i===activeTab)return
 parkTab();showTab(i)
}
function newFromCurrentPMD(){
 if(!sourcePMD||savingPMD)return note('Open a PMD and finish saving before making a copy')
 document.activeElement.blur()
 const copy=structuredClone(doc),origin=structuredClone(sourcePMD),at=index
 for(const [i,p] of doc.pages.entries())for(const [j,f] of p.frames.entries()){
  const image=linkedOriginals.get(f)
  if(image)linkedOriginals.set(copy.pages[i].frames[j],image)
 }
 copy.name+=' - Copy'
 origin.newCopy=true
 newTab(copy)
 sourcePMD=origin
 destination=null
 dirty=true
 if(at)go(at)
 paintTabs()
 note('Working copy · Save to a new PMD file. The source stays open in its own tab.')
}
// No tabs, destinations or file writes. Probe the native editing path, not
// the byte-for-byte shortcut used for a completely unchanged publication.
async function checkArchiveFile(file){
 const {next,origin}=await decodePublication(file)
 const frames=next.pages.flatMap(p=>p.frames)
 const warnings=[]
 const empty=next.pages.flatMap((p,i)=>p.emptyImport&&!p.frames.some(f=>!f.pasteboard)?[i+1]:[])
 const boardOnly=empty.filter(n=>next.pages[n-1].frames.length)
 const blank=empty.filter(n=>!next.pages[n-1].frames.length)
 if(boardOnly.length)warnings.push('Pasteboard frames only on '+boardOnly.join(', '))
 if(blank.length)warnings.push('No frames detected on '+blank.join(', '))
 if(next.pages.some(p=>/<(?:svg:)?(?:polygon|polyline|rect|ellipse|path|line|image)\b/.test((p.frames.some(f=>f.backgroundId!=null&&!f.pasteboard)?'':p.art||'')+
   (p.frames.some(f=>f.backgroundId!=null&&f.pasteboard)?'':p.boardArt||''))))
  warnings.push('Background artwork')
 if(frames.some(f=>f.linkName))warnings.push('Check external images')
 const info={pages:next.pages.length,frames:new Set(frames).size,warnings}
 const story=frames.find(f=>f.kind==='text'&&!f.pasteboard&&!f.cell&&!f.chain&&f.text.trim()&&f.text.length<65532)
 const drawing=frames.find(f=>['line','box','circle','polygon','image'].includes(f.kind)&&!f.pasteboard&&!f.group&&f.backgroundId==null)
 const other=!story&&!drawing&&frames.find(f=>!f.pasteboard&&!f.cell)
 if(!story&&!drawing&&!other)return {...info,result:'Opened only · no eligible object'}
 if(story){
  const runs=structuredClone(runsOf(story)),r=runs[0]
  r.text+=anu.fonts.has(r.font)?'\uf031':'1'
  putRuns(story,runs)
 }
 if(drawing)drawing.x+=1
 if(other)for(const f of new Set(frames)){
  if(f===other||other.group&&f.group===other.group)f.x+=1
 }
 try{
  const bytes=await encodePublication(next,origin,true)
  const {next:round}=await decodePublication(new File([bytes],file.name))
  if(round.pages.length!==info.pages)throw Error('Page count changed')
  for(const [i,p] of next.pages.entries()){
   const q=round.pages[i]
   if(Math.abs(q.w-p.w)>.1||Math.abs(q.h-p.h)>.1||q.frames.length!==p.frames.length)
    throw Error('Page '+(i+1)+' dimensions or object count changed')
   for(const [j,f] of p.frames.entries()){
    const g=q.frames[j]
    if(f.kind!==g.kind||f.text!==g.text||!!f.mask!==!!g.mask||!!f.group!==!!g.group||!!f.chain!==!!g.chain||
      ['x','y','w','h','angle'].some(k=>Math.abs((g[k]||0)-(f[k]||0))>.16))
     throw Error('Page '+(i+1)+', frame '+(j+1)+' differs after reopening')
   }
  }
  return {...info,result:'Reopened · '+[story&&'text edit',drawing&&(drawing.kind==='image'?'image move':'drawing move'),
   other&&(other.group?'group move':'frame move')].filter(Boolean).join(' + ')}
 }catch(e){return {...info,result:'Check save · '+e.message}}
}
function checkPMDFolder(){
 dialog('Check PMD folder','Choose a folder of trusted publications. Akshara tests edits in memory, including subfolders. No PMDs are written. Results cover Akshara only. Inspect layout separately in PageMaker.')
 const root=$('contents'),input=document.createElement('input')
 input.type='file';input.webkitdirectory=true;input.multiple=true;input.hidden=true
 const choose=button('Choose folder…',()=>input.click()),status=el('p',''),report=el('textarea','')
 report.readOnly=true;report.rows=12;report.style.width='100%';report.hidden=true
 let stop=false
 const cancel=button('Stop after this file',()=>{stop=true;cancel.disabled=true})
 cancel.hidden=true
 root.append(input,choose,cancel,status,report)
 input.onchange=async()=>{
  const files=Array.from(input.files).filter(f=>/\.pmd$/i.test(f.name))
  if(!files.length){status.textContent='No PMDs in this folder.';return}
  choose.disabled=true;stop=false;cancel.hidden=cancel.disabled=false
  const lines=['File\tPages\tFrames\tResult\tReview']
  let flagged=0
  for(const [i,file] of files.entries()){
   if(stop||!status.isConnected||!$('popup').open)break
   status.textContent='Checking '+(i+1)+' / '+files.length+' · '+file.name
   let row
   try{row=await checkArchiveFile(file)}
   catch(e){row={result:'Check open · '+e.message,warnings:[]}}
   if(row.warnings.length||!row.result.startsWith('Reopened'))flagged++
   lines.push([file.webkitRelativePath||file.name,row.pages,row.frames,row.result,row.warnings.join('; ')]
    .map(x=>String(x??'').replace(/[\t\r\n]/g,' ').replace(/^[=+@-]/,"'$&")).join('\t'))
   if(i%10===0){report.hidden=false;report.value=lines.join('\n')}
  }
  report.hidden=false;report.value=lines.join('\n')
  status.textContent=(lines.length-1)+' of '+files.length+' checked · '+flagged+' need review. Select and copy the report below.'
  choose.disabled=false;cancel.hidden=true;input.value=''
 }
}
function newTab(publication,opening=false){
 const reuse=opening&&!dirty&&!sourcePMD&&!lastSaved&&doc.name==='Untitled'&&doc.pages.length===1&&!page().frames.length&&!page().art
 if(!reuse)parkTab()
 const i=reuse?activeTab:tabStates.length
 tabStates[i]={doc:publication,index:0,sel:-1,past:[],future:[],sourcePMD:null,lastSaved:null,savedOwner:null,dirty:false,zoom:'0',back:[],forward:[]}
 showTab(i)
}
function closeTab(i){
 if((i===activeTab?dirty:tabStates[i].dirty)&&!confirm('Close this publication without saving changes?'))return
 if(i!==activeTab)parkTab()
 tabStates.splice(i,1)
 if(!tabStates.length){activeTab=0;dirty=false;sourcePMD=null;lastSaved=null;doc={name:'Untitled',pages:[blank()]};index=0;newTab(doc,true);return}
 showTab(Math.min(activeTab-(i<activeTab?1:0),tabStates.length-1))
}
function paintTabs(){
 document.body.classList.toggle('multiDoc',tabStates.length>1)
 tabStrip.replaceChildren()
 if(tabStates.length<2)return
 tabStates.forEach((t,i)=>{
  const name=(t?.doc||doc).name
  const b=button((i+1)+' · '+name,()=>switchTab(i),name)
  b.classList.toggle('active',i===activeTab)
  tabStrip.append(b,button('×',()=>closeTab(i),'Close '+name))
  if(i===activeTab)b.scrollIntoView({inline:'nearest',block:'nearest'})
 })
}
window.addEventListener('keydown',e=>{
 if(!e.ctrlKey||document.querySelector('dialog[open]'))return
 if(e.key==='Tab'){
  e.preventDefault();e.stopImmediatePropagation()
  switchTab((activeTab+tabStates.length+(e.shiftKey?-1:1))%tabStates.length)
 }else if(e.key.toLowerCase()==='m'&&current()?.kind==='text'){
  e.preventDefault();e.stopImmediatePropagation();indent(e.shiftKey?-12:12)
 }
},true)

const indentPins=['firstLine','leftIndent','rightIndent'].map((key,i)=>{
 const pin=el('div','indentPin '+key)
 pin.title=['First line','Left indent','Right indent'][i]
 pin.hidden=true;$('workspace').append(pin)
 pin.onpointerdown=e=>{
  e.preventDefault();e.stopPropagation()
  const f=current(),start=f[key]||0,unit=scale*(f.horizontalScale||100)/100
  pin.setPointerCapture(e.pointerId)
  let value=start
  pin.onpointermove=m=>{
   const left=f.leftIndent||0,right=f.rightIndent||0,first=f.firstLine||0
   const min=i===0?-left:i===1?Math.max(0,-first):0
   const max=f.w/unit*scale-10-(i===0?left+right:Math.max(0,first)+(i===1?right:left))
   value=Math.max(min,Math.min(max,Math.round(start+(m.clientX-e.clientX)/unit*(i===2?-1:1))))
   rulerMarks({...f,[key]:value});note(pin.title+' · '+Math.round(value)+' pt')
  }
  pin.onpointerup=pin.onpointercancel=end=>{
   pin.onpointermove=pin.onpointerup=pin.onpointercancel=null
   if(end.type==='pointerup'&&current()===f&&start!==value)change(()=>{f[key]=value;reflowAll()})
   else rulerMarks()
  }
 }
 return pin
})
function rulerMarks(f=current()){
 const box=$('sheet').querySelector('.frame.selected')?.getBoundingClientRect()
 for(const [rule,pos,len] of [[$('hRule'),'left','width'],[$('vRule'),'top','height']]){
  rule.style.setProperty('--from',box?box[pos]-rule.getBoundingClientRect()[pos]+'px':'0px')
  rule.style.setProperty('--extent',box?box[len]+'px':'0px')
 }
 const origin=$('workspace').getBoundingClientRect()
 indentPins.forEach((pin,i)=>{
  pin.hidden=!box||!box.width||f?.kind!=='text'||!!f.angle||!$('hRule').offsetWidth
  if(pin.hidden)return
  const unit=scale*(f.horizontalScale||100)/100
  const x=(i===2?box.right-(f.rightIndent||0)*unit:box.left+((f.leftIndent||0)+(i===0?f.firstLine||0:0))*unit)-origin.left
  pin.hidden=x<19||x>origin.width;pin.style.left=x+'px'
 })
}
const rulerReadout=el('span','rulerReadout')
$('info').before(rulerReadout)
$('desk').addEventListener('pointermove',e=>{
 const b=$('sheet').getBoundingClientRect(),{points,tick}=rulerGrid()
 const x=((e.clientX-b.left)/scale-view.zeroX)/points,y=((e.clientY-b.top)/scale-view.zeroY)/points
 // Mirror the pointer in the control palette. Only explicit field edits move frames.
 if(!e.buttons){
  for(const [id,v] of [['x',x],['y',y]]){
   const field=$(id)
   if(document.activeElement!==field){
    field.value=v.toFixed(4);field.title='Pointer · '+rulerUnit
    field.classList.add('livePosition')
   }
  }
 }
 rulerReadout.textContent='X '+x.toFixed(4)+'  Y '+y.toFixed(4)+' '+rulerUnit+'  ·  Δ '+tick+' '+rulerUnit
 $('hRule').style.setProperty('--cursor',e.clientX-$('hRule').getBoundingClientRect().left+'px')
 $('vRule').style.setProperty('--cursor',e.clientY-$('vRule').getBoundingClientRect().top+'px')
 if(e.buttons)rulerMarks()
})
$('desk').addEventListener('pointerleave',()=>{
 for(const id of ['x','y']){
  const field=$(id)
  if(field.classList.contains('livePosition')){
   field.value=current()?.[id]??'';field.title='Frame position · pt'
   field.classList.remove('livePosition')
  }
 }
 rulerReadout.textContent=''
 for(const id of ['hRule','vRule'])$(id).style.removeProperty('--cursor')
})
