'use strict'
// Formatting and keyboard state use UTF-16 offsets, independent of DOM span boundaries.
let tool='text',selectionState=null,preferredAnu='anu-apple',preferredUnicode='system'
const styles=['font','size','color','bold','italic','underline','keyboard','tracking','rise','kern','caps','strike','script','leadPt']
const bindings=new Map()
try{for(const [font,layout] of Object.entries(JSON.parse(localStorage.getItem('anuBindings')||'{}')))bindings.set(font,layout)}catch{}
function matchingKeyboard(style){
 const id=style.keyboard||bindings.get(style.font)
 if(id&&anu.keys[id.slice(4)])return id
 return preferredAnu
}
const styleOf=r=>Object.fromEntries(styles.map(k=>[k,r[k]]))
const runsOf=f=>f.runs?.length?f.runs:[{...styleOf(f),text:f.text}]
function automaticLeading(){
 const f=current()
 if(f?.kind!=='text'||f.cell)return note('Select a text frame')
 change(()=>{
  clearRunLeading(f)
  delete f.fixedLeading
  f.autoLeading=true
  f.leading=1.2
  reflowAll()
 })
}
function clearRunLeading(f){
 delete f.autoLeading
 delete f.leadPt
 if(f.runs)putRuns(f,f.runs.map(({leadPt,...r})=>r))
}
function sliceRuns(f,from,to){
 let offset=0,out=[]
 for(const r of runsOf(f)){
  const value=r.text.slice(Math.max(0,from-offset),Math.max(0,to-offset))
  if(value)out.push({...r,text:value})
  offset+=r.text.length
 }
 return out
}
function putRuns(f,runs){
 const fixedPoints=f.fixedLeading&&f.size*f.leading
 const list=[]
 for(const r of runs){
  if(!r.text)continue
  const last=list.at(-1)
  if(last&&styles.every(k=>last[k]===r[k]))last.text+=r.text
  else list.push({...r})
 }
 f.text=list.map(r=>r.text).join('')
 // Keep the frame's summary typeface in sync when a run is deleted.
 if(list.length)Object.assign(f,styleOf(list.reduce((best,r)=>r.text.length>best.text.length?r:best)))
 if(fixedPoints&&f.size&&Math.abs(f.size*f.leading-fixedPoints)>.001)f.leading=fixedPoints/f.size
 if(list.length>1)f.runs=list
 else delete f.runs
}
function styleAt(f,pos){
 for(const run of runsOf(f)){
  if(pos<run.text.length)return styleOf(run)
  pos-=run.text.length
 }
 return styleOf(runsOf(f).at(-1))
}
function paragraphIndex(f,offset){
 return f.text.slice(0,offset).split('\n').length-1
}
function paragraphAlignments(f){
 if(f.lineAlign)return [...f.lineAlign]
 let start=0,run=0,limit=f.paragraphs?.[0]?.length||0
 return f.text.split('\n').map((line,i)=>{
  while(start>=limit&&run+1<(f.paragraphs?.length||0))limit+=f.paragraphs[++run].length
  const align=f.paragraphs?.[run]?.align||(i===0&&f.headingAlign)||f.align||'left'
  start+=line.length+1
  return align
 })
}
function shiftParagraphs(f,start,end,value){
 if(!f.lineAlign&&!f.paragraphs&&!f.headingAlign)return
 const lines=paragraphAlignments(f),i=paragraphIndex(f,start)
 const count=value.split('\n').length-1
 lines.splice(i+1,paragraphIndex(f,end)-i,...Array(count).fill(lines[i]))
 if(lines.length!==f.text.split('\n').length||f.lineAlign)f.lineAlign=lines
}
function alignParagraphs(value){
 const s=tool==='text'?activeState():null
 if(!s){
  const selected=selectedFrames().filter(f=>f.kind==='text')
  if(!selected.length)return
  change(()=>{
   for(const f of selected){
    f.align=value==='force'?'justify':value;f.forceJustify=value==='force'
    delete f.lineAlign;delete f.headingAlign
    for(const para of f.paragraphs||[])para.align=f.align
   }
   reflowAll()
  })
  return
 }
 const {f,start,end}=s,lines=paragraphAlignments(f)
 const first=paragraphIndex(f,start),last=paragraphIndex(f,Math.max(start,end-1))
 remember()
 lines.fill(value,first,last+1)
 f.lineAlign=lines;f.align=lines[0]==='force'?'justify':lines[0]
 delete f.headingAlign;delete f.forceJustify
 showEdit(s,start,end,s.style)
}
$('align').onchange=()=>alignParagraphs($('align').value)
function readRange(body){
 const s=getSelection()
 if(!s.rangeCount||!body.contains(s.anchorNode)||!body.contains(s.focusNode))return null
 const r=s.getRangeAt(0),prefix=document.createRange()
 prefix.selectNodeContents(body);prefix.setEnd(r.startContainer,r.startOffset)
 const start=prefix.toString().length
 return {start,end:start+r.toString().length}
}
function selectRange(body,start,end=start){
 body.focus({preventScroll:true})
 const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT)
 const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode)
 function at(n){
  for(const t of nodes){
   if(n===t.length&&t.parentNode.classList.contains('paragraphBreak')){n=0;continue}
   if(n<=t.length)return [t,n]
   n-=t.length
  }
  const last=body.lastElementChild
  if(last?.classList.contains('storyParagraph')&&!last.textContent)return [last,0]
  return [body,body.childNodes.length]
 }
 const range=document.createRange()
 range.setStart(...at(start));range.setEnd(...at(end))
 const s=getSelection();s.removeAllRanges();s.addRange(range)
}
function keyboardForAnuChoice(font){
 const mode=$('keys').value
 if(['apple','doe'].includes(mode)&&anu.keys[mode])return 'anu-'+mode
 return matchingKeyboard({font})
}
function fontForKeyboard(){
 if(legacyMode())return $('anuFont').value||anu.lastFont||'AnupamaThin'
 if($('keys').value==='system'&&sourcePMD){
  const prior=page().frames.find(f=>f.kind==='text'&&!f.pasteboard&&!anu.fonts.has(f.font))
  return prior?.font||'Arial'
 }
 return ['system','apple','doe'].includes($('keys').value)?'Noto Serif Telugu':'Nirmala UI'
}
function syncControls(state){
 const {style,start,end}=state
 if(style.leadPt||state.f.autoLeading)$('barLeading').value=style.leadPt??+(style.size*state.f.leading).toFixed(2)
 $('barTrack').value=style.tracking||0;$('barRise').value=style.rise||0
 for(const mode of ['super','sub'])$(mode).classList.toggle('on',style.script===mode)
 const aligned=paragraphAlignments(state.f)[paragraphIndex(state.f,start)]
 $('align').value=aligned==='force'?'justify':aligned
 syncAnuFont(style.font)
 for(const k of ['font','size','color'])$(k).value=style[k]??''
 for(const k of ['bold','italic','underline'])$(k).classList.toggle('on',!!style[k])
 $('inputStatus').textContent=(end>start?(end-start)+' selected':'Typing')+' · '+style.font
 for(const [id,k] of [['barFont','font'],['barSize','size']])if($(id))$(id).value=style[k]
}
// Anu stores an akshara as several private-use characters. WebView's
// Unicode grapheme iterator treats each of those pieces as a letter.
let anuLetterPattern
function anuLetters(){
 if(anuLetterPattern)return anuLetterPattern
 const rules=anu.keys.apple,bases=new Set(),subjoined=new Set()
 const glyphs=codes=>{
  const out=[]
  for(const c of codes)c===8?out.pop():out.push(0xf000+c)
  return String.fromCharCode(...out)
 }
 for(const [k,ch] of Object.entries(apple)){
  if(!rules[k]||!(k==='Y'||/^[క-హ]$/.test(ch)||signs[ch]!==undefined))continue
  bases.add(glyphs(rules[k]))
  for(const [v,vowel] of Object.entries(apple)){
   if((signs[vowel]||v==='H')&&rules[k+v])bases.add(glyphs([...rules[k],...rules[k+v]]))
  }
  if(rules['h'+k])subjoined.add(glyphs([...rules.h,...rules['h'+k]]))
 }
 for(const k of ['U','O','P','Y','Q','N','{'])if(rules[k])bases.add(glyphs(rules[k]))
 const alternatives=set=>[...set].filter(Boolean).sort((a,b)=>b.length-a.length).join('|')
 anuLetterPattern=new RegExp('\uf0a2?(?:'+alternatives(bases)+')(?:'+alternatives(subjoined)+')*[\uf04f\uf096\uf097]?','g')
 return anuLetterPattern
}
// Return the bounds only if the offset would split a letter. Restrict
// scanning to the current word and never join across a typeface change.
function insideAnu(f,pos){
 const glyph=i=>i>=0&&i<f.text.length&&f.text.charCodeAt(i)>=0xf021&&f.text.charCodeAt(i)<=0xf0ff
 if(!anu.keys.apple||!glyph(pos-1)||!glyph(pos))return null
 let offset=0
 for(const run of runsOf(f)){
  const limit=offset+run.text.length
  if(pos<limit){
   if(pos===offset||!anu.fonts.has(run.font)||run.keyboard?.includes('_'))return null
   let a=pos,b=pos
   while(a>offset&&glyph(a-1))a--
   while(b<limit&&glyph(b))b++
   const pattern=anuLetters(),word=f.text.slice(a,b)
   pattern.lastIndex=0
   for(let m;(m=pattern.exec(word))&&a+m.index<pos;){
    if(a+pattern.lastIndex>pos)return {start:a+m.index,end:a+pattern.lastIndex}
   }
   break
  }
  offset=limit
 }
 return null
}
function wholeAnuRange(f,r){
 const left=insideAnu(f,r.start)
 if(r.start===r.end){
  if(!left)return r
  const n=r.start-left.start<left.end-r.start?left.start:left.end
  return {start:n,end:n}
 }
 return {start:left?.start??r.start,end:insideAnu(f,r.end)?.end??r.end}
}
function capture(body,force=false){
 const f=current(),raw=readRange(body)
 if(!raw||!f||f.kind!=='text')return selectionState
 const range=wholeAnuRange(f,raw)
 if(!force&&selectionState?.body===body&&selectionState.start===range.start&&selectionState.end===range.end)return selectionState
 const style=styleAt(f,range.start===range.end?Math.max(0,range.start-1):range.start)
 const legacy=anu.fonts.has(style.font)
 if(legacy&&anu.keys.apple)$('keys').value=matchingKeyboard(style)
 if(!legacy){
  if(style.keyboard&&!style.keyboard.startsWith('anu-'))$('keys').value=style.keyboard
  else if(legacyMode())$('keys').value=['Arial','Times','Times New Roman','Courier'].includes(style.font)?'system':preferredUnicode
 }
 selectionState={body,f,...range,style}
 syncControls(selectionState)
 return selectionState
}
document.addEventListener('selectionchange',()=>{
 const body=document.activeElement
 if(body.matches('#sheet .selected .body')&&!body.composing)capture(body)
})
function activeState(){
 const body=$('sheet').querySelector('.selected [contenteditable]')
 if(!body)return null
 if(body===document.activeElement)capture(body)
 if(selectionState?.body===body)return selectionState
 const f=current()
 return selectionState={body,f,start:0,end:f.text.length,style:styleOf(f)}
}
function correctAnuLetters(repair,label){
 const s=activeState()
 if(!s||s.f.locked)return note('Select an unlocked Telugu text frame')
 const {f,start,end}=s
 const [a,b]=start===end?[0,f.text.length]:[start,end]
 const middle=sliceRuns(f,a,b)
 for(const run of middle){
  if(anu.fonts.has(run.font)&&!run.keyboard?.includes('_'))run.text=repair(run.text)
 }
 const value=middle.map(r=>r.text).join('')
 if(value===f.text.slice(a,b))return note('No '+label+' correction needed in this selection')
 remember()
 putRuns(f,[...sliceRuns(f,0,a),...middle,...sliceRuns(f,b,f.text.length)])
 s.body.combo=null
 showEdit(s,a,a+value.length,s.style)
 note('Corrected '+label+' · Ctrl+Z to undo')
}
function growStory(body,f){
 if(f.chain||f.cell||f.locked||f.pasteboard||!body.isConnected)return
 const height=body.style.height
 body.style.height='auto'
 // An imported pre-wrapped story ending in a newline has no glyph on
 // its last line yet. Measure the caret line without altering the story.
 const probe=f.text.endsWith('\n')&&!body.querySelector('.storyParagraph')&&document.createTextNode('\u200b')
 if(probe)body.append(probe)
 const needed=body.scrollHeight
 if(probe)probe.remove()
 body.style.height=height
 body.scrollTop=0
 if(needed<=Math.ceil(f.h))return
 if(!f.angle&&page().frames.includes(f)&&reflowTableRow(false,{cell:f,height:needed})){
  const combo=body.combo,pending=body.pending
  render()
  const next=$('sheet').querySelector('.selected .body')
  if(next){next.combo=combo;next.pending=pending;return next}
  return
 }
 // Rotation is around the center. Keep the original top edge in place.
 const angle=(f.angle||0)*Math.PI/180,delta=(needed-f.h)/2
 f.x-=Math.sin(angle)*delta
 f.y+=(Math.cos(angle)-1)*delta
 f.h=needed
 position(body.parentElement,f)
 layoutBoard()
 controls()
}
function showEdit(s,start,end,style){
 if(s.f.chain){
  const focus=reflow(s.f,start)
  if(focus&&start===end){
   if(focus.frame!==s.f){
    index=focus.i;sel=focus.j;render()
    s={...s,f:focus.frame,body:$('sheet').querySelector('.selected .body')}
   }
   start=end=focus.caret
  }
  for(const item of chainOf(s.f)){
   if(item.i!==index||item.frame===s.f)continue
   const body=$('sheet').querySelector('[data-i="'+item.j+'"] .body')
   if(body)paintStory(body,item.frame)
  }
  end=Math.min(end,s.f.text.length);start=Math.min(start,end)
 }
 paintStory(s.body,s.f)
 const refreshed=growStory(s.body,s.f)
 if(refreshed)s={...s,body:refreshed,f:current()}
 const totalWarning=refreshTotals(s.f)
 selectRange(s.body,start,end)
 selectionState={...s,start,end,style}
 syncControls(selectionState)
 note(totalWarning||(s.body.scrollHeight>s.body.clientHeight?'Text overflows · enlarge frame':'Editing text'))
 scheduleThumbs()
}
let timer
function scheduleThumbs(){
 clearTimeout(timer);timer=setTimeout(thumbs,180)
}
function insert(s,value,erase=0,parts=null){
 const {f,start,end,style}=s
 const at=Math.max(0,start-erase)
 remember(true)
 shiftParagraphs(f,at,end,value)
 putRuns(f,[...sliceRuns(f,0,at),...(parts||[{...style,keyboard:$('keys').value,text:value}]),...sliceRuns(f,end,f.text.length)])
 if(!f.text)Object.assign(f,style)
 showEdit(s,at+value.length,at+value.length,style)
}
function formatText(key,value){
 const s=activeState()
 if(!s)return
 const {body,f,start,end}=s
 const style={...s.style,[key]:key==='script'&&!value?undefined:value??!s.style[key]}
 if(key==='font'){
  const legacy=anu.fonts.has(value)
  delete style.keyboard
  if(legacy){
   $('keys').value=keyboardForAnuChoice(value)
  }
  if(!legacy&&legacyMode())$('keys').value=preferredUnicode
  style.keyboard=$('keys').value
 }
 body.combo=null
 if(end>start){
  remember()
  const middle=sliceRuns(f,start,end).map(r=>{
   if(key==='font')delete r.keyboard
   return {...r,[key]:style[key]}
  })
  putRuns(f,[...sliceRuns(f,0,start),...middle,...sliceRuns(f,end,f.text.length)])
 }else if(!f.text){remember();f[key]=style[key];if(key==='font')f.keyboard=style.keyboard}
 showEdit(s,start,end,style)
}
function scriptStyle(mode){
 const s=activeState()
 if(!s)return note('Select text or place the caret first')
 formatText('script',s.style.script===mode?false:mode)
}
function formatFraction(){
 const s=activeState()
 if(!s)return note('Select a fraction such as 11/2')
 const {f,body}=s
 let {start,end}=s
 if(start===end){
  const found=Array.from(f.text.matchAll(/\d+\/\d+/g)).find(m=>m.index<=start&&m.index+m[0].length>=start)
  if(found){start=found.index;end=start+found[0].length}
 }
 const match=/^(?:\d+\s+)?(\d+)\/(\d+)$/.exec(f.text.slice(start,end))
 if(!match)return note('Select digits separated by a slash, such as 11/2 or 5 1/2')
 const slash=end-match[2].length-1
 start=slash-match[1].length
 const part=(a,b,script)=>sliceRuns(f,a,b).map(r=>({...r,script}))
 const clear=styleAt(f,start).script==='super'&&styleAt(f,slash+1).script==='sub'
 remember()
 putRuns(f,[...sliceRuns(f,0,start),...part(start,slash,clear?undefined:'super'),
  ...part(slash,slash+1,undefined),...part(slash+1,end,clear?undefined:'sub'),...sliceRuns(f,end,f.text.length)])
 body.combo=null
 showEdit(s,start,end,{...s.style,script:undefined})
}
for(const id of ['super','sub','fraction']){
 $(id).onpointerdown=e=>e.preventDefault()
 $(id).onclick=()=>id==='fraction'?formatFraction():scriptStyle(id)
}
function chooseKeyboard(){
 const mode=$('keys').value
 if(legacyMode()){if(!mode.includes('_'))preferredAnu=mode}
 else preferredUnicode=mode
 const s=activeState()
 $('keys').value=mode
 syncAnuFont()
 if(!s)return
 const legacy=anu.fonts.has(s.style.font)
 const style={...s.style}
 if(legacyMode()&&!legacy)style.font=fontForKeyboard()
 if(!legacyMode()&&(legacy||!['system','apple','doe'].includes(mode)))style.font=mode==='system'?'Arial':fontForKeyboard()
 style.keyboard=mode
 if(legacyMode()){
  bindings.set(style.font,mode)
  try{localStorage.setItem('anuBindings',JSON.stringify(Object.fromEntries(bindings)))}catch{}
 }
 if(!s.f.text)Object.assign(s.f,{font:style.font,keyboard:mode})
 s.body.combo=null
 showEdit(s,s.start,s.end,style)
 $('keys').value=mode
 if(mode.includes('_'))note('Beta layout · Select a matching legacy font and verify output')
}
$('keys').onchange=chooseKeyboard
$('anuFont').onchange=()=>{
 const font=$('anuFont').value
 if(!anu.fonts.has(font))return
 anu.lastFont=font
 if(!activeState()){
  $('keys').value=keyboardForAnuChoice(font)
  syncAnuFont(font)
 }
 else formatText('font',font)
}
for(const k of ['bold','italic','underline'])$(k).onclick=()=>formatText(k)
for(const k of ['size','color','font']){
 const old=$(k).onchange
 $(k).onchange=()=>{
  if(current()?.kind!=='text')return old()
  if($(k).value)formatText(k,k==='size'?Math.max(1,+$(k).value):$(k).value)
 }
}
function keyInput(e){
 if(e.isComposing||e.metaKey||(!e.getModifierState('AltGraph')&&(e.ctrlKey||e.altKey)))return
 const body=e.currentTarget,s=capture(body)
 if(!s)return
 if(e.key.length!==1){
  if(e.key!=='Shift')body.combo=null
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   const sel=getSelection(),back=e.key==='ArrowLeft'
   const reverse=sel.anchorNode===sel.getRangeAt(0).endContainer&&sel.anchorOffset===sel.getRangeAt(0).endOffset
   const focus=reverse?s.start:s.end,anchor=reverse?s.end:s.start
   const letter=insideAnu(s.f,focus+(back?-1:1))
   if(letter&&(e.shiftKey||s.start===s.end)){
    e.preventDefault()
    const to=back?letter.start:letter.end
    selectRange(body,e.shiftKey?Math.min(to,anchor):to,e.shiftKey?Math.max(to,anchor):to)
    if(e.shiftKey&&to<anchor){
     const r=sel.getRangeAt(0)
     sel.setBaseAndExtent(r.endContainer,r.endOffset,r.startContainer,r.startOffset)
    }
    capture(body)
    return
   }
  }
  if(e.key==='Enter'){e.preventDefault();body.pending='';insert(s,'\n');return}
  if(e.key==='Tab'){e.preventDefault();insert(s,'\t')}
  return
 }
 const key=e.key
 if(legacyMode()){
  const rules=anu.keys[$('keys').value.slice(4)],prev=body.combo
  const prior=prev&&prev.at===s.start&&s.start===s.end?prev.key:''
  // Keep the pre-base ra attached to this consonant when a vowel follows hk.
  if(prior&&prev.ra&&prev.font===s.style.font&&signs[apple[key]]&&rules[prev.ra+key]&&
     s.f.text.slice(0,s.start).endsWith(prev.glyph)){
   insert(s,PM.anuTelugu(apple[prev.ra]+'్ర'+signs[apple[key]]),prev.glyph.length)
   e.preventDefault();body.combo=null
   return
  }
  const sequence=prior+key
  const pair=prior&&rules[sequence]
  body.combo=null
  const codes=pair||rules[key]
  if(!codes&&key===' ')return
  e.preventDefault()
  if(!codes){insert(s,key);return}
  let erase=0,text=''
  for(const c of codes){
   if(c===8){if(text)text=text.slice(0,-1);else erase++}
   else text+=String.fromCharCode(c>32?0xf000+c:c)
  }
  // The Anu keys for a conjunct emit a placeholder followed by backspace
  // and the trailing glyph. Include only the base just typed in this run.
  if(pair&&prev.base&&erase===1&&(text==='\uf0e3'||text==='\uf0c2')&&s.f.text.slice(0,s.start).endsWith(prev.base+'\uf0ca')){
   // Use the same syllable encoder as dictation, scoped to the last typed base.
   if(sequence==='hk'&&rules===anu.keys.apple&&prev.baseKey&&prev.font===s.style.font){
    const [k,v]=prev.baseKey
    if(/^[క-హ]$/.test(apple[k])&&(!v||signs[apple[v]])){
     const glyph=PM.anuTelugu(apple[k]+'్ర'+(v?signs[apple[v]]:''))
     insert(s,glyph,prev.base.length+1)
     selectionState.body.combo={key:sequence,at:selectionState.start,count:glyph.length,ra:v?null:k,glyph,font:s.style.font}
     return
    }
   }
   const fixed=text==='\uf0c2'?PM.repairKsha(prev.base+text):PM.repairRa(prev.base+text)
   if(fixed!==prev.base+text){insert(s,fixed,prev.base.length+1);return}
  }
  const base=prior&&!pair&&text==='\uf0ca'&&prev.font===s.style.font?
   s.f.text.slice(s.start-prev.count,s.start):null
  insert(s,text,Math.min(erase,pair?prev.count:0))
  const count=pair?Math.max(0,prev.count-erase)+text.length:text.length
  selectionState.body.combo={key:pair?sequence:key,at:selectionState.start,count,base,baseKey:base?prior:null,font:s.style.font}
  return
 }
 const mode=$('keys').value
 let out=keyboards[mode]?.[(e.getModifierState('AltGraph')?'alt:':'')+key]
 if(!out)return
 e.preventDefault()
 let erase=0
 if(mode==='apple'&&s.start===s.end){
  const left=s.f.text.slice(0,s.start)
  if(/[క-హ]$/.test(left)&&out in signs)out=signs[out]
  else if(/[ా-ౌ]$/.test(left)&&out==='్'){body.pending=left.at(-1);erase=1}
  else if(left.endsWith('్')&&/[క-హ]/.test(out))out+=body.pending||''
  if(!erase)body.pending=''
 }
 if(out)insert(s,out,erase)
}
function bindText(body,f,i){
 body.contentEditable='plaintext-only';body.spellcheck=false
 body.onfocus=()=>{select(i);capture(body)}
 body.onpointerdown=()=>{body.combo=null;body.pending='';selectionState=null}
 body.onkeydown=keyInput
 body.onblur=()=>{if(current()===f)capture(body);body.combo=null}
 body.onkeyup=()=>{if(!body.composing&&current()===f)capture(body)}
 body.onpointerup=()=>{
  if(current()!==f)return
  const r=readRange(body),s=capture(body)
  if(r&&s&&(r.start!==s.start||r.end!==s.end))selectRange(body,s.start,s.end)
 }
 body.onbeforeinput=e=>{
  if(e.isComposing||body.composing||!e.cancelable)return
  const s=capture(body)
  if(!s)return
  const type=e.inputType
  if(type==='insertText'||type==='insertLineBreak'||type==='insertParagraph'){
   e.preventDefault();insert(s,type==='insertText'?e.data||'':'\n')
  }else if(type.startsWith('delete')){
   e.preventDefault()
   let {start,end}=s
   if(start===end){
    const segments=new Intl.Segmenter(undefined,{granularity:type.includes('Word')?'word':'grapheme'}).segment(f.text)
    if(type.endsWith('Backward'))start=segments.containing(start-1)?.index??start
    else{const seg=segments.containing(end);if(seg)end=seg.index+seg.segment.length}
   }
   if(start!==end)insert({...s,...wholeAnuRange(f,{start,end})},'')
  }
 }
 body.oncopy=e=>copySelection(e,body,false)
 body.oncut=e=>copySelection(e,body,true)
 body.onpaste=e=>{e.preventDefault();pasteText(capture(body),e.clipboardData.getData('text/plain'))}
 // Leave the operating system IME in control until composition ends.
 body.oncompositionstart=()=>{body.composing=true;body.original=capture(body)}
 body.oncompositionend=e=>{
  body.composing=false
  if(body.original)insert(body.original,e.data||'')
  body.original=null
 }
 body.oninput=()=>{
  if(body.composing)return
  const value=body.innerText
  if(value===f.text)return
  let start=0,tail=0
  while(start<f.text.length&&value[start]===f.text[start])start++
  while(tail<Math.min(value.length,f.text.length)-start&&value.at(-tail-1)===f.text.at(-tail-1))tail++
  insert({body,f,start,end:f.text.length-tail,style:styleAt(f,start)},value.slice(start,value.length-tail))
 }
}

