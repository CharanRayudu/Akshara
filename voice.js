'use strict'
// Interpret complete spoken tokens, never substrings of ordinary Telugu words.
const spokenMarks=new Map([
 ['కొత్త లైన్','\n'],['కొత్త లైను','\n'],['న్యూ లైన్','\n'],['new line','\n'],
 ['కొత్త పేరా','\n\n'],['కొత్త పేర','\n\n'],['new paragraph','\n\n'],
 ['కామా',','],['కామ',','],['comma',','],['ఫుల్ స్టాప్','.'],['ఫుల్ స్టాపు','.'],
 ['ఫుల్స్టాప్','.'],['పుల్స్టాప్','.'],['పుల్ స్టాప్','.'],['ఫుల్స్టాపు','.'],['full stop','.'],
 ['రెండు చుక్కలు',':'],['2 చుక్కలు',':'],['colon',':'],
 ['ప్రశ్నార్థకం','?'],['ప్రశ్నార్ధకం','?'],['question mark','?'],
 ['బ్రాకెట్ ఓపెన్','('],['బ్రాకెట్ క్లోజ్',')'],['bracket open','('],['bracket close',')'],
 ['స్లాష్','/'],['స్లాష్ డాష్','/-'],['డాష్','-'],['slash','/'],['dash','-'],['ట్యాబ్','\t']
])
function formatSpeech(raw){
 const tokens=raw.normalize('NFC').replace(/[\u200c\u200d]/g,'').trim().split(/\s+/)
 const clean=i=>(tokens[i]||'').replace(/[.,?!:]+$/,'').toLowerCase()
 let out=''
 for(let i=0;i<tokens.length;i++){
  const pair=clean(i)+' '+clean(i+1)
  let mark=spokenMarks.get(pair)
  if(mark)i++
  else mark=spokenMarks.get(clean(i))
  if(mark){
   if(mark!=='('&&!/\s/.test(mark))out=out.replace(/[.,?!:]+$/,'')
   if(mark==='('&&out&&!/[\s(]$/.test(out))out+=' '
   out+=mark
  }else{
   if(out&&!/[\s(/-]$/.test(out))out+=' '
   out+=tokens[i]
  }
 }
 // Only an explicit separator joins numbers. Never invent a missing survey suffix.
 return out.replace(/(\d[\d,]*) +బై +(?=\d)/g,(_,n)=>n.replaceAll(',','')+'/')
  .replace(/(\d+\/\d+) *(ఏ|బి|బీ)(?=$|[\s.,?!:])/g,(_,n,c)=>n+(c==='ఏ'?'A':'B'))
}

// Keep tentative speech off the document, undo stack, clipboard and print output.
const aksharaVoice=(()=>{
 const button=$('dictate')
 if(!window.aksharaDesktop)return
 button.hidden=false
 const commands=$('voiceCommands')
 $('commandPanel').hidden=false
 try{commands.checked=localStorage.getItem('voiceCommands')!=='off'}catch{}
 commands.onchange=()=>{try{localStorage.setItem('voiceCommands',commands.checked?'on':'off')}catch{}}
 let live=null
 function status(label,detail=label){
  button.textContent=label
  button.title=detail+' (F8)'
  button.classList.toggle('listening',!!live)
  button.setAttribute('aria-pressed',String(!!live))
  note(detail)
 }
 function clearPreview(v){
  v.ghost?.remove()
  v.ghost=null
  v.s.body.classList.remove('voiceSource')
 }
 function release(v){
  clearTimeout(v.timeout)
  v.stream?.getTracks().forEach(t=>t.stop())
  v.node?.disconnect()
  if(v.ctx?.state!=='closed')v.ctx?.close().catch(()=>{})
 }
 function end(v,reason){
  if(live!==v)return
  live=null
  commands.disabled=false
  clearPreview(v)
  release(v)
  status('Voice · F8',reason)
 }
 function fail(v,e){
  if(live!==v)return
  end(v,'Dictation stopped')
  dialog('Akshara Voice',e.message||String(e))
 }
 function stable(v){
  const s=v.s,r=readRange(s.body)
  return v.owner===doc&&current()===s.f&&s.body.isConnected&&!s.f.locked&&s.f.text===v.prior&&
   r?.start===s.start&&r.end===s.end&&v.keyboard===$('keys').value&&!savingPMD
 }
 function encode(v,text){
  const s=v.s
  if(v.commands)text=formatSpeech(text)
  const prefix=s.start&&!/[\s(/\-\uf028\uf02f\uf02d]/.test(s.f.text[s.start-1])&&!/^[\s.,?!:)/-]/.test(text)?' ':''
  const suffix=s.end<s.f.text.length&&!/[\s.,?!:)\uf02c\uf02e\uf03f\uf021\uf03a\uf029]/.test(s.f.text[s.end])&&!/[\s(/-]$/.test(text)?' ':''
  const phrase=prefix+text+suffix
  const style={...s.style,keyboard:v.keyboard}
  if(!v.legacy)return [{...style,text:phrase}]
  // Anu's Latin slots contain Telugu glyphs. Isolate real Latin identifiers
  // in their own editable PMD runs and retain the chosen face for Telugu.
  return phrase.normalize('NFC').replace(/[\u200c\u200d]/g,'').replace(/[౦-౯]/g,c=>String(c.charCodeAt(0)-0xc66))
   .split(/([a-zA-Z]+)/).filter(Boolean).map(chunk=>{
    if(/^[a-zA-Z]/.test(chunk))return {...style,font:'Arial',keyboard:'system',text:chunk}
    const value=chunk.split(/([\u0c00-\u0c7f]+)/).map((part,i)=>{
     if(i%2)return PM.anuTelugu(part)
     if(/[^ \n\t\x21-\x7e]/.test(part))throw Error('Unsupported Anu characters')
     return part.replace(/[!-~]/g,c=>String.fromCharCode(0xf000+c.charCodeAt(0)))
    }).join('')
    return {...style,text:value}
   })
 }
 function display(v,text,final){
  if(!stable(v))return end(v,'Dictation stopped because the insertion point changed')
  clearPreview(v)
  if(!text)return
  let parts
  try{parts=encode(v,text)}catch{
   if(final)fail(v,Error('This phrase could not be encoded in '+v.s.style.font+'. Copy the transcript to correct it:\n\n'+text))
   return
  }
  const s=v.s,value=parts.map(r=>r.text).join('')
  if(!final){
   const f={...s.f}
   putRuns(f,[...sliceRuns(s.f,0,s.start),...parts.map(r=>({...r,color:'#156495'})),...sliceRuns(s.f,s.end,s.f.text.length)])
   const ghost=v.ghost=s.body.cloneNode(false)
   ghost.removeAttribute('contenteditable')
   ghost.classList.add('voicePreview')
   ghost.setAttribute('aria-hidden','true')
   paintStory(ghost,f,page())
   s.body.after(ghost)
   s.body.classList.add('voiceSource')
   note('Live · '+text)
   return
  }
  s.body.combo=null;s.body.pending=''
  lastEdit=0
  insert(s,value,0,parts)
  lastEdit=0
  v.s=selectionState
  v.prior=v.s.f.text
  v.committed=true
  note('Dictated · '+text)
 }
 async function request(samples){
  const r=await fetch('/voice',{method:'POST',headers:{'X-Akshara-Voice':'1'},body:samples})
  const text=await r.text()
  if(!r.ok)throw Error(text)
  return text.trim()
 }
 // A slow CPU can skip obsolete previews. Final phrases are always processed in order.
 async function drain(v){
  if(v.busy||v!==live)return
  v.busy=true
  try{
   while(live===v){
    const job=v.queue.shift()||v.preview
    if(!job)break
    if(job===v.preview)v.preview=null
    const text=await request(job.audio)
    if(live===v&&(job.final||job.id===v.id&&!v.stopping))display(v,text,job.final)
   }
   if(v.flushed&&live===v){
    end(v,v.committed?'Dictation finished':'No speech detected')
    if(v.save&&doc===v.owner)savePmdCopy(v.save.asNew)
   }
  }catch(e){fail(v,e)}
  finally{v.busy=false}
 }
 function finishPhrase(v){
  v.preview=null
  v.id++
  if(v.voiced>=5){
   v.queue.push({audio:v.audio.slice(0,v.n),final:true})
   if(v.queue.length>=4&&!v.stopping)stop(v)
  }
  v.n=v.voiced=v.silence=v.last=0
  drain(v)
 }
 function packet(v,data){
  if(v!==live||v.flushed)return
  if(!data){
   release(v)
   v.flushed=true
   finishPhrase(v)
   return
  }
  v.audio.set(data,v.n)
  v.n+=data.length
  let power=0
  for(const x of data)power+=x*x
  if(power>data.length*0.000016){v.voiced++;v.silence=0}
  else v.silence++
  if(v.silence>=23||v.n>=16000*18||v.n>16000*12&&v.silence>=6){
   if(v.voiced>=5)finishPhrase(v)
   else{
    v.audio.copyWithin(0,Math.max(0,v.n-4096),v.n)
    v.n=Math.min(v.n,4096);v.voiced=v.silence=0
   }
  }else if(!v.stopping&&v.voiced>=5&&v.n>=8800&&v.n-v.last>=6400){
   v.last=v.n
   v.preview={id:v.id,audio:v.audio.slice(0,v.n)}
   drain(v)
  }
 }
 function stop(v){
  if(v.stopping)return
  if(!v.node)return end(v,'Voice canceled')
  v.stopping=true
  status('Finishing…','Finishing dictation')
  v.node.port.postMessage('finish')
  v.stream.getTracks().forEach(t=>t.stop())
  v.timeout=setTimeout(()=>packet(v,null),300)
 }
 async function toggle(){
  if(live)return stop(live)
  const body=document.activeElement
  if(savingPMD||!body.matches('#sheet .selected .body[contenteditable]')||!readRange(body)||body.composing||current()?.locked)
   return note('Click inside an unlocked text frame, then press F8')
  const s=capture(body),keyboard=$('keys').value,legacy=anu.fonts.has(s.style.font)
  if(legacy&&!['anu-apple','anu-doe','anu-modular','anu-roma'].includes(keyboard))
   return note('Choose a Telugu Anu keyboard and font first')
  commands.disabled=true
  const v=live={s,commands:commands.checked,owner:doc,keyboard,legacy,prior:s.f.text,queue:[],audio:new Float32Array(16000*19),n:0,id:0,voiced:0,last:0,silence:0,busy:true}
  status('Starting…','Allow microphone access for offline dictation')
  try{
   v.ctx=new AudioContext({sampleRate:16000})
   await v.ctx.resume()
   if(live!==v)return
   await v.ctx.audioWorklet.addModule('/mic.js')
   if(live!==v)return
   v.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true}})
   if(live!==v)return release(v)
   if(!stable(v))return end(v,'Click inside the text frame and try again')
   v.node=new AudioWorkletNode(v.ctx,'voice-input')
   v.node.port.onmessage=e=>packet(v,e.data)
   v.node.onprocessorerror=()=>fail(v,Error('Microphone processing stopped. Press F8 to retry.'))
   v.stream.getAudioTracks()[0].onended=()=>{if(live===v)stop(v)}
   v.ctx.createMediaStreamSource(v.stream).connect(v.node).connect(v.ctx.destination)
   status('● Stop · F8','Listening · Telugu · Esc cancels the unfinished phrase')
   await request(new Float32Array())
   v.busy=false
   drain(v)
  }catch(e){fail(v,e.name==='NotAllowedError'?Error('Allow microphone access in Windows privacy settings and in Akshara.'):e)}
 }
 button.onmousedown=e=>e.preventDefault()
 button.onclick=toggle
 window.addEventListener('keydown',e=>{
  if(e.key==='F8'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.querySelector('dialog[open]')){
   e.preventDefault();e.stopImmediatePropagation()
   if(!e.repeat)toggle()
  }else if(live&&e.key==='Escape'){
   e.preventDefault();e.stopImmediatePropagation();end(live,'Unfinished dictation canceled')
  }else if(live&&(e.ctrlKey||e.metaKey)&&saves(e)){
   e.preventDefault();e.stopImmediatePropagation();live.save={asNew:e.shiftKey};stop(live)
  }else if(live&&!['Shift','Control','Alt','Meta'].includes(e.key))end(live,'Dictation stopped for keyboard input')
 },true)
 function saves(e){return e.key.toLowerCase()==='s'}
 window.addEventListener('pointerdown',e=>{
  if(!live||button.contains(e.target))return
  if($('save').contains(e.target)){
   e.preventDefault()
   return
  }
  end(live,'Unfinished dictation canceled')
 },true)
 window.addEventListener('click',e=>{
  if(live&&$('save').contains(e.target)){
   e.stopImmediatePropagation()
   live.save={asNew:false}
   stop(live)
  }
 },true)
 window.addEventListener('blur',()=>{if(live?.node&&!live.stopping)stop(live)})
 window.addEventListener('pagehide',()=>{if(live)end(live,'Voice stopped')})
 return {get active(){return !!live}}
})()
