'use strict'
// Font resources stay in the user's AnuSM directory, outside saved publications.
const anu = {fonts:new Map(),keys:{},lastFont:''}
function syncAnuFont(font){
 if(anu.fonts.has(font))anu.lastFont=font
 $('anuFont').value=legacyMode()?anu.lastFont:''
}
const resources = fetch('/legacy').then(r=>r.json()).then(data=>{
 anu.keys=data.keys
 data.fonts.forEach((name,i)=>{
  const face=new FontFace(name,'url(/font/'+i+')')
  document.fonts.add(face)
  anu.fonts.set(name,face)
  $('fonts').append(new Option(name))
  $('anuFont').append(new Option(name,name))
 })
 if(!anu.fonts.size)return
 const inactive=new Option('Choose an Anu font…','')
 inactive.disabled=true
 $('anuFont').prepend(inactive)
 anu.lastFont=anu.fonts.has('AnupamaThin')?'AnupamaThin':data.fonts[0]
 $('anu').hidden=false
 $('anuCount').textContent=data.fonts.length+' local Anu fonts'
 for(const [id,name] of Object.entries({apple:'Apple',doe:'DOE Phonetic',modular:'Modular (beta)',roma:'Roma (beta)'})){
  if(anu.keys[id]){
   const opt=new Option('Anu 6 · '+name,'anu-'+id)
   $('keys').insertBefore(opt,$('keys').querySelector('[value="apple"]'))
  }
 }
 for(const id of Object.keys(anu.keys).filter(k=>k.includes('_')).sort()){
  $('keys').append(new Option('Anu 6 · '+id.replace('_',' ')+' (beta)','anu-'+id))
 }
 if(anu.keys.apple&&$('keys').value==='system'&&!document.querySelector('#sheet .selected .body')){
  $('keys').value='anu-apple'
 }
 syncAnuFont()
}).catch(()=>note('Anu resources unavailable'))
const legacyMode=()=>$('keys').value.startsWith('anu-')
function textStyle(node,run,ratio=1){
 Object.assign(node.style,{fontFamily:JSON.stringify(run.font)+', "Nirmala UI", AksharaFallback, "Noto Sans Armenian", "Noto Sans Brahmi", "Noto Sans Ethiopic", "Noto Sans Georgian", "Noto Sans Hebrew", "Noto Sans Khmer", "Noto Sans Lao", "Noto Sans Myanmar", sans-serif',
  fontSize:run.size*ratio*(run.script ? .65 : 1)+'px',fontWeight:run.bold?'bold':'normal',
  fontStyle:run.italic?'italic':'normal',color:run.color,
  letterSpacing:run.tracking?run.tracking/1000+'em':'normal',fontKerning:run.kern||'auto',
  verticalAlign:((run.rise||0)+run.size*(run.script==='super' ? .35 : run.script==='sub'?-.2:0))*ratio+'px',fontVariantCaps:run.caps==='small-caps'?'small-caps':'normal',
  textTransform:run.caps==='uppercase'?'uppercase':'none',
  textDecoration:[run.underline?'underline':'',run.strike?'line-through':''].join(' ').trim()||'none'})
}
// All scripts load from bundled fonts, including on a first offline launch.
const extraHashes={
 "Armenian": "wzMqv+KYAYUX1/W2h6nA9ckvFj6pJY8jk06qepN49A4=",
 "Brahmi": "nFu2HvhCcB6o59ueY8zApVhfC5DhQ2e4HM0s2wogriM=",
 "Ethiopic": "46gcpm621rGlCih8HboYGVVB9p4Jhvi0mkJliqWS/w0=",
 "Georgian": "s2q2HL3YIP/TL5V/cE9b8MU2Veggt6ZAAQkQWJGaEaY=",
 "Hebrew": "p/oW//snvtsGCghmJnwp6YWa65whzDP1s6r26wYuyoU=",
 "Khmer": "XB7AaDUvHh/o56MhgjA2DQVOEE03fvQMBCOxfDTDwlk=",
 "Lao": "SmTUCFCZCZKRPUvkSy6HqT1S92iCwfDAdV7csS7FeqI=",
 "Myanmar": "ndK8dqgiqXTvzoA6SwcwLRTQHVwfqeM6JY0VqctROn0="
}
const scriptPatterns=Object.keys(extraHashes).map(name=>[name,new RegExp('\\p{Script='+name+'}','u')])
const languageJobs=new Map()
async function loadLanguage(name){
 const family='NotoSans'+name
 const reply=await fetch('/languages/'+family+'.ttf')
 if(!reply.ok)throw Error('Font unavailable')
 const bytes=await reply.arrayBuffer()
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 if(btoa(String.fromCharCode(...hash))!==extraHashes[name]){
  throw Error('Invalid language font')
 }
 const face=await new FontFace('Noto Sans '+name,bytes).load()
 document.fonts.add(face)
 $('fonts').append(new Option(face.family))

}
function ensureLanguages(text){
 if(!window.aksharaDesktop||!text)return
 for(const [name,pattern] of scriptPatterns){
  if(languageJobs.has(name)||!pattern.test(text))continue
  const job=loadLanguage(name).catch(()=>{
   note(name+' · Using system fonts until the language font is available')
   setTimeout(()=>languageJobs.delete(name),60000)
  })
  languageJobs.set(name,job)
 }
}
// Saved composition is a display cache, never additional story characters.
// Let the live compositor take over when the text or geometry changes.
const savedComposition=new WeakMap()
const cellMetrics=new WeakMap()
function compositionKey(f){
 return JSON.stringify([f.w,f.h,f.leading,f.autoLeading,f.firstLine,f.leftIndent,f.rightIndent,
  f.horizontalScale,f.align,f.lineAlign,f.paragraphs,f.headingAlign,f.forceJustify,f.tabStop,runsOf(f)])
}
function rememberComposition(f,lines){
 if(!lines.length||lines.length>1024||f.text.length>65535)return
 let pos=0,height=0
 for(const [length,advance,left,width] of lines){
  if(!advance&&(!pos||f.text[pos-1]!=='\t')||left+width>f.w+1)return
  const end=pos+length
  if(!length||advance<0||end>f.text.length||f.text.slice(pos,end-1).includes('\n'))return
  pos=end;height+=advance
 }
 if(pos===f.text.length&&height<=f.h+1)
  savedComposition.set(f,{key:compositionKey(f),lines})
}
function paintStory(body,f,wrapSource=wrapPage(f)){
 body.classList.remove('nativeComposition')
 paragraphStyle(body,f)
 const fixed=(f.fixedLeading||f.leadPt)&&!f.cell
 body.classList.toggle('fixedLeading',!!fixed)
 if(!fixed)body.style.lineHeight=f.leading||1.4
 if(fixed){
  const height=f.leadPt?Math.min(...runsOf(f).map(r=>r.leadPt||f.size*f.leading)):f.size*f.leading
  body.style.lineHeight=height*(f.fitRatio||1)+'px'
 }
 ensureLanguages(f.text)
 const ratio=f.fitRatio||1
 body.classList.toggle('naturalText',!!(f.imported&&!f.cell&&!f.pasteboard&&!f.chain&&ratio===1))
 textStyle(body,{...f,script:undefined},ratio)
 body.replaceChildren()
 function append(parent,runs){
  for(const r of runs){
   const span=document.createElement('span')
   span.textContent=r.text;span.dataset.font=r.font
   textStyle(span,r,ratio)
   if(r.leadPt&&!f.cell)span.style.lineHeight=r.leadPt*ratio+'px'
   parent.append(span)
  }
 }
 const cell=f.cell&&cellMetrics.get(f)
 if(cell&&cell.key===compositionKey(f)&&ratio===1){
  // Preserve nominal type size and baseline in compact recovered fields.
  body.style.lineHeight=cell.height+'px'
 }
 const saved=savedComposition.get(f)
 if(saved&&!f.cell&&!f.hyphenate&&saved.key===compositionKey(f)&&
    !wrapSource?.frames.some(g=>g.wrap)&&!wrapSource?.spreadWith){
  // PageMaker stores tab fields as separate fragments with zero vertical advance.
  // Measure the complete set before applying widths, independent of canvas zoom.
  const probe=el('div','frame'),holder=el('div','body')
  probe.style.cssText='position:fixed;visibility:hidden;left:-25000px;top:0'
  probe.append(holder)
  let pos=0,row
  const fields=[]
  for(const [length,advance,left,width,baseline] of saved.lines){
   const end=pos+length,hard=f.text[end-1]==='\n'
   if(advance){
    row=el('span','nativeLine')
    const h=advance*ratio+'px'
    Object.assign(row.style,{display:'block',position:'relative',height:h,lineHeight:h,
     textIndent:'0',textAlign:'left',textAlignLast:'auto',whiteSpace:'pre',tabSize:'0'})
    row.style.setProperty('--baseline',Math.min(advance,baseline||advance*.8)*ratio+'px')
    holder.append(row)
   }
   const field=el('span','nativeField')
   Object.assign(field.style,{position:'absolute',top:'0',left:left*ratio+'px',width:'max-content',transformOrigin:'left top'})
   append(field,sliceRuns(f,pos,end-Number(hard)))
   // PMD advances already include leading. Avoid adding another line box
   // for a font whose ascent extends beyond its nominal em.
   for(const span of field.children)span.style.lineHeight='0'
   field.style.fontSize='0';field.style.lineHeight='0'
   if(hard){
    const sep=el('span','paragraphBreak')
    sep.textContent='\n';field.append(sep)
   }
   row.append(field)
   fields.push([field,width*ratio])
   pos=end
  }
  document.body.append(probe)
  const scales=fields.map(([field,width])=>width/field.getBoundingClientRect().width)
  probe.remove()
  body.style.paddingLeft=body.style.paddingRight='0'
  body.classList.add('nativeComposition')
  fields.forEach(([field],i)=>{
   if(scales[i]>=.65&&scales[i]<=1.4){
    // Transforms alone leave the unscaled box in scrollWidth.
    field.style.width='0'
    field.style.transform='scaleX('+scales[i]+')'
   }
  })
  body.append(...holder.children)
  return
 }
 // A tab-delimited label followed by a colon uses a hanging value column.
 // Keep the original tabs in the DOM for selection, editing and PMD byte offsets.
 const labelPattern=/^\t[^\t\n]{1,32}\t[ \t]*(?=[:\uf03a])/
 const labels=f.imported&&!f.cell&&!f.tabStop&&f.text.split('\n').filter(s=>labelPattern.test(s)).length>=2
 if((!f.imported&&f.text.includes('\n'))||labels||f.lineAlign||f.paragraphs?.length>1&&!f.cell){
  const alignments=paragraphAlignments(f),lines=f.text.split('\n')
  let pos=0
  body.style.textIndent='0'
  lines.forEach((line,i)=>{
   const row=el('div','storyParagraph'),align=alignments[i]||f.align||'left'
   row.style.textAlign=align==='force'?'justify':align
   row.style.textAlignLast=align==='force'?'justify':'auto'
   row.style.textIndent=(f.firstLine||0)+'px'
   const label=labels&&line.match(labelPattern)?.[0]
   if(label){
    const step=Math.min(36,f.w/5)
    Object.assign(row.style,{paddingLeft:3*step+'px',textAlign:'left',textIndent:'0',tabSize:'0'})
    const key=el('span','tabLabel')
    Object.assign(key.style,{display:'inline-block',marginLeft:-2*step+'px',width:2*step+'px',whiteSpace:'pre'})
    append(key,sliceRuns(f,pos,pos+label.length))
    row.append(key)
    append(row,sliceRuns(f,pos+label.length,pos+line.length))
   }else append(row,sliceRuns(f,pos,pos+line.length))
   if(!line)row.append(document.createElement('br'))
   if(i+1<lines.length){
    const sep=el('span','paragraphBreak')
    sep.textContent='\n';row.append(sep)
   }
   body.append(row);pos+=line.length+1
  })
 }else if(f.headingAlign&&f.text.includes('\n')){
  const boundary=f.text.indexOf('\n')+1
  const heading=el('span','storyHeading')
  heading.style.textAlign=f.headingAlign
  append(heading,sliceRuns(f,0,boundary))
  body.append(heading)
  append(body,sliceRuns(f,boundary,f.text.length))
 }else if(f.runs?.length)append(body,f.runs)
 else if(f.rise||f.script)append(body,[f])
 else body.textContent=f.text
 if(cell?.tracking&&cell.key===compositionKey(f)&&ratio===1){
  if(body.children.length)for(const span of body.children)span.style.letterSpacing=cell.tracking+'px'
  else body.style.letterSpacing=cell.tracking+'px'
 }
 wrapStory(body,f,wrapSource)
 if(!f.tabStop&&f.imported&&f.text.includes('\t')){
  body.style.tabSize='1.35em'
  body.style.textJustify='inter-word'
 }
}
function legacyChart(t){
 const mode=$('keys').value.slice(4),rules=anu.keys[mode]
 const title=document.createElement('p')
 title.textContent='Local Anu 6 · Normal and Shift · '+Object.keys(rules).length+' rules'
 t.append(title)
 for(const row of ['1234567890-=','qwertyuiop[]',"asdfghjkl;'","zxcvbnm,./"]){
  const line=el('div','')
  for(const k of row){
   const cap=el('kbd','');cap.append(k)
   for(const key of [k,shifts[baseKeys.indexOf(k)]||k.toUpperCase()]){
    const glyph=el('div','')
    glyph.style.fontFamily=JSON.stringify($('anuFont').value)
    glyph.style.fontSize='25px'
    glyph.textContent=(rules[key]||[]).filter(c=>c>32).map(c=>String.fromCharCode(c+0xf000)).join('')||'–'
    cap.append(glyph)
   }
   line.append(cap)
  }
  t.append(line)
 }
 if(['apple','doe'].includes(mode))t.append('తెలుగు   →   '+(mode==='apple'?'s u a i x i':'l z n g i g'))
}
// Fit once on import. Preserve the original type sizes and expose any adjustment.
async function fitStories(publication,importing){
 await resources
 const fonts=new Set()
 for(const p of publication.pages)for(const f of p.frames){
  for(const r of f.runs||[f])if(anu.fonts.has(r.font))fonts.add(r.font)
 }
 await Promise.all([...fonts].map(name=>anu.fonts.get(name).load()))
 if(!importing)return 0
 const probe=el('div','frame')
 probe.style.cssText='position:fixed;visibility:hidden;left:-25000px;top:0'
 document.body.append(probe)
 let fitted=0
 try{
  const seen=new Set()
  for(const p of publication.pages)for(const f of p.frames){
   if(!f.imported||seen.has(f))continue
   seen.add(f)
   const body=el('div','body')
   probe.style.width=f.w+'px';probe.style.height=f.h+'px'
   body.style.lineHeight=f.leading;body.style.textAlign=f.align
   probe.replaceChildren(body)
   // Measure visible content only. Preserve trailing returns in the story.
   let measured=f
   const end=f.text.trimEnd().length
   if(!end)continue
   if(end<f.text.length&&!f.chain&&!savedComposition.has(f)){
    measured={...f}
    putRuns(measured,sliceRuns(f,0,end))
   }
   delete measured.fitRatio
   paintStory(body,measured)
   const over=()=>{
    if(body.scrollWidth>body.clientWidth)return true
    if(!body.classList.contains('nativeComposition'))return body.scrollHeight>body.clientHeight
    return Array.from(body.children).reduce((h,row)=>h+parseFloat(row.style.height),0)>f.h+.05
   }
   // Recovered cells have two points of inset on each edge. Keep a
   // single line at the specified size when modest tracking will suffice.
   if(over()&&f.cell&&f.tableSource&&f.text.length>1&&!/[\n\t]/.test(f.text)&&
      f.h>=.95*f.size&&runsOf(f).every(r=>r.size===f.size&&!r.tracking&&anu.fonts.has(r.font))){
    const width=body.style.width,space=body.style.whiteSpace
    body.style.whiteSpace='pre';body.style.width='max-content'
    const natural=body.getBoundingClientRect().width
    body.style.width=width;body.style.whiteSpace=space
    const tracking=Math.min(0,(f.w-natural-.4)/f.text.length)
    if(tracking>=-.04*f.size){
     cellMetrics.set(f,{key:compositionKey(f),height:Math.min(f.h,f.leading*f.size),tracking})
     paintStory(body,f)
     if(over()){cellMetrics.delete(f);body.style.lineHeight=f.leading;paintStory(body,f)}
    }
   }
   // A short headline can still exceed the available width or height.
   if(!over())continue
   let lo=.25,hi=1
   for(let i=0;i<8;i++){
    measured.fitRatio=(lo+hi)/2;paintStory(body,measured)
    if(over())hi=measured.fitRatio;else lo=measured.fitRatio
   }
   f.fitRatio=lo;fitted++
  }
 }finally{probe.remove()}
 return fitted
}