// Recover ruled tables when a closed rectangle, interior rules and a tabbed
// story agree. Leave unrelated art untouched. Keep content as editable frames.
function recoverTable(p){
 if(!p.art||p.frames.some(f=>f.cell))return false
 const xml=new DOMParser().parseFromString(p.art,'image/svg+xml')
 const elements=name=>Array.from(xml.getElementsByTagNameNS('http://www.w3.org/2000/svg',name))
 const lines=elements('line')
 if(lines.length<2||!p.frames.some(f=>f.kind==='text'&&/[\t\n]/.test(f.text)))return false
 // Score the borders against actual rule endpoints. A page background,
 // stamp or inset rectangle can precede the grid in drawing order.
 const candidates=[]
 const outlines=[...elements('rect'),...elements('polygon')]
 for(const node of outlines){
  if(node.hasAttribute('transform'))continue
  const polygon=node.localName==='polygon'
  let [x,y,w,h]=['x','y','width','height'].map(k=>+node.getAttribute(k))
  if(polygon){
   const coords=node.getAttribute('points')?.trim().split(/[\s,]+/).map(Number)
   if(!coords||coords.length<6||coords.length%2||!coords.every(Number.isFinite))continue
   const xs=coords.filter((_,i)=>!(i%2)),ys=coords.filter((_,i)=>i%2)
   x=Math.min(...xs);y=Math.min(...ys);w=Math.max(...xs)-x;h=Math.max(...ys)-y
  }
  if(!(w>0&&h>0))continue
  const score=lines.length*outlines.length>2000000?0:lines.reduce((n,line)=>{
   const [a,b,c,d]=['x1','y1','x2','y2'].map(k=>+line.getAttribute(k))
   if(Math.min(a,c)<x-2||Math.max(a,c)>x+w+2||Math.min(b,d)<y-2||Math.max(b,d)>y+h+2)return n
   if(Math.abs(a-c)<2&&a>x+1&&a<x+w-1)return n+Number(Math.abs(Math.min(b,d)-y)<2)+Number(Math.abs(Math.max(b,d)-y-h)<2)
   if(Math.abs(b-d)<2&&b>y+1&&b<y+h-1)return n+Number(Math.abs(Math.min(a,c)-x)<2)+Number(Math.abs(Math.max(a,c)-x-w)<2)
   return n
  },0)
  candidates.push({node,x,y,w,h,polygon,score})
 }
 candidates.sort((a,b)=>b.score-a.score||a.w*a.h-b.w*b.h)
 // A compound rule may end at the inner stroke, but its fill belongs
 // to the outer stroke. Only combine uniformly inset outlines.
 function outer(c){
  if(!c)return
  return candidates.find(r=>{
   const inset=c.x-r.x
   return r.polygon===c.polygon&&inset>0&&inset<=6&&
    Math.abs(c.y-r.y-inset)<.11&&Math.abs(r.w-c.w-2*inset)<.11&&Math.abs(r.h-c.h-2*inset)<.11
  })||c
 }
 function tagBorder({node,x,y,w,h,polygon}){
  node.setAttribute('data-table-border','1')
  p.tableBounds=[x,y,x+w,y+h]
  if(polygon)p.tablePolygon=true
 }
 // Narrow ruled columns can have one story with a hard break per row.
 // Require both ends of every separator to agree with the text column.
 let ruled=false
 const source=(f,start)=>({text:f.text,start,x:f.x,y:f.y,w:f.w,h:f.h})
 p.frames=p.frames.flatMap(f=>{
  if(!f.imported||f.kind!=='text'||f.angle||f.text.includes('\t'))return [f]
  const rows=f.text.split('\n')
  if(rows.length<3||rows.some(r=>!r.trim()))return [f]
  const rules=lines.filter(n=>{
   const a=+n.getAttribute('x1'),b=+n.getAttribute('x2')
   return Math.abs(Math.min(a,b)-f.x)<12&&Math.abs(Math.max(a,b)-f.x-f.w)<12&&
    Math.abs(n.getAttribute('y1')-n.getAttribute('y2'))<.1
  }).map(n=>+n.getAttribute('y1')).filter(v=>v>f.y&&v<f.y+f.h).sort((a,b)=>a-b)
   .filter((v,i,a)=>!i||v-a[i-1]>.15)
  if(rules.length!==rows.length-1)return [f]
  const gap=(rules.at(-1)-rules[0])/(rules.length-1)
  const uneven=rules.some((v,i)=>Math.abs(v-rules[0]-gap*i)>1)||
     Math.abs(rules[0]-f.y-gap)>gap*.45||Math.abs(f.y+f.h-rules.at(-1)-gap)>gap*.45
  if(gap<8||uneven&&!candidates.some(c=>c.score>=2&&Math.abs(c.y-f.y)<5&&
    Math.abs(c.y+c.h-f.y-f.h)<5&&c.x<=f.x+5&&c.x+c.w>=f.x+f.w-5))return [f]
  const edges=uneven?[f.y,...rules,f.y+f.h]:[Math.max(f.y-3,rules[0]-gap),...rules,rules.at(-1)+gap]
  if(edges.some((e,i)=>i&&e-edges[i-1]<6))return [f]
  ruled=true
  let pos=0
  return rows.map((row,i)=>{
   const cell={...f,tableSource:source(f,pos),cell:true,y:edges[i]+1,h:edges[i+1]-edges[i]-2,leading:1.04,fitRatio:1,
    align:paragraphAlignments(f)[i]||f.align}
   delete cell.paragraphs
   delete cell.lineAlign
   putRuns(cell,sliceRuns(f,pos,pos+row.length));pos+=row.length+1
   return cell
  })
 })
 if(ruled){
  const cells=p.frames.filter(f=>f.cell)
  const borders=candidates.filter(({x,y,w,h})=>cells.every(f=>
    f.x>=x-5&&f.x+f.w<=x+w+5&&f.y>=y-5&&f.y+f.h<=y+h+5))
  if(borders.length&&(borders[0].score>0||borders.length===1&&!borders[0].polygon)){
   tagBorder(outer(borders[0]))
   p.art=new XMLSerializer().serializeToString(xml)
  }
  return true
 }
 // A tabbed story filling a ruled grid can have a different column
 // count on each row. A partial vertical rule marks a merged cell.
 for(const candidate of candidates.slice(0,32)){
  const grid=outer(candidate),{x,y,w,h}=grid
  if(grid.score<2)continue
  const stories=p.frames.filter(f=>f.kind==='text'&&!f.angle&&f.text.includes('\t')&&
   Math.abs(f.x-x)<7&&Math.abs(f.y-y)<7&&Math.abs(f.w-w)<12&&Math.abs(f.h-h)<12)
  if(stories.length!==1)continue
  const f=stories[0],rows=f.text.split('\n')
  if(rows.at(-1)==='')rows.pop()
  if(rows.length<2||rows.length>512)continue
  const ys=[y,y+h],vertical=[],horizontal=[]
  for(const rule of lines){
   if(rule.hasAttribute('transform'))continue
   const [a,b,c,d]=['x1','y1','x2','y2'].map(k=>+rule.getAttribute(k))
   if(Math.abs(b-d)<.15&&Math.min(a,c)>=x-3&&Math.max(a,c)<=x+w+3&&b>y+1&&b<y+h-1)
    horizontal.push([b,Math.min(a,c),Math.max(a,c)])
   if(Math.abs(a-c)<.15&&a>x+1&&a<x+w-1)vertical.push([a,Math.min(b,d),Math.max(b,d)])
  }
  // Some tables have a separate rule per cell. Join touching segments
  // only, leaving real gaps intact for partially merged rows.
  function joined(segments){
   const groups=[],out=[]
   for(const s of segments.sort((a,b)=>a[0]-b[0])){
    if(!groups.length||s[0]-groups.at(-1)[0][0]>.15)groups.push([])
    groups.at(-1).push(s)
   }
   for(const group of groups){
    let last
    for(const s of group.sort((a,b)=>a[1]-b[1])){
     if(last&&s[1]<=last[2]+.25)last[2]=Math.max(last[2],s[2])
     else out.push(last=s)
    }
   }
   return out
  }
  for(const [v,a,b] of joined(horizontal))if(a<x+3&&b>x+w-3)ys.push(v)
  const dividers=joined(vertical)
  const unique=a=>a.sort((a,b)=>a-b).filter((v,i,list)=>!i||v-list[i-1]>.2)
  const edges=unique(ys)
  if(edges.length!==rows.length+1||vertical.length*rows.length>200000)continue
  let pos=0,valid=true
  const cells=[],alignments=paragraphAlignments(f)
  for(const [i,row] of rows.entries()){
   const top=edges[i],bottom=edges[i+1],fields=row.split('\t')
   const xs=unique([x,x+w,...dividers.filter(([,a,b])=>a<=top+2&&b>=bottom-2).map(([a])=>a)])
   if(xs.length!==fields.length+1||bottom-top<6||xs.some((v,j)=>j&&v-xs[j-1]<6)){valid=false;break}
   fields.forEach((text,j)=>{
    const cell={...f,tableSource:source(f,pos),cell:true,x:xs[j]+2,w:xs[j+1]-xs[j]-4,
     y:top+1,h:bottom-top-2,align:alignments[i]||f.align,fitRatio:1}
    delete cell.paragraphs;delete cell.lineAlign
    putRuns(cell,sliceRuns(f,pos,pos+text.length))
    cells.push(cell);pos+=text.length+1
   })
  }
  if(!valid)continue
  tagBorder(grid)
  p.art=new XMLSerializer().serializeToString(xml)
  p.frames.splice(p.frames.indexOf(f),1,...cells)
  return true
 }
 const border=outer(candidates.find(c=>!c.polygon||c.score>=3))
 if(!border||lines.length<3)return false
 const rect=border.polygon?null:border.node
 const {x,y,w,h}=border,x2=x+w,y2=y+h
 const inner=lines.filter(n=>+n.getAttribute('x1')>=x-2&&+n.getAttribute('y1')>=y-2&&+n.getAttribute('x2')<=x2+2&&+n.getAttribute('y2')<=y2+2)
 const xs=[x,x2],ys=[y,y2]
 for(const line of inner){
  const [a,b,c,d]=['x1','y1','x2','y2'].map(k=>+line.getAttribute(k))
  if(Math.abs(a-c)<2)xs.push((a+c)/2)
  if(Math.abs(b-d)<2)ys.push((b+d)/2)
 }
 if(xs.length<3||ys.length<3)return false
 xs.sort((a,b)=>a-b);ys.sort((a,b)=>a-b)
 const f=p.frames.find(f=>f.kind==='text'&&f.y<=y&&f.y+f.h>=y2&&f.text.includes('\t'))
 const compact=ys.length===3
 if(!f||xs.length!==6||(!compact&&ys.length!==4))return false
 const rows=Array.from(f.text.matchAll(/[^\n]+/g))
 const fieldsOf=row=>Array.from(row[0].matchAll(/\S+(?: \S+)*/g),m=>({start:row.index+m.index,text:m[0]}))
 const first=rows.findIndex(m=>m[0].includes('\t')&&fieldsOf(m).length===5)
 if(first<0)return true
 const table=[]
 for(const row of rows.slice(first)){
  if(!row[0].includes('\t'))break
  const fields=fieldsOf(row)
  const total=fields.length===2&&row[0].startsWith('\t')
  if(fields.length===(total?2:4)){
   const last=fields.pop(),cut=last.text.indexOf(' ')
   if(cut<1)return true
   fields.push({start:last.start,text:last.text.slice(0,cut)},{start:last.start+cut+1,text:last.text.slice(cut+1)})
  }
  if(fields.length!==(total?3:5))return true
  table.push({fields,total,row})
  if(total||compact&&table.length===2)break
 }
 if(compact?table.length!==2||table[1].total:table.length<3||!table.at(-1).total)return false
 for(const line of inner){
  const a=+line.getAttribute('x1'),b=+line.getAttribute('y1')
  if(Math.abs(a-line.getAttribute('x2'))<2){
   const x0=xs.find(v=>Math.abs(a-v)<2)
   line.setAttribute('x1',x0);line.setAttribute('x2',x0)
   line.setAttribute('y1',y);line.setAttribute('y2',xs.indexOf(x0)<3?ys[2]:y2)
  }else{
   const y0=ys.find(v=>Math.abs(b-v)<2)
   line.setAttribute('y1',y0);line.setAttribute('y2',y0)
   line.setAttribute('x1',x);line.setAttribute('x2',x2)
  }
 }
 const parts=[]
 function part(start,end,left,top,width,height,cell=false){
  while(start<end&&/\s/.test(f.text[start]))start++
  while(end>start&&/\s/.test(f.text[end-1]))end--
  if(start===end)return
  const block={...f,tableSource:source(f,start),x:left,y:top,w:width,h:height,align:'center',leading:cell?1.04:1.13,cell,fitRatio:1}
  putRuns(block,sliceRuns(f,start,end))
  parts.push(block)
 }
 part(0,table[0].row.index,f.x,f.y,f.w,y-f.y-1)
 const rowHeight=(ys[2]-ys[1])/(compact?1:table.length-2)
 table.forEach(({fields,total},i)=>{
  const top=total?ys[2]:i?ys[1]+(i-1)*rowHeight:y
  const height=total?y2-ys[2]:i?rowHeight:ys[1]-y
  fields.forEach(({start,text},j)=>{
   const col=total?j+2:j
   const left=total&&!j?x:xs[col]
   const pad=Math.max(1,(height-21)/2)
   part(start,start+text.length,left+2,top+pad,xs[col+1]-left-4,height-2*pad,true)
  })
 })
 const last=table.at(-1).row
 const tail=y2+(compact?14:4)
 part(last.index+last[0].length,f.text.length,f.x,tail,f.w,f.y+f.h-tail)
 // Do not split a story if any non-spacing character would be lost.
 if(parts.map(f=>f.text).join('').replace(/\s/g,'')!==f.text.replace(/\s/g,''))return true
 // Keep the original backing, including its opacity. A compound border
 // consists of an outer filled rectangle and an unfilled inset rule.
 tagBorder(border)
 // Rounded double rules of the tabular form. Preserve the clear gap.
 if(rect&&elements('rect').length===2){
  const inset=elements('rect')[1]
  if(+inset.getAttribute('x')-x===4&&+inset.getAttribute('y')-y===4){
   rect.setAttribute('rx',8);inset.setAttribute('rx',4)
  }
 }
 p.art=new XMLSerializer().serializeToString(xml)
 p.frames.splice(p.frames.indexOf(f),1,...parts)
 return true
}
let boardKey,boardMetrics
function layoutBoard(){
 const d=$('desk'),p=page(),w=p.w*scale,h=p.h*scale
 $('sheet').style.setProperty('--handle-size',Math.max(3,10/scale)+'px')
 $('sheet').style.setProperty('--hit-size',8/scale+'px')
 const extents=p.frames.map(objectBounds)
 const x=Math.ceil(Math.max(d.clientWidth,.8*w,...extents.map(f=>-f.x*scale+60)))
 const y=Math.ceil(Math.max(250,d.clientHeight*.6,...extents.map(f=>-f.y*scale+60)))
 const right=Math.max(x,...extents.map(f=>(f.x+f.w-p.w)*scale+60))
 const bottom=Math.max(y,...extents.map(f=>(f.y+f.h-p.h)*scale+60))
 const reset=boardKey!==p||scale!==boardMetrics?.scale
 const dx=x-(boardMetrics?.x||0),dy=y-(boardMetrics?.y||0)
 boardKey=p;boardMetrics={x,y,scale}
 Object.assign($('board').style,{width:x+w+right+'px',height:y+h+bottom+'px'})
 Object.assign($('sheet').style,{left:x+'px',top:y+'px'})
 if(reset){d.scrollLeft=x-Math.max(24,(d.clientWidth-w)/2);d.scrollTop=y-23}
 else{d.scrollLeft+=dx;d.scrollTop+=dy}
 rulers()
}
let rulerUnit='in'
function rulerGrid(){
 const points={in:72,cm:72/2.54,pt:1}[rulerUnit]
 const tick=(rulerUnit==='in'?[1/64,1/32,1/16,1/8,1/4,1/2,1,2,4,8]:
  rulerUnit==='cm'?[.01,.02,.05,.1,.2,.5,1,2,5,10]:[.25,.5,1,2,5,10,20,50,100,200]).find(n=>n*points*scale>=5)||200
 const every=[1,2,4,5,8,10,16,20,32,50,100].find(n=>n*tick*points*scale>=40&&
  (rulerUnit==='in'?Number.isInteger(Math.log2(n)):true))||100
 return {points,tick,every,step:tick*points*scale}
}
function rulers(){
 if(!boardMetrics)return
 const {tick,every,step}=rulerGrid()
 const sheet=$('sheet').getBoundingClientRect()
 for(const horiz of [true,false]){
  const axis=horiz?'left':'top',r=$(horiz?'hRule':'vRule')
  const origin=sheet[axis]-r.getBoundingClientRect()[axis]+(horiz?view.zeroX:view.zeroY)*scale
  const extent=horiz?r.clientWidth:r.clientHeight
  const fragment=document.createDocumentFragment()
  r.title='Smallest division '+tick+' '+rulerUnit+' · View → Ruler Units'
  for(let i=Math.floor(-origin/step);i*step+origin<extent;i++){
   const pos=origin+step*i,major=i%every===0
   const mark=el('i','division')
   mark.style[axis]=pos+'px'
   mark.style[horiz?'height':'width']=(major?15:(i*2)%every===0?9:(i*4)%every===0?6:3)+'px'
   fragment.append(mark)
   if(major){
    const label=el('span','');label.textContent=+((tick*i).toFixed(5))
    label.style[axis]=pos+2+'px';fragment.append(label)
   }
  }
  r.replaceChildren(fragment)
 }
 rulerMarks()
}
$('desk').onscroll=rulers
function setTool(name){
 cancelSegment()
 if(name!=='pointer'&&name!=='rotate'&&view.editArt){
  view.editArt=false
  $('workspace').querySelector('.backgroundEdit')?.classList.remove('backgroundEdit')
 }
 tool=name
 if(tool!=='pointer')picked.clear()
 markGroup()
 $('workspace').dataset.tool=name
 for(const btn of $('tools').querySelectorAll('button'))btn.classList.toggle('on',btn.dataset.tool===name)
}


// Publication workspace
function button(label,action,title=label){
 const b=el('button','');b.textContent=label;b.title=title;b.onclick=action;return b
}
const levels=[5,10,12.5,25,33.333,50,66.667,75,100,125,150,200,300,400,600,800,1200,1600]
const zoomMenu=$('zoom')
for(const level of levels)zoomMenu.add(new Option(+level.toFixed(1)+'%',String(level/75)))
const customZoom=new Option()
customZoom.hidden=true
zoomMenu.add(customZoom)
function zoomAt(percent,point){
 const d=$('desk'),bounds=d.getBoundingClientRect(),sheet=$('sheet')
 const x=point?.clientX??bounds.left+d.clientWidth/2
 const y=point?.clientY??bounds.top+d.clientHeight/2
 const before=sheet.getBoundingClientRect()
 const px=(x-before.left)/scale,py=(y-before.top)/scale
 if(!percent){zoomMenu.value='0';boardKey=null;fit();return}
 const value=Math.min(1600,Math.max(5,percent))/75
 if(!levels.includes(percent)){
  customZoom.value=String(value)
  customZoom.textContent=+(value*75).toFixed(1)+'%'
 }
 zoomMenu.value=String(value)
 fit()
 const after=sheet.getBoundingClientRect()
 d.scrollLeft+=after.left+px*scale-x
 d.scrollTop+=after.top+py*scale-y
 rulers()
}
zoomMenu.onchange=()=>zoomAt(Number(zoomMenu.value)*75)
function zoomStep(delta,point){
 const pct=scale*75
 zoomAt(delta>0?levels.find(v=>v>pct+.01)??1600:levels.findLast(v=>v<pct-.01)??5,point)
}
window.addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||document.querySelector('dialog[open]'))return
 const k=e.key
 let action
 if(['+','='].includes(k)||e.code==='NumpadAdd')action=()=>zoomStep(1)
 else if(['-','_','−'].includes(k)||e.code==='NumpadSubtract')action=()=>zoomStep(-1)
 else if(k==='0'||k==='1')action=()=>zoomAt(Number(k)*100)
 else return
 e.preventDefault();e.stopPropagation();closeMenus();action()
},true)
// Chromium delivers precision touchpad pinch as a cancellable Ctrl-wheel.
window.addEventListener('wheel',e=>{
 if(!(e.ctrlKey||e.metaKey)||!e.deltaY)return
 e.preventDefault()
 if(!$('desk').contains(e.target))return
 const units=e.deltaMode===1?16:e.deltaMode===2?300:1
 zoomAt(scale*75*Math.exp(Math.max(-.6,Math.min(.6,-e.deltaY*units*.004))),e)
},{capture:true,passive:false})
let touchDistance=0
function pinch(e){
 if(e.touches.length!==2){touchDistance=0;return}
 e.preventDefault()
 const [a,b]=e.touches,d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
 if(touchDistance&&d)zoomAt(scale*75*d/touchDistance,{clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2})
 touchDistance=d
}
for(const name of ['touchstart','touchmove','touchend','touchcancel'])
 $('desk').addEventListener(name,pinch,{passive:false})
function go(n){$('pages').children[n]?.click()}
function dialog(title,text){
 const h=el('h2',''),p=el('p','')
 h.textContent=title;p.textContent=text
 $('contents').replaceChildren(h,p);$('popup').showModal()
}
function togglePanel(id){
 const panel=$(id)
 if(['colors','styles'].includes(id)&&$('scripts').hidden){
  $('scripts').hidden=false;panel.hidden=false
 }else panel.hidden=!panel.hidden
 if(!panel.hidden)panel.scrollIntoView({block:'nearest'})
 fit()
}
function focusControl(id){
 const input=$(id)
 if(input.matches(':disabled')||id==='leading'&&current()?.kind!=='text'){
  note('Select a suitable frame first');return
 }
 input.closest('aside,#controlBar').hidden=false
 fit();input.focus();input.scrollIntoView({block:'nearest'})
 if(input.tagName==='INPUT'&&input.type!=='color')input.select()
}
// Older exports retained the geometry but lost the empty frame flag.
function toggleEmptyFrame(){
 const f=current()
 if(!f||f.src||!['box','circle','polygon'].includes(f.kind==='image'?f.shape:f.kind))
  return note('Select a rectangle, ellipse, polygon or empty graphic frame')
 if(f.locked)return note('Position locked')
 change(()=>{
  if(f.kind==='image'){
   f.kind=f.shape
   delete f.shape
   delete f.polygonDescriptor
  }else{
   f.shape=f.kind
   f.kind='image'
  }
 })
}
function selectStory(){
 if(tool==='pointer')return selectObjects()
 const s=activeState()
 if(!s){note('Choose a text frame first');return}
 setTool('text');selectRange(s.body,0,s.f.text.length);capture(s.body,true)
}
function clearSelection(){
 const s=tool==='text'&&activeState()
 if(!s){$('remove').click();return}
 if(s.end>s.start)insert(s,'')
 else note('Select text to clear or use the pointer to delete a frame')
}
function saveMaster(){
 const name=prompt('Save current page as a master. Use {{page}} in a text frame for automatic numbering.','A-Master')?.trim()
 if(!name)return
 const existing=doc.masters?.find(m=>m.name===name)
 if(existing&&!confirm('Replace '+name+' on all pages using it?'))return
 const {master,...source}=page()
 const snapshot=structuredClone(source)
 change(()=>{
  if(existing)existing.page=snapshot
  else (doc.masters??=[]).push({name,page:snapshot})
 })
 note('Saved master '+name)
}
function masterDialog(){
 if(!doc.masters?.length){
  dialog('Master pages','Design a page first. Use {{page}} in a text frame to show the page number. Choose Layout → Save Page as Master, then apply it to the destination pages.')
  return
 }
 const form=el('form','masterForm'),title=el('h2',''),list=el('select','')
 title.textContent='Apply Master Pages'
 list.setAttribute('aria-label','Master page')
 list.add(new Option('None',''))
 for(const {name} of doc.masters)list.add(new Option(name,name))
 list.value=page().master||doc.masters[0].name
 form.append(title,list)
 const fields=['From page','Through page'].map(label=>{
  const input=el('input',''),wrap=el('label','')
  Object.assign(input,{type:'number',min:1,max:doc.pages.length,required:true,value:index+1})
  wrap.append(label,input);form.append(wrap);return input
 })
 const [from,to]=fields,warning=el('p','')
 const all=button('All pages',()=>{from.value=1;to.value=doc.pages.length})
 all.type='button'
 const apply=el('button','primary')
 apply.textContent='Apply'
 form.append(warning,all,apply)
 form.onsubmit=e=>{
  e.preventDefault()
  const pages=doc.pages.slice(+from.value-1,+to.value)
  const source=doc.masters.find(m=>m.name===list.value)?.page
  if(!pages.length){warning.textContent='Enter an ascending range.';return}
  if(source&&pages.some(p=>p.w!==source.w||p.h!==source.h)){
   warning.textContent='Choose pages with the same size as the master.';return
  }
  $('popup').close()
  change(()=>{for(const p of pages){
   if(source)p.master=list.value
   else delete p.master
  }})
 }
 $('contents').replaceChildren(form);$('popup').showModal()
}
function copyMasterGuides(){
 const source=doc.masters?.find(m=>m.name===page().master)?.page
 if(!source){note('Apply a master to this page first');return}
 guide=true
 change(()=>Object.assign(page(),{margins:{...marginsOf(source)},columns:source.columns||1,guides:structuredClone(source.guides||[])}))
}
function masterPage(p){
 const master=doc.masters?.find(m=>m.name===p.master)?.page
 if(!master)return
 const source=structuredClone(master),number=String(doc.pages.indexOf(p)+1)
 for(const f of source.frames){
  if(f.kind!=='text'||!f.text.includes('{{page}}'))continue
  const runs=[]
  let pos=0
  for(const match of f.text.matchAll(/\{\{page\}\}/g)){
   runs.push(...sliceRuns(f,pos,match.index),{...styleAt(f,match.index),text:number})
   pos=match.index+8
  }
  putRuns(f,[...runs,...sliceRuns(f,pos,f.text.length)])
 }
 return source
}
function drawMaster(root,p){
 const source=masterPage(p)
 if(!source)return
 const layer=draw(source,false,true)
 layer.classList.add('masterLayer')
 root.append(layer)
}
function sortPages(){
 const n=Number(prompt('Move current page to position (1–'+doc.pages.length+')',index+1))
 if(!Number.isInteger(n)||n<1||n>doc.pages.length||n===index+1)return
 change(()=>{
  const [p]=doc.pages.splice(index,1)
  index=n-1;doc.pages.splice(index,0,p)
 })
}
let query=''
// Imported Anu text stores digits and punctuation in the symbol range.
// Do not interpret Latin names as Telugu keyboard strokes.
function legacySearchText(value){
 return value.replace(/[౦-౯]/g,c=>String(c.charCodeAt(0)-0xc66))
  .replace(/[!-@\[-\x60{-~]/g,c=>String.fromCharCode(0xf000+c.charCodeAt(0)))
  .replace(/[\u0c00-\u0c7f]+/g,word=>PM.anuTelugu(word))
}
function publicationSearch(search){
 let encoded
 if(anu.keys.apple&&/[\u0c00-\u0c7f!-@\[-\x60{-~]/.test(search)&&!/[a-z]/i.test(search)){
  try{encoded=legacySearchText(search)}catch{ /* Literal Unicode still works. */ }
 }
 return (f,from)=>{
  const direct=f.text.indexOf(search,from)
  if(encoded&&encoded!==search){
   for(let at=f.text.indexOf(encoded,from);at>=0&&(direct<0||at<direct);at=f.text.indexOf(encoded,at+1)){
    const end=at+encoded.length
    if(anu.fonts.has(styleAt(f,at).font)&&!insideAnu(f,at)&&!insideAnu(f,end))
     return {at,end,legacy:true}
   }
  }
  return direct<0?null:{at:direct,end:direct+search.length}
 }
}
function findText(next=false){
 const search=next&&query?query:prompt('Find text in this publication',query)
 if(!search)return
 query=search
 const cursor=activeState(),match=publicationSearch(search)
 for(let j=0;j<=doc.pages.length;j++){
  const i=(index+j)%doc.pages.length,frames=doc.pages[i].frames
  for(let k=j===0?Math.max(0,sel):0;k<frames.length;k++){
   const f=frames[k]
   if(f.kind!=='text')continue
   const found=match(f,!j&&k===sel&&cursor?cursor.end:0)
   if(!found)continue
   go(i);setTool('text');select(k)
   const body=$('sheet').querySelector('.selected .body')
   selectRange(body,found.at,found.end);capture(body,true)
   body.scrollIntoView({block:'nearest',inline:'nearest'});return
  }
 }
 note('No matching text')
}
function replaceAll(){
 const search=prompt('Find exact text in all pages',query)
 if(!search)return
 query=search
 const value=prompt('Replace all occurrences with (empty deletes matches)')
 if(value===null||value===search)return
 let count=0
 const edits=[],match=publicationSearch(search)
 for(const f of new Set(doc.pages.flatMap(p=>p.frames))){
  if(f.kind!=='text'||f.locked)continue
  const runs=[]
  let pos=0
  for(let found;(found=match(f,pos));){
   const {at,end,legacy}=found
   const style=styleAt(f,at)
   runs.push(...sliceRuns(f,pos,at))
   try{
    if(legacy){
     for(const part of value.split(/([a-zA-Z]+)/).filter(Boolean)){
      runs.push(/[a-z]/i.test(part)?{...style,font:'Arial',keyboard:'system',text:part}:{...style,text:legacySearchText(part)})
     }
    }else runs.push({...style,text:value})
   }catch(e){return dialog('Replace text',e.message)}
   pos=end;count++
  }
  if(pos)edits.push([f,[...runs,...sliceRuns(f,pos,f.text.length)]])
 }
 if(count){
  remember()
  for(const [f,runs] of edits)putRuns(f,runs)
  const changedChains=new Set()
  for(const [f] of edits)if(f.chain&&!changedChains.has(f.chain)){
   changedChains.add(f.chain);reflow(f)
  }
  render()
 }
 note(count+' replacements')
}
const menus={
 File:[['New…','fresh','Ctrl+N'],['Open…','openFile','Ctrl+O'],['Save As…','save','Ctrl+S'],['Save as PMD…',savePmdCopy],['Place…','photo','Ctrl+D'],['Document Setup…',()=>focusControl('paper')],['Open sample cover',()=>change(()=>{doc={name:'Godavari',pages:[structuredClone(demo)]};index=0;sel=-1})],['Color Separations…',separationsDialog],['Print…','printDoc','Ctrl+P']],
 Edit:[['Undo','undo','Ctrl+Z'],['Redo','redo','Ctrl+Y'],['Cut',()=>clipboard('cut'),'Ctrl+X'],['Copy',()=>clipboard('copy'),'Ctrl+C'],['Paste',pasteObject,'Ctrl+V'],['Clear',clearSelection],['Select All',selectStory,'Ctrl+A'],['Duplicate','clone']],
 Layout:[['Autoflow…',()=>textFlowDialog(true)],['Save Page as Master…',saveMaster],['Apply Master Pages…',masterDialog],['Copy Master Guides',copyMasterGuides],['Margin Guides…',marginDialog],['Column Guides…',columnGuides],['Clear Ruler Guides',()=>change(()=>page().guides=[])],['Go to Page…',goDialog,'Ctrl+G'],['First Page',()=>go(0),'Ctrl+Home'],['Previous Page',()=>go(index-1),'PgUp'],['Next Page',()=>go(index+1),'PgDn'],['Last Page',()=>go(doc.pages.length-1),'Ctrl+End'],['Insert Pages…',()=>{const count=Number(prompt('Blank pages to insert',1));if(Number.isInteger(count)&&count>0&&count<=100)change(()=>{const p=page();doc.pages.splice(++index,0,...Array.from({length:count},()=>blank(p.w,p.h,p.margins)));sel=-1})}],['Sort Pages…',sortPages],['Duplicate Page','copyPage'],['Remove Page','removePage']],
 Type:[['Character…',characterDialog],['Font…',()=>focusControl('barFont')],['Size…',()=>focusControl('barSize')],['Leading…',()=>focusControl('leading')],['Automatic Leading',automaticLeading],['Bold','bold','Ctrl+B'],['Italic','italic','Ctrl+I'],['Underline','underline','Ctrl+U'],...['left','center','right','justify'].map(a=>['Align '+a,()=>alignParagraphs(a)])],
 Element:[['Group',()=>groupSelection(),'Ctrl+Alt+G'],['Ungroup',()=>groupSelection(true),'Ctrl+Alt+Shift+G'],['Convert Shape / Empty Frame',toggleEmptyFrame],['Text Wrap…',wrapDialog],['Stroke…',()=>paintDialog('stroke')],['Fill…',()=>paintDialog('fill')],['Link Text Frames…',()=>textFlowDialog()],['Unlink Story',unlinkFrames],['Align Objects…',alignObjects],['Rotate…',rotateSelection],['Reset crop',()=>{if(current()?.kind==='image')change(()=>delete current().crop)}],['Bring to Front','front'],['Bring Forward',()=>arrange('up')],['Send Backward',()=>arrange('down')],['Send to Back','back'],['Fill / Text Color…',()=>$('color').click()],['Duplicate','clone'],['Remove','remove']],
 Utilities:[['Find…',findText,'Ctrl+F'],['Find Next',()=>findText(true),'F3'],['Change All…',replaceAll,'Ctrl+H'],['Word Count',()=>{const t=doc.pages.flatMap(p=>p.frames.map(f=>f.text||'')).join(' ').trim();dialog('Publication statistics',doc.pages.length+' pages · '+(t.match(/\S+/g)||[]).length+' words · '+t.length+' characters')}],['Script Manager',()=>{$('scripts').hidden=false;$('keys').focus();fit()}],['Keyboard Guide','chart'],['Load Font…','loadFont']],
 View:[['Fit in Window',()=>zoomAt(0),'Ctrl+0'],['Actual Size',()=>zoomAt(100),'Ctrl+1'],['Zoom In',()=>zoomStep(1),'Ctrl++'],['Zoom Out',()=>zoomStep(-1),'Ctrl+-'],['Fit Width',()=>{zoomAt(($('desk').clientWidth-48)*75/page().w);$('desk').scrollLeft=boardMetrics.x-24}],['Show / Hide Guides','guides'],['Show / Hide Rulers',()=>$('workspace').classList.toggle('noRules')]],
 Window:[['Dock Control Palette',()=>dockBar()],['Show / Hide Colors',()=>togglePanel('colors')],['Show / Hide Styles',()=>togglePanel('styles')],['Show / Hide Toolbox',()=>togglePanel('tools')],['Show / Hide Control Palette',()=>togglePanel('controlBar')],['Show / Hide Script Manager',()=>togglePanel('scripts')],['Show / Hide Pages',()=>togglePanel('pagePanel')]],
 Help:[['Using Akshara',()=>dialog('Editing a publication','Choose T to edit characters or draw a text frame. Choose the arrow to move objects onto the pasteboard. Shift-click multiple objects to group, align or distribute them. Use Element → Text Wrap on a graphic and File → Color Separations for ink plates. Select characters to format them, or set the font at a caret for new typing. Only artwork inside the page prints.')],['Keyboard Guide','chart'],['Shortcuts',()=>dialog('Keyboard and mouse','Ctrl + plus or minus zooms. Ctrl + 0 fits the page. Ctrl + 1 shows 100%. Pinch or use Ctrl + wheel over the page. Alt-click with the magnifier zooms out. Page Up and Page Down switch pages. Ctrl + G jumps to a page. Ctrl + A selects text in the active frame. Ctrl + X, C and V cut, copy and paste. F3 repeats a search.')],['About Akshara',()=>dialog('About Akshara · '+(window.aksharaVersion||'0.8.15'),'Desktop publishing · Rust and WebView2. Save and Save As write PageMaker PMDs. Check imported artwork, fonts and text wrapping before printing.')]]
}
let copied=null,clipText=null
function copySelection(e,body,cut){
 const s=capture(body)
 if(!s||s.start===s.end)return
 e.preventDefault()
 copied=null
 clipText={text:s.f.text.slice(s.start,s.end),runs:sliceRuns(s.f,s.start,s.end)}
 e.clipboardData.setData('text/plain',clipText.text)
 if(cut)insert(s,'')
}
function pasteText(s,value){
 if(!s||!value)return
 const text=value.replace(/\r\n?/g,'\n')
 if(text!==clipText?.text){insert(s,text);return}
 const {f,start,end}=s
 remember()
 shiftParagraphs(f,start,end,text)
 putRuns(f,[...sliceRuns(f,0,start),...structuredClone(clipText.runs),...sliceRuns(f,end,f.text.length)])
 const offset=start+text.length
 const style=styleAt(f,offset-1)
 showEdit(s,offset,offset,style)
 capture(s.body,true)
}
function clipboard(action){
 const s=activeState()
 if(tool==='text'&&s){
  if(s.end===s.start){note('Select text first');return}
  selectRange(s.body,s.start,s.end)
  document.execCommand(action);copied=null
 }else if(current()){
  clipText=null;copied=structuredClone(selectedFrames())
  if(action==='cut')$('remove').click()
 }
}
async function pasteObject(){
 if(copied&&!(tool==='text'&&activeState())){copyFrames(copied,12);return}
 const s=activeState()
 if(!s&&clipText?.runs.length){
  const f=frame('text',40,40,Math.max(40,page().w-80),80)
  putRuns(f,structuredClone(clipText.runs));copyFrames([f],0);return
 }
 if(s){
  try{
   const value=await navigator.clipboard.readText()
   if(s.body.isConnected&&current()===s.f)pasteText(s,value)
  }catch{
   selectRange(s.body,s.start,s.end)
   if(!document.execCommand('paste'))note('Press Ctrl+V to paste from the system clipboard')
  }
 }
}
configureMenus(menus)
menus.Type.push(['Fix Telugu ర ఒత్తు',()=>correctAnuLetters(PM.repairRa,'ర ఒత్తు')],
 ['Fix Telugu క్ష',()=>correctAnuLetters(PM.repairKsha,'క్ష')])
function closeMenus(){hideFlyout();for(const menu of $('menus').children)menu.open=false}
for(const [title,list] of Object.entries(menus)){
 const menu=el('details',''),summary=el('summary',''),items=el('div','menuItems')
 menu.ontoggle=()=>{
  hideFlyout();if(!menu.open)return
  items.style.left=Math.max(0,Math.min(menu.offsetLeft,innerWidth-items.offsetWidth-3))+'px'
 }
 summary.textContent=title;summary.onclick=()=>{for(const other of $('menus').children)if(other!==menu)other.open=false}
 summary.onmouseenter=()=>{if($('menus').querySelector('details[open]')){closeMenus();menu.open=true}}
 for(const [name,action,shortcut] of list){
  const b=button(name,()=>{closeMenus();typeof action==='string'?$(action).click():action()})
  if(shortcut){const span=el('span','');span.textContent=shortcut;b.append(span)}
  if(action?.choices)attachFlyout(b,action)
  else b.onmouseenter=hideFlyout
  items.append(b)
 }
 menu.append(summary,items);$('menus').append(menu)
}
document.addEventListener('pointerdown',e=>{if(!$('menus').contains(e.target)&&!flyout.contains(e.target))closeMenus()})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){closeMenus();setTool('text')}
 if(document.querySelector('dialog[open]')||e.isComposing)return
 if(e.key==='F3'){e.preventDefault();findText(true);return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='g'){e.preventDefault();goDialog();return}
 if(!e.target.matches('input,textarea,select')&&['PageUp','PageDown'].includes(e.key)){
  e.preventDefault();go(index+(e.key==='PageUp'?-1:1));return
 }
 if(!e.target.matches('input,textarea,select')&&(e.ctrlKey||e.metaKey)&&['Home','End'].includes(e.key)&&!e.target.isContentEditable){
  e.preventDefault();go(e.key==='Home'?0:doc.pages.length-1);return
 }
 if(e.target.matches('input,textarea,select'))return
 if(e.ctrlKey||e.metaKey){
  const k=e.key.toLowerCase(),id={n:'fresh',d:'photo',b:'bold',i:'italic',u:'underline'}[k]
  if(id){e.preventDefault();$(id).click()}
  if(k==='a'&&e.shiftKey){e.preventDefault();runCommand(menus.Edit.find(a=>a[0]==='Deselect All')[1]);return}
  if(k==='a'&&tool==='pointer'){e.preventDefault();selectObjects();return}
  if(k==='a'&&current()?.kind==='text'){
   e.preventDefault();const s=activeState();setTool('text');selectRange(s.body,0,s.f.text.length);capture(s.body,true)
  }
  if(k==='h'){e.preventDefault();replaceAll()}
  if(k==='f'){e.preventDefault();findText()}
  if(!e.target.isContentEditable&&['x','c','v'].includes(k)){e.preventDefault();k==='v'?pasteObject():clipboard(k==='x'?'cut':'copy')}
 }else if(!e.target.isContentEditable&&current()){
  if(e.key==='Delete')$('remove').click()
  if(e.key.startsWith('Arrow')){
   if(selectedFrames().some(f=>f.locked)){e.preventDefault();return}
   e.preventDefault()
   change(()=>{const n=e.shiftKey?10:1;for(const item of selectedFrames()){item.x+=n*((e.key==='ArrowRight')-(e.key==='ArrowLeft'));item.y+=n*((e.key==='ArrowDown')-(e.key==='ArrowUp'))}reflowAll()})
  }
 }
})
for(const [id,glyph,title] of [
 ['pointer','➤','Pointer'],['text','T','Text'],['rotate','↻','Rotate'],['crop','⌗','Crop image'],
 ['line','╲','Line'],['straight','━','Constrained line'],['box','□','Rectangle'],['box-frame','⊠','Rectangle frame'],
 ['circle','○','Ellipse'],['circle-frame','⊗','Ellipse frame'],['polygon','⬡','Polygon'],['polygon-frame','⎔','Polygon frame'],
 ['hand','✋','Hand'],['zoom','⌕','Zoom']]){
 const btn=button(glyph,()=>setTool(id),title)
 btn.dataset.tool=id;$('tools').append(btn)
}
let draftLine=null,snapDot=null
setTool('text')
const board=$('board'),desk=$('desk')
board.addEventListener('pointerdown',e=>{
 if(e.pointerType==='touch'&&!['line','straight'].includes(tool)){e.stopPropagation();return}
 if(e.button!==0)return
 if(e.target.closest('.deleteFrame'))return
 if(tool==='hand'||tool==='zoom'){
  e.preventDefault();e.stopPropagation()
  if(tool==='zoom'){zoomStep(e.altKey?-1:1,e);return}
  const x=desk.scrollLeft,y=desk.scrollTop
  board.setPointerCapture(e.pointerId)
  board.onpointermove=m=>{desk.scrollLeft=x+e.clientX-m.clientX;desk.scrollTop=y+e.clientY-m.clientY}
  board.onlostpointercapture=()=>board.onpointermove=null
  return
 }
 if(tool==='line'||tool==='straight'){
  e.preventDefault();e.stopPropagation()
  beginSegment(e)
  return
 }
 const drawing=['box','circle','polygon'].includes(tool)||tool.endsWith('-frame')
 if(!drawing&&e.target.closest('.frame,.moveSelection'))return
 const marquee=tool==='pointer',extend=marquee&&e.shiftKey
 if(!extend)select(-1)
 if(['rotate','crop'].includes(tool))return
 if(marquee){document.activeElement.blur();selectionState=null}
 e.preventDefault();e.stopPropagation()
 const rect=$('sheet').getBoundingClientRect(),startX=(e.clientX-rect.left)/scale,startY=(e.clientY-rect.top)/scale
 const ghost=el('div',marquee?'rubber marquee':'rubber')
 $('sheet').firstChild.append(ghost);board.setPointerCapture(e.pointerId)
 const bounds=m=>{
  const dx=(m.clientX-e.clientX)/scale,dy=(m.clientY-e.clientY)/scale
  return {x:startX+Math.min(0,dx),y:startY+Math.min(0,dy),w:Math.abs(dx),h:Math.abs(dy)}
 }
 if(tool==='circle')ghost.style.borderRadius='50%'
 board.onpointermove=m=>{
  const b=bounds(m)
  if(m.shiftKey&&['circle','box'].includes(tool)){
   const size=Math.max(b.w,b.h)
   if(b.x<startX)b.x=startX-size
   if(b.y<startY)b.y=startY-size
   b.w=b.h=size
  }
  position(ghost,b)
 }
 board.onpointerup=m=>{
  const {x,y,w,h}=bounds(m)
  if(w<4&&h<4)return
  if(marquee)return selectObjects({x,y,w,h},extend)
  const square=m.shiftKey&&['circle','box'].includes(tool)
  const size=Math.max(w,h,1)
  const left=square&&m.clientX<e.clientX?startX-size:x,top=square&&m.clientY<e.clientY?startY-size:y
  const f=['circle','box','polygon'].includes(tool)
   ?outlineShape(tool,left,top,square?size:Math.max(w,1),square?size:Math.max(h,1))
   :frame(tool,x,y,Math.max(w,12),Math.max(h,16),'',18,'#000000')
  if(tool.endsWith('-frame'))Object.assign(f,outlineShape('image',f.x,f.y,f.w,f.h),{shape:tool.split('-')[0]})
  add(f)
 }
 board.onlostpointercapture=()=>{ghost.remove();board.onpointermove=null;board.onpointerup=null}
},true)
function cancelSegment(){
 draftLine?.ghost.remove();draftLine=null
 snapDot?.remove();snapDot=null
}
function lineReadout(f){
 note(f.w.toFixed(2)+' pt · '+f.angle.toFixed(1)+'°')
}
function sheetPoint(e){
 const r=$('sheet').getBoundingClientRect()
 return {x:(e.clientX-r.left)/scale,y:(e.clientY-r.top)/scale}
}
function lineTarget(point,e,anchor,ignore){
 let nearest=null,distance=9/scale
 const constrain=anchor&&(tool==='straight'||e.shiftKey)
 if(constrain){
  const s=segment(anchor,point)
  s.angle=Math.round(s.angle/45)*45
  point=lineEnds(s)[1]
 }
 if(!e.altKey)for(const f of page().frames){
  if(f===ignore||f.kind!=='line'||hiddenLayer(f)||f.nonprinting&&!view.nonprinting)continue
  for(const end of lineEnds(f)){
   const d=Math.hypot(end.x-point.x,end.y-point.y)
   if(d>=distance)continue
   if(constrain){
    const a=segment(anchor,end).angle/45
    if(Math.abs(a-Math.round(a))>1e-6)continue
   }
   distance=d;nearest=end
  }
 }
 if(nearest){
  if(!snapDot)snapDot=el('div','snapDot')
  $('sheet').firstChild.append(snapDot)
  Object.assign(snapDot.style,{left:nearest.x+'px',top:nearest.y+'px'})
 }else{snapDot?.remove();snapDot=null}
 return nearest||point
}
function beginSegment(e){
 const a=draftLine?.a||lineTarget(sheetPoint(e),e)
 if(!draftLine){
  select(-1)
  const ghost=el('div','segmentPreview')
  $('sheet').firstChild.append(ghost)
  draftLine={a,ghost}
 }
 board.setPointerCapture(e.pointerId)
}
board.addEventListener('pointermove',e=>{
 if(tool!=='line'&&tool!=='straight')return
 const b=lineTarget(sheetPoint(e),e,draftLine?.a)
 if(!draftLine)return
 const {a,ghost}=draftLine,s=segment(a,b)
 Object.assign(ghost.style,{left:a.x+'px',top:a.y+'px',width:s.w+'px',transform:'rotate('+s.angle+'deg)'})
 lineReadout(s)
})
board.addEventListener('pointerup',e=>{
 if(!draftLine||e.button!==0)return
 const a=draftLine.a,s=segment(a,lineTarget(sheetPoint(e),e,a))
 if(s.w*scale<2)return
 cancelSegment()
 add({...outlineShape('line',s.x,s.y,s.w,1),angle:s.angle})
 lineReadout(s)
})
board.addEventListener('pointercancel',cancelSegment)
const bar=$('controlBar')
bar.innerHTML='<b> T </b><input id="barFont" list="fonts" aria-label="Character font"><input id="barSize" type="number" min="1" aria-label="Character size"><span>pt</span>'
$('barFont').onchange=()=>{if($('barFont').value)formatText('font',$('barFont').value)}
$('barSize').onchange=()=>formatText('size',Math.max(1,+$('barSize').value))
for(const id of ['bold','italic','underline','super','sub','fraction','align'])bar.append($(id))
bar.append($('geometry'))
function paletteField(parent,id,label,title,min,max,apply){
 const wrap=el('label',''),input=el('input','')
 wrap.title=title;input.setAttribute('aria-label',title)
 Object.assign(input,{id,type:'number',min,max,step:'any'})
 wrap.append(label,input);parent.append(wrap)
 input.onchange=()=>{
  if(!current()||!input.value||!input.checkValidity())return render()
  apply(+input.value)
 }
}
paletteField($('geometry'),'barAngle','↻°','Rotation in degrees',-360,360,v=>change(()=>{
 if(current().locked)return note('Position locked')
 if(v)current().angle=v;else delete current().angle
}))
paletteField(bar,'barLeading','↕','Leading in points',1,1000,v=>change(()=>{clearRunLeading(current());current().leading=v/current().size;reflowAll()}))
paletteField(bar,'barTrack','AV','Tracking in thousandths of an em',-500,2000,v=>formatText('tracking',v))
paletteField(bar,'barScale','↔%','Horizontal scale',25,400,v=>change(()=>{current().horizontalScale=v}))
paletteField(bar,'barRise','↑','Baseline shift in points',-500,500,v=>formatText('rise',v))


function cropImage(img,f){
 img.style.objectFit='cover'
 img.style.transform='translate('+f.crop.x+'px,'+f.crop.y+'px) scale(1.28)'
}
function columnGuides(){
 const count=Number(prompt('Columns (1–12)',page().columns||1))
 if(!Number.isInteger(count)||count<1||count>12)return
 guide=true;change(()=>page().columns=count)
}
function drawGuides(root,p){
 const m=marginsOf(p)
 root.style.setProperty('--margins',[m.top,m.right,m.bottom,m.left].map(n=>n+'px').join(' '))
 const guides=[...(p.guides||[])]
 for(let i=1;i<(p.columns||1);i++)guides.push({axis:'x',pos:m.left+(p.w-m.left-m.right)*i/p.columns})
 for(const {axis,pos} of guides){
  const line=el('div','guideLine')
  Object.assign(line.style,axis==='x'?{top:'0',left:pos+'px',height:'100%',width:'1px'}:{left:'0',top:pos+'px',width:'100%',height:'1px'})
  root.append(line)
 }
}
for(const [id,axis] of [['hRule','y'],['vRule','x']]){
 const ruler=$(id)
 ruler.onpointerdown=e=>{
  if(view.lockGuides)return
  ruler.setPointerCapture(e.pointerId)
  ruler.onpointerup=m=>{
   const r=$('sheet').getBoundingClientRect()
   const pos=(axis==='x'?m.clientX-r.left:m.clientY-r.top)/scale
   if(pos<0||pos>(axis==='x'?page().w:page().h))return
   guide=true;change(()=>{(page().guides??=[]).push({axis,pos})})
  }
 }
}
function palette(id,title){
 const panel=el('div',''),heading=el('h3','')
 panel.id=id;heading.textContent=title;panel.append(heading);$('scripts').append(panel)
 return panel
}
const colors=palette('colors','Colors')
for(const color of ['#000000','#ffffff','#00a4df','#e51c78','#ffe300','#ed2224','#149341','#1d38a3','#777777']){
 const swatch=button('',()=>{
  if(current()?.kind==='text')formatText('color',color)
  else if(current())change(()=>{current().color=color;delete current().fill;if(current().kind==='line')current().stroke=color})
 },color)
 swatch.style.background=color;colors.append(swatch)
}
const presets=palette('styles','Styles')
for(const [title,size,bold,italic] of [['Body text',12,false,false],['Heading 1',24,true,false],['Heading 2',18,true,false],['Caption',10,false,true]]){
 presets.append(button(title,()=>{
  formatText('size',size);formatText('bold',bold);formatText('italic',italic)
 }))
}


function marginsOf(p){
 const h=Math.min(45,p.w/6),v=Math.min(54,p.h/6)
 return p.margins||{left:h,right:h,top:v,bottom:v}
}
function prepareLayouts(publication){
 let changed=false
 for(const p of publication.pages){
  const main=p.frames.find(f=>f.imported&&f.w>=p.w*.65&&f.x>=0&&f.x+f.w<=p.w)
  if(!p.margins&&main){
   p.margins={left:main.x,right:Math.round((p.w-main.x-main.w)*100)/100,top:36,bottom:36}
  }
  for(const f of p.frames){
   if(!f.imported||f.cell||f.headingAlign||f.align!=='center')continue
   const pos=f.text.indexOf('\n')
   const [head,body]=f.paragraphs||[]
   const split=head?.align==='center'&&head.length===pos+1&&body?.align!=='center'&&body
   // Older imports kept only the first alignment. Recognize a short, separately
   // styled heading followed by a long, tabbed body and leave ordinary labels alone.
   const earlier=!head&&pos>0&&pos<60&&f.runs?.[0].text.length===pos&&f.text.length>500&&f.text.includes('\t')
   if(split||earlier){
    f.headingAlign='center';f.align=body?.align||'justify'
    const saved=savedComposition.get(f)
    if(saved)saved.key=compositionKey(f)
    f.fitRatio=1;changed=true
   }
  }
 }
 const reference=publication.pages.find(p=>p.margins&&p.frames.some(f=>f.imported))
 if(reference)for(const p of publication.pages){
  if(!p.margins&&p.w===reference.w&&p.h===reference.h)p.margins={...reference.margins}
 }
 return changed
}
function goDialog(){
 const form=el('form','pageJump')
 form.innerHTML='<h2>Go to Page</h2><label>Page <input type="number" required id="pageNumber" min="1"></label><button>Go</button>'
 const input=form.querySelector('input')
 input.max=doc.pages.length;input.value=index+1
 form.onsubmit=e=>{e.preventDefault();$('popup').close();go(+input.value-1)}
 $('contents').replaceChildren(form);$('popup').showModal();input.select()
}
function marginDialog(){
 const p=page(),m=marginsOf(p),form=el('form','marginDialog')
 form.innerHTML='<h2>Margin Guides</h2><p>Values in points · 72 pt = 1 inch</p><div class="grid"></div>'
 for(const key of ['top','bottom','left','right']){
  const label=el('label',''),input=el('input','')
  input.type='number';input.required=true;input.min='0';input.step='any'
  input.name=key;input.value=m[key]
  label.append(key[0].toUpperCase()+key.slice(1),input);form.querySelector('.grid').append(label)
 }
 form.insertAdjacentHTML('beforeend','<label><input name="all" type="checkbox"> All pages</label><label><input name="resizeFrames" type="checkbox"> Resize text frames that span both side margins</label><p role="alert"></p><button>Apply</button>')
 form.onsubmit=e=>{
  e.preventDefault()
  const values=new FormData(form)
  const next=Object.fromEntries(['left','right','top','bottom'].map(k=>[k,Number(values.get(k))]))
  const pages=values.has('all')?doc.pages:[p]
  if(pages.some(pg=>next.left+next.right>=pg.w||next.top+next.bottom>=pg.h)){
   form.querySelector('[role=alert]').textContent='Leave some space inside the margins.';return
  }
  $('popup').close()
  guide=true
  change(()=>{
   for(const pg of pages){
    const old=marginsOf(pg)
    if(values.has('resizeFrames'))for(const f of pg.frames){
     if(f.kind!=='text'||f.cell||Math.abs(f.x-old.left)>1||Math.abs(pg.w-f.x-f.w-old.right)>1)continue
     f.x=next.left;f.w=pg.w-next.left-next.right
    }
    pg.margins={...next}
   }
  })
  note(values.has('resizeFrames')?'Margins applied · Check text wrapping before printing':'Margin guides applied')
 }
 $('contents').replaceChildren(form);$('popup').showModal()
}
$('margins').onclick=marginDialog
const grip=button('⠿  Type',()=>{},'Drag to float the control palette · Double-click to dock')
grip.id='grip'
bar.prepend(grip)
function dockBar(){
 bar.classList.remove('floating');bar.style.cssText=''
 bar.hidden=false
 try{localStorage.removeItem('palettePosition')}catch{}
 fit()
}
function floatBar(x,y){
 bar.classList.add('floating')
 bar.style.left=Math.max(0,Math.min(innerWidth-bar.offsetWidth,x))+'px'
 bar.style.top=Math.max(0,Math.min(innerHeight-bar.offsetHeight,y))+'px'
}
grip.ondblclick=dockBar
grip.onpointerdown=e=>{
 if(e.button!==0)return
 e.preventDefault()
 const r=bar.getBoundingClientRect()
 grip.setPointerCapture(e.pointerId)
 let moved=false
 grip.onpointermove=m=>{
  if(!moved&&Math.hypot(m.clientX-e.clientX,m.clientY-e.clientY)<4)return
  floatBar(r.left+m.clientX-e.clientX,r.top+m.clientY-e.clientY)
  if(!moved){moved=true;fit()}
 }
 grip.onlostpointercapture=()=>{
  grip.onpointermove=null
  if(moved)try{localStorage.setItem('palettePosition',JSON.stringify([bar.offsetLeft,bar.offsetTop]))}catch{}
 }
}
window.addEventListener('resize',()=>{if(bar.classList.contains('floating'))floatBar(bar.offsetLeft,bar.offsetTop)})
try{
 const pos=JSON.parse(localStorage.getItem('palettePosition'))
 if(Array.isArray(pos)&&pos.length===2&&pos.every(Number.isFinite))floatBar(...pos)
}catch{}

