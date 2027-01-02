'use strict'
// Default record fragments below are taken from the public shapes fixture (sample.pmd).
// PageMaker records are little endian. All lengths and offsets are checked before writing.
const PM = (()=>{
 const check=(ok,message='Unsupported PageMaker record layout')=>{if(!ok)throw Error(message+'. No file was changed.')}
 const view=b=>new DataView(b.buffer,b.byteOffset,b.length)
 const u=(b,i)=>view(b).getUint16(i,true), l=(b,i)=>view(b).getUint32(i,true)
 function w(b,i,x){check(Number.isFinite(x)&&x>=-32768&&x<=65535,'Record outside PMD limits');view(b).setUint16(i,Math.round(x),true)}
 function d(b,i,x){view(b).setUint32(i,x,true)}
 function join(parts){
  const size=parts.reduce((n,a)=>n+a.length,0)
  check(size<128*1024*1024,'PMD exceeds 128 MB')
  const b=new Uint8Array(size)
  let i=0;for(const a of parts){b.set(a,i);i+=a.length}
  return b
 }
 const pad=(n,k)=>Math.ceil(n/k)*k
 const end=0xfffffffe,free=0xffffffff
 // CFB v3. Keep the optional formula directory separate from PageMaker's
 // native bytes and above the mini-stream threshold.
 function compound(data,links=null){
  const main=pad(Math.max(4096,data.length),512)/512
  const extra=links?pad(Math.max(4096,links.length),512)/512:0
  const n=main+extra,F=Math.ceil((n+1)/127)
  check(F<=109,'Publication exceeds the 6.7 MiB writer limit')
  const b=new Uint8Array((n+F+2)*512)
  b.set([208,207,17,224,161,177,26,225])
  w(b,24,62);w(b,26,3);w(b,28,65534);w(b,30,9);w(b,32,6)
  d(b,44,F);d(b,48,0);d(b,56,4096);d(b,60,end);d(b,68,end);b.fill(255,76,512)
  const fat=(n+2)*512
  b.fill(255,fat)
  d(b,fat,end)
  for(let i=1;i<=n;i++)d(b,fat+4*i,i===n||i===main?end:i+1)
  for(let i=0;i<F;i++){d(b,76+i*4,n+1+i);d(b,fat+4*(n+1+i),0xfffffffd)}
  const directory=[[512,'Root Entry',true],[640,'PageMaker',false]]
  if(links)directory.push([768,'AksharaTotals',false])
  for(const [off,name,root] of directory){
   for(let i=0;i<name.length;i++)w(b,off+2*i,name.charCodeAt(i))
   w(b,off+64,2*name.length+2);b[off+66]=root?5:2;b[off+67]=1
   d(b,off+68,free);d(b,off+72,free);d(b,off+76,root?1:free)
   d(b,off+116,root?end:off===640?1:main+1)
   d(b,off+120,root?0:(off===640?main:extra)*512)
  }
  if(links){
   d(b,640+72,2);b[768+67]=0
   b.set(links,1024+main*512)
  }
  b.set(data,1024);return b
 }
 function stream(b,metadata=null){
  check(u(b,30)===9&&l(b,44)<=109)
  function sector(i){check(i<Math.floor(b.length/512)-1);return b.subarray(512*(1+i),512*(2+i))}
  const fat=join(Array.from({length:l(b,44)},(_,i)=>sector(l(b,76+i*4))))
  function chain(i){
   const visited=new Set(),parts=[]
   while(i!==end){check(!visited.has(i));visited.add(i);parts.push(sector(i));i=l(fat,i*4)}
   return join(parts)
  }
  const dir=chain(l(b,48))
  let data
  for(let i=0;i<dir.length;i+=128){
   if(!dir[i+66]||dir[i+66]===5)continue
   const name=new TextDecoder('utf-16le').decode(dir.slice(i,i+Math.max(0,u(dir,i+64)-2)))
   if(name==='AksharaTotals'&&dir[i+66]===2){
    if(metadata){
     const size=l(dir,i+120)
     check(!metadata.bytes&&size>=4096&&size<=1024*1024,'Invalid table link stream')
     metadata.bytes=chain(l(dir,i+116)).slice(0,size)
    }
    continue
   }
   check(!data&&name==='PageMaker','Multiple streams cannot be rewritten')
   data=chain(l(dir,i+116)).slice(0,l(dir,i+120))
  }
  check(data&&u(data,6)===0x99ff)
  return data
 }
 function records(data){
  const entries=[],seen=new Set()
  function walk(a,count,depth){
   check(depth<32&&!seen.has(a)&&a+count*10<=data.length);seen.add(a)
   for(let i=0;i<count;i++){
    const kind=data[a+1],n=u(data,a+2)
    if(!kind&&n){walk(l(data,a+4),n,depth+1);a+=10}
    else{entries.push(a);a+=16}
    check(entries.length<=65535)
   }
  }
  walk(l(data,48),u(data,46),0)
  return entries
 }
 function builder(base,table){
  const parts=[base];let off=base.length
  function put(id,type,count,data){
   const at=pad(off,64)
   parts.push(new Uint8Array(at-off),data);off=at+data.length
   const r=table[id]??new Uint8Array(16)
   r[1]=type;w(r,2,count);d(r,4,count?at:0);w(r,8,65535);r[10]=1;r[11]=type
   table[id]=r
  }
  function finish(){
   const pos=pad(off,64)
   parts.push(new Uint8Array(pos-off),...table)
   w(base,46,table.length);d(base,48,pos)
   for(const i of [22,26])d(base,i,pos+16*table.length)
   return compound(join(parts))
  }
  return {put,finish,offCandidate:()=>off}
 }
 const raw=text=>Uint8Array.from(text,pmdByte)
 const ink=(s)=>{check(/^#[a-f0-9]{6}$/i.test(s),'Invalid color');return s.toLowerCase()}
 function encodeText(f){
  check(f.text&&f.text.length<=65535,'Empty or oversized text frame')
  check(!f.text.includes('\r')&&!f.text.includes('\0'),'Unsupported control character')
  const bytes=raw(f.text)
  check(bytes.length===f.text.length)
  return bytes
 }
 const defaults={"header": "AAAAAAAA/5kgAAkCBgAMAAUAbMUsEID+AACA/gAAAAAAAAAAAAABAAAAMwAAACAAAO8AAP//AAAAAAAAAAAAAAAAIAAA7wAA//8AAAAAAAAAAAAAAPDAAAAAAAAAAAp810QAAAAABQDADwAATVAyBjR0IhD/////AukfAAAABQA=", "global": "LzEBABEAAgADAAQABgAHAAgACQAOAKgCAAAFAP//////////////////DAANAAEAAQABAAAAMNAQ4QAA8B4AABDh0C/wHgKAAoD+f/5/RElTUExBWQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAERJU1BMQVkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABOb25lAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAYAAEAQAAQAAAAEAAAAECAQAAAAAAAAAAAAAAAAAAAAUAAAAAAAADAAEA8AABAAAAAQB4AP//AwAAAP//fwAAALwCRwJNAU0BAABkAAAAHQACAf////8AAAAAAAAAAAAAKAB4AEsAlgBkAPv/GQAAANACAAAAAAAAAAAAAAAFAAADAGQAAAAAAP//AAAAAAAFAAADAGQAAAAAAP//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCPAA8ADwAPAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAEAAQBDb250ZW50cwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAF50AAAAAAAAAQABAAEASW5kZXgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABACAgAAAAAAAALF4+AAAAAAA7Xj4AAAAAAF49AAAAAAAALl4+AAAAAAAAAAAAAAAAAI8KAAAsAQkAGAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDOlxQcm9ncmFtIEZpbGVzICh4ODYpXEFkb2JlXFBhZ2VNYWtlciA3LjAgVHJ5b3V0XFJTUkNcVVNFTkdMU0gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQB4AAEAAAAAAAAAQQDQAgAA0AIAAA4ADgABAAEAZABkAAYA6ANo1EjlYPq4GqAFSOWYK7ga8ADwAPAA8AAAAPAAAAAAAAAA8AAAAAAAAAAAAQAAAAAEAAUAAAAKAAAAZADoA+8A6APwAGIC+AKgAKQGAAAAAA4AFAAAAAAAAAAQ4QEAAAAAAAEA8AAgIC4uLS1fXwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABoA6f8+B/ADEAAPAAAAAAH//wAAAQAAAAoACwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "page": "CAAUAAcAAADeFwAAcwEAAAEAAQAAAAAAAAAAAPAA8ABo1GD6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACgBZgrAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAGjUSOVg+rgaoAVI5ZgruBoAAAAAAQAAAA==", "block": "FQAWABcAGAAZABoA/////wAAAAAhAP////8AAAAAAAABAAAA", "shape": "AQMAAAAAPQro8rATCPQCAgAAAAAAAAAAAAD///////8BAAAAAQAAAAECAQH/////IAEAAAAA////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAA//////////8CAAAA", "rect": "BAMAAAAA9A8P9QwpKgMBCAAAAAAAAAAAAAD///////8AAAAFAAAAAAMAAABkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/////////////wAA/////////////wAA/////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABkAAAAAAABAAAAAAAAAAAAAAAAAAAA//////////8BAAAA", "props": "BQAAAAEAAQAAAHMJIAEgAf//AAABAAAAAAAAAAAAAAA=", "lines": "BQBAAAAAIAHAAAAA7gJzCQ==", "chars": "BQAAAHgA//8DAAYA//9/AAAAvAJHAk0BTQEAAGQA", "para": "BQAdAAIB/////wAAAAAAAAAAAAAoAHgASwCWAGQA+/8ZAAAA0AIAAAAAAAAAAAAAAAUAAAMAZAAAAAAA//8AAAAAAAUAAAMAZAAAAAAA//8=", "style": "BQAAAA=="}
 const record=k=>Uint8Array.from(atob(defaults[k]),c=>c.charCodeAt(0))
 // Uncompressed, one-strip RGB TIFF for placed images; no dependency on a system codec.
 async function raster(f){
  check(!f.metafile,'Preserve the original PMD when saving a metafile')
  check(f.src&&!f.crop&&!f.shape&&!f.strokeWidth,'Cropped, shaped or empty image frame')
  const img=new Image()
  img.src=f.src;await img.decode()
  const width=img.naturalWidth,height=img.naturalHeight
  check(width*height<2100000,'Image is too large for the PMD writer')
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0)
  const rgba=ctx.getImageData(0,0,width,height).data
  const pixels=new Uint8Array(width*height*3)
  for(let i=0,j=0;i<rgba.length;i+=4){
   check(rgba[i+3]===255,'Transparent image')
   pixels[j++]=rgba[i];pixels[j++]=rgba[i+1];pixels[j++]=rgba[i+2]
  }
  const header=new Uint8Array(160)
  w(header,0,0x4949);w(header,2,42);d(header,4,8);w(header,8,10)
  const tags=[[256,4,width],[257,4,height],[258,3,144],[259,3,1],[262,3,2],[273,4,160],[277,3,3],[278,4,height],[279,4,pixels.length],[284,3,1]]
  tags.forEach(([id,type,value],i)=>{
   const off=10+12*i;w(header,off,id);w(header,off+2,type);d(header,off+4,id===258?3:1);d(header,off+8,value)
  })
  for(const pos of [144,146,148])w(header,pos,8)
  const ratio=Math.min(f.w/width,f.h/height)
  if(!f.pictureId){
   f.x+=(f.w-width*ratio)/2;f.y+=(f.h-height*ratio)/2;f.w=width*ratio;f.h=height*ratio
  }
  f.bitmap={header,pixels}
 }
 // Render the path subset of embedded Enhanced Metafiles without executing
 // native metafile commands. Keep the original records intact on PMD save.
 function emfPreview(bytes,uri){
  const dv=view(bytes),c=document.createElement('canvas')
  const width=l(bytes,16)+1,height=l(bytes,20)+1
  if(width>2048||height>2048||bytes.length>4000000)return uri
  c.width=width;c.height=height
  const g=c.getContext('2d'),objects=new Map()
  let depth=0,painted=false,path=false,rule='evenodd',last=[0,0]
  const stack=[]
  function pen(style,width,strokeStyle){
   const unit=Math.max(1,width)
   const dash=({1:[4,2],2:[1,2],3:[4,2,1,2],4:[4,2,1,2,1,2]})[style&15]||[]
   return {strokeStyle:(style&15)===5?'transparent':strokeStyle,lineWidth:unit,dash:dash.map(v=>v*unit)}
  }
  g.lineJoin='round'
  for(let a=0;a+8<=bytes.length;){
   const type=l(bytes,a),n=l(bytes,a+4)
   if(n<8||a+n>bytes.length||n%4)return uri
   const uint=i=>l(bytes,a+i),int=i=>uint(i)|0
   const color=i=>'rgb('+Array.from(bytes.slice(a+i,a+i+3)).join(',')+')'
   if(type===14)break
   if(type===33){if(++depth>64)return uri;g.save();stack.push({rule,last})}
   if(type===34&&depth&&n>=12){
    const levels=int(8)<0?-int(8):depth-int(8)+1
    if(levels<=0||levels>depth)return uri
    for(let j=0;j<levels;j++){g.restore();depth--;({rule,last}=stack.pop())}
   }
   if(type===19&&n>=12)rule=uint(8)===2?'nonzero':'evenodd'
   if(type===35&&n>=32){
    const m=Array.from({length:6},(_,j)=>dv.getFloat32(a+8+j*4,true))
    if(!m.every(Number.isFinite))return uri
    g.setTransform(...m)
   }
   if(type===36&&n>=36){
    const m=Array.from({length:6},(_,j)=>dv.getFloat32(a+8+j*4,true))
    if(m.some(x=>!Number.isFinite(x)))return uri
    if(uint(32)===1)g.resetTransform()
    else if(uint(32)===2)g.setTransform(new DOMMatrix(m).multiply(g.getTransform()))
    else if(uint(32)===3)g.transform(...m)
    else if(uint(32)===4)g.setTransform(...m)
   }
   if(type===38&&n>=28)objects.set(uint(8),pen(uint(12),Math.abs(int(16)),color(24)))
   if(type===39&&n>=24)objects.set(uint(8),{fillStyle:uint(12)===1?'transparent':color(16)})
   if(type===95&&n>=48)objects.set(uint(8),pen(uint(28),uint(32),color(40)))
   if(type===40&&n>=12)objects.delete(uint(8))
   if(type===37&&n>=12){
    const id=uint(8)
    const obj=objects.get(id)
    if(obj?.dash){g.strokeStyle=obj.strokeStyle;g.lineWidth=obj.lineWidth;g.setLineDash(obj.dash)}
    else if(obj)g.fillStyle=obj.fillStyle
    else if(id>=0x80000000&&id<=0x80000005)g.fillStyle=['white','#c0c0c0','#808080','#404040','black','transparent'][id-0x80000000]
    else if(id>=0x80000006&&id<=0x80000008){
     g.strokeStyle=['white','black','transparent'][id-0x80000006];g.lineWidth=1;g.setLineDash([])
    }
   }
   if(type===59){g.beginPath();path=true}
   if(type===60)path=false
   if(type===61)g.closePath()
   if(type===27&&n>=16){last=[int(8),int(12)];g.moveTo(...last)}
   if(type===54&&n>=16){
    if(!path){g.beginPath();g.moveTo(...last)}
    last=[int(8),int(12)];g.lineTo(...last)
    if(!path){g.stroke();painted=true}
   }
   if(type===62||type===63){g.fill(rule);painted=true}
   if(type===64||type===63){g.stroke();painted=true}
   if(type===67&&n>=12&&uint(8)===1)g.clip(rule)
   if([42,43,44].includes(type)&&n>=24){
    if(!path)g.beginPath()
    const x=int(8),y=int(12),w=int(16)-x,h=int(20)-y
    if(type===42){g.moveTo(x+w,y+h/2);g.ellipse(x+w/2,y+h/2,Math.abs(w/2),Math.abs(h/2),0,0,Math.PI*2)}
    else if(type===44&&n>=32)g.roundRect(x,y,w,h,{x:Math.abs(int(24)/2),y:Math.abs(int(28)/2)})
    else g.rect(x,y,w,h)
    if(!path){g.fill(rule);g.stroke();painted=true}
   }
   // EMF has paired 16- and 32-bit point encodings, including poly-polygons.
   const small=type>=85&&type<=91,op=small?type-83:type
   if(op>=2&&op<=8&&n>=28){
    const compound=op>=7,groups=compound?uint(24):1,step=small?4:8
    const start=compound?32+4*groups:28
    if(!groups||groups>65535||start>n)return uri
    const count=uint(compound?28:24)
    if(count*step+start>n||count>500000)return uri
    const coord=i=>small?dv.getInt16(a+start+2*i,true):int(start+4*i)
    const polygon=op===3||op===8,extend=op===5||op===6,curve=op===2||op===5
    if(!path){g.beginPath();if(extend)g.moveTo(...last)}
    let j=0
    for(let k=0;k<groups;k++){
     const end=j+(compound?uint(32+4*k):count)
     if(end>count||end===j)return uri
     if(!extend){g.moveTo(coord(2*j),coord(2*j+1));j++}
     while(j<end){
      if(curve){
       if(j+3>end)return uri
       g.bezierCurveTo(...Array.from({length:6},(_,z)=>coord(2*j+z)));j+=3
      }else{g.lineTo(coord(2*j),coord(2*j+1));j++}
     }
     if(polygon)g.closePath()
    }
    if(j!==count)return uri
    if(extend)last=[coord(2*j-2),coord(2*j-1)]
    if(!path){if(polygon)g.fill(rule);g.stroke();painted=true}
   }
   a+=n
  }
  return painted?c.toDataURL():uri
 }
 async function tiffPreview(bytes){
  try{return pngPreview(await tiffPixels(bytes))}
  catch{throw Error('Cannot read this TIFF. Use an opaque TIFF under 2.1 megapixels with raw, LZW, PackBits or Deflate compression.')}
 }
 async function decodeRaster(uri){
  if(!uri.startsWith('data:image/tiff;base64,'))return uri
  const bytes=Uint8Array.from(atob(uri.split(',')[1]),c=>c.charCodeAt(0))
  if(bytes.length>=88&&l(bytes,0)===1&&l(bytes,40)===0x464d4520)return emfPreview(bytes,uri)
  try{return pngPreview(await tiffPixels(bytes))}catch{return uri}
 }
 // PM7 stores a full TIFF in a type 14 slot. The legacy converter also
 // consumes the following slot. Older Akshara files split the TIFF there.
 function pictureBytes(data,table,id){
  const at=table[id]
  check(at!=null)
  const parts=[]
  let length=0
  function part(a){
   const start=l(data,a+4),n=u(data,a+2)
   length+=n
   check(data[a+1]===14&&start+n<=data.length&&length<=8*1024*1024)
   parts.push(data.subarray(start,start+n))
  }
  function read(a){
   if(data[a+1]!==1)return part(a)
   const n=u(data,a+2),start=l(data,a+4)
   check(n<1024&&start+n*10<=data.length)
   for(let j=0;j<n;j++)part(start+10*j)
  }
  read(at)
  if(length===160&&u(parts[0],0)===0x4949)read(table[id+1])
  return join(parts)
 }
 // Decode one strip into its declared size. TIFF LZW is MSB first
 // and increases its code width one entry before the next power of two.
 function unpackStrip(src,compression,length){
  if(compression===1){check(src.length===length);return src.slice()}
  const out=new Uint8Array(length)
  let pos=0
  if(compression===32773){
   for(let i=0;i<src.length;){
    const control=src[i++]
    if(control===128)continue
    const n=control<128?control+1:257-control
    check(pos+n<=length)
    if(control<128){
     check(i+n<=src.length)
     out.set(src.subarray(i,i+n),pos);i+=n
    }else{
     check(i<src.length)
     out.fill(src[i++],pos,pos+n)
    }
    pos+=n
   }
  }else{
   check(compression===5)
   const prefix=new Uint16Array(4096),suffix=new Uint8Array(4096),stack=new Uint8Array(4096)
   let bit=0,width=9,next=258,previous=-1,first=0
   while(bit+width<=src.length*8){
    let code=0
    for(let i=0;i<width;i++,bit++)code=code*2+((src[bit>>3]>>(7-bit%8))&1)
    if(code===257)break
    if(code===256){width=9;next=258;previous=-1;continue}
    check(code<next||code===next&&previous>=0)
    let k=code,n=0
    if(k===next){stack[n++]=first;k=previous}
    while(k>=258){stack[n++]=suffix[k];k=prefix[k]}
    check(k<256&&pos+n+1<=length)
    out[pos++]=first=k
    while(n)out[pos++]=stack[--n]
    if(previous>=0&&next<4096){
     prefix[next]=previous;suffix[next++]=first
     if(width<12&&next===(1<<width)-1)width++
    }
    previous=code
   }
  }
  check(pos===length)
  return out
 }
 async function tiffPixels(b){
  const little=b[0]===73,dv=view(b)
  const u=(_,i)=>dv.getUint16(i,little),l=(_,i)=>dv.getUint32(i,little)
  check((little||b[0]===77)&&b[0]===b[1]&&u(b,2)===42)
  const dir=l(b,4),count=u(b,dir),tags=new Map()
  check(count<=256&&dir+2+count*12<=b.length)
  for(let i=0;i<count;i++){
   const a=dir+2+i*12
   tags.set(u(b,a),a)
  }
  function values(tag,fallback){
   const a=tags.get(tag)
   if(a==null)return [fallback]
   const type=u(b,a+2),size=type===3?2:4,n=l(b,a+4)
   check((type===3||type===4)&&n&&n<=65535)
   const start=n*size<=4?a+8:l(b,a+8)
   check(start+n*size<=b.length)
   return Array.from({length:n},(_,j)=>(size===2?u:l)(b,start+j*size))
  }
  const one=(tag,d)=>values(tag,d)[0]
  const width=one(256),height=one(257),samples=one(277,1),mode=one(262)
  const planar=one(284,1),orientation=one(274,1),bits=one(258,1)
  check(width>0&&height>0&&width*height<2100000&&[1,2].includes(planar)&&orientation>=1&&orientation<=8)
  check([1,2,4,8,16].includes(bits)&&values(258,1).every(v=>v===bits)&&values(339,1).every(v=>v===1))
  check(samples===1&&[0,1,3].includes(mode)||samples===3&&mode===2||samples===4&&mode===5&&one(332,1)===1)
  check(one(266,1)===1)
  const palette=mode===3?values(320):null,levels=2**bits
  if(palette)check(palette.length===3*levels)
  const tiled=tags.has(324)
  const offsets=values(tiled?324:273),sizes=values(tiled?325:279),pixels=new Uint8Array(width*height*3)
  const rows=tiled?one(323):Math.min(height,one(278,height)),tileWidth=tiled?one(322):width
  const compression=one(259,1),predictor=one(317,1)
  const channels=planar===1?samples:1,planes=planar===1?1:samples
  const across=Math.ceil(width/tileWidth),strips=across*Math.ceil(height/rows)
  const stride=Math.ceil(tileWidth*channels*bits/8)
  check(tileWidth>0&&stride*rows*strips*planes<=32*1024*1024,'TIFF tile limit')
  check(rows>0&&offsets.length===sizes.length&&offsets.length===strips*planes)
  check(predictor===1||predictor===2&&bits>=8)
  const data=new Uint16Array(width*height*samples)
  let encoded=0
  for(const [k,start] of offsets.entries()){
   const stop=start+sizes[k],y0=Math.floor(k%strips/across)*rows,plane=Math.floor(k/strips)
   const x0=k%across*tileWidth
   encoded+=sizes[k]
   check(stop<=b.length&&encoded<=b.length)
   const lines=Math.min(rows,height-y0),size=stride*(tiled?rows:lines),src=b.subarray(start,stop)
   let raw
   if(compression===8||compression===32946){
    const reader=new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    raw=new Uint8Array(size)
    let pos=0
    try{
     while(true){
      const {value,done}=await reader.read()
      if(done)break
      check(pos+value.length<=size)
      raw.set(value,pos);pos+=value.length
     }
     check(pos===size)
    }finally{await reader.cancel()}
   }else raw=unpackStrip(src,compression,size)
   const v=view(raw)
   for(let y=0;y<lines;y++)for(let x=0;x<Math.min(tileWidth,width-x0)*channels;x++){
    const at=y*stride+Math.floor(x*bits/8)
    const i=((y0+y)*width+x0+Math.floor(x/channels))*samples+plane+x%channels
    let sample=bits===16?v.getUint16(at,little):raw[at]>>(8-bits-x*bits%8)&(levels-1)
    if(predictor===2&&x>=channels)sample=(sample+data[i-samples])%levels
    data[i]=sample
   }
  }
  const swap=orientation>=5,outWidth=swap?height:width
  const byte=v=>Math.round(v*255/(levels-1))
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const i=(y*width+x)*samples
   const tx=[2,3,7,8].includes(orientation)?width-x-1:x
   const ty=[3,4,6,7].includes(orientation)?height-y-1:y
   const j=3*(swap?tx*outWidth+ty:ty*outWidth+tx)
   for(let ch=0;ch<3;ch++){
    if(palette)pixels[j+ch]=palette[ch*levels+data[i]]>>>8
    else if(mode===5)pixels[j+ch]=Math.round((255-byte(data[i+ch]))*(255-byte(data[i+3]))/255)
    else if(mode===2)pixels[j+ch]=byte(data[i+ch])
    else pixels[j+ch]=mode?byte(data[i]):255-byte(data[i])
   }
  }
  return {width:outWidth,height:swap?width:height,pixels}
 }
 function pngPreview({width,height,pixels}){
  const c=document.createElement('canvas');c.width=width;c.height=height
  const ctx=c.getContext('2d'),image=ctx.createImageData(width,height)
  for(let i=0,j=0;i<pixels.length;i+=3){
   image.data[j++]=pixels[i];image.data[j++]=pixels[i+1];image.data[j++]=pixels[i+2];image.data[j++]=255
  }
  ctx.putImageData(image,0,0);return c.toDataURL()
 }
 function writePicture(sh,f,table,put,offset,original){
  const {header,pixels}=f.bitmap,width=l(header,18),height=l(header,30)
  const slot=original?.slot??table.length
  check(width<=65535&&height<=65535&&slot<65535)
  sh[0]=6;sh.fill(0,32,190)
  for(const [at,v] of [[36,width],[38,height],[44,width],[46,height],[48,slot],[50,6],[52,1],[60,0x4242],[62,16],[64,96],[66,96],[72,1],[224,0xeeee]])w(sh,at,v)
  d(sh,76,free)
  if(original){
   sh.set(original.fields,32)
   d(sh,254,original.id)
   return
  }
  const bytes=join([header,pixels])
  if(bytes.length<=65535)put(slot,14,bytes.length,bytes)
  else{
   const n=Math.ceil(bytes.length/32768),sub=new Uint8Array(n*10)
   const first=pad(offset(),64)+sub.length
   for(let j=0;j<n;j++){
    sub[10*j+1]=14;w(sub,10*j+2,Math.min(32768,bytes.length-32768*j))
    d(sub,10*j+4,first+j*32768);w(sub,10*j+8,65535)
   }
   put(slot,1,n,join([sub,bytes]))
   table[slot][10]=3;table[slot][11]=14
  }
  put(slot+1,14,1,new Uint8Array(1))
 }
 function connectMask(list,f,sh){
  if(!f.maskOutline)return
  const picture=list.at(-1)
  check(picture?.[0]===6&&[4,5,12].includes(sh[0]),'Missing mask picture')
  d(picture,226,l(sh,254))
 }
 // Native cached lines count encoded characters, including hard returns.
 // Break at word boundaries first and only split a long word if it cannot fit.
 function linePosition(f,alignment,first,width){
  const left=(f.leftIndent||0)+(first?f.firstLine||0:0)
  const available=f.w-left-(f.rightIndent||0)
  const space=Math.max(0,available-width)
  return {available:Math.max(1,available),offset:left+(alignment==='right'?space:alignment==='center'?space/2:0)}
 }
 function layoutLines(f,template,bands){
  const ctx=document.createElement('canvas').getContext('2d'),result=[]
  const alignments=paragraphAlignments(f)
  let width=0,em=0,count=0,paragraph=0,first=true,lineLead=0
  let y=0,skip=0,west=0,east=0,limit
  const step=Math.max(1,(f.size||runsOf(f)[0].size)*(f.leading||1.2))
  function measure(){
   const full=linePosition(f,alignments[paragraph],first,0).available
   skip=west=east=0
   limit=full
   if(!bands)return
   const {count,left,right}=bands
   while(y+skip<f.h&&skip+step<1600){
    west=east=0
    for(let j=Math.floor((y+skip)*count/f.h);j<=Math.min(count,Math.ceil((y+skip+step)*count/f.h));j++){
     west=Math.max(west,left[j]);east=Math.max(east,right[j])
    }
    limit=full-west-east
    if(limit>=Math.min(step,full))return
    skip+=step
   }
   west=east=0;limit=full
  }
  measure()
  function flush(flags){
   const line=template.slice(),advance=Math.round(10*(lineLead||(f.autoLeading?em:f.size||em)*(f.leading||1.2)))*2
   // PageMaker advances after painting a line. A blocked band must
   // precede the next baseline, not follow it.
   if(skip){
    const spacer=template.slice()
    w(spacer,0,0);w(spacer,2,result.length?32:64);w(spacer,4,160)
    w(spacer,6,skip*20);w(spacer,8,0);w(spacer,10,0);w(spacer,12,0);w(spacer,14,f.w*20)
    result.push(spacer)
   }
   w(line,0,count);w(line,2,flags);w(line,6,advance);w(line,8,em*16)
   if(f.compactCell){
    check(width<=f.w*1.15,'Cell text exceeds the available width')
    width=Math.min(width,f.w)
   }
   w(line,12,Math.min(65535,width*20));w(line,14,(f.w-west-east)*20)
   const {offset}=linePosition(f,alignments[paragraph],first,width+west+east)
   w(line,10,(offset+west)*20)
   y+=skip+advance/20
   result.push(line);width=em=count=lineLead=0
   first=flags===82
   if(first)paragraph++
   measure()
  }
  for(const r of runsOf(f)){
   ctx.font=(r.italic?'italic ':'')+(r.bold?'bold ':'')+(r.size*(r.script ? .65 : 1))+'px '+JSON.stringify(r.font)
   for(const [token] of r.text.matchAll(/\n|[^\s]+[ \t]*|[ \t]+|./gu)){
    if(token==='\n'){lineLead=Math.max(lineLead,r.leadPt||0);em=Math.max(em,r.size);count++;flush(82);continue}
    const measureToken=s=>ctx.measureText(r.caps==='uppercase'?s.toUpperCase():s).width
    const extent=measureToken(token)
    if(!f.compactCell&&count&&width+extent>limit)flush(50)
    for(const piece of f.compactCell||extent<=limit?[token]:token){
     const advance=piece===token?extent:measureToken(piece)
     if(!f.compactCell&&count&&width+advance>limit)flush(50)
     width+=advance;lineLead=Math.max(lineLead,r.leadPt||0);em=Math.max(em,r.size);count+=piece.length
    }
   }
  }
  if(count)flush(64)
  return result
 }
 // A native record ID is scoped to a class, independent of the directory
 // index. Each 14-byte class entry ends with the next unallocated ID.
 function recordIds(base,table){
  const directory=l(base,86),classes=base[42]
  check(directory>=154&&classes>40&&directory+14*classes<=base.length,'Missing native record counters')
  const counters=new Map()
  for(const [type,size] of [[5,472],[25,258],[26,36],[27,24],[40,26]]){
   const at=directory+14*type
   check(u(base,at+4)===size,'Unexpected native record length')
   counters.set(type,at+10)
   let next=Math.max(1,l(base,at+10))
   function scan(r){
    if(r[1]!==type)return
    const start=l(r,4),count=u(r,2)
    check(start+count*size<=base.length,'Truncated native record list')
    for(let i=1;i<=count;i++)next=Math.max(next,l(base,start+i*size-4)+1)
   }
   for(const r of table){
    if(r[1]===1&&r[11]===type){
     for(let i=0;i<u(r,2);i++)scan(base.subarray(l(r,4)+10*i))
    }else scan(r)
   }
   check(next<free,'Record identifiers exhausted')
   d(base,at+10,next)
  }
  return type=>{
   const at=counters.get(type),id=l(base,at)
   check(id<free-1,'Record identifiers exhausted')
   d(base,at,id+1)
   return id
  }
 }
 function writeStory(f,sh,id,start,put,font,color,seed,blocks,pageId=1,frameId=1){
  check(!f.strokeWidth&&(!f.fill||f.fill==='transparent'),'Text frame border or fill cannot be represented in this PMD')
  const bytes=encodeText(f),block=record('block')
  blocks.push(block);d(sh,32,id);d(block,32,id)
  for(let j=0;j<6;j++)w(block,j*2,start+j)
  const props=record('props').slice(0,24),lines=record('lines')
  d(sh,36,frameId);d(props,20,frameId);d(props,6,pageId)
  w(props,0,bytes.length);w(props,10,f.w*20);w(lines,14,f.w*20)
  const lineRecords=layoutLines(f,lines)
  const height=lineRecords.reduce((h,line)=>h+u(line,6),0)
  if(seed)w(sh,48,Math.round(24*runsOf(f).reduce((max,r)=>Math.max(max,r.size),0)))
  w(props,4,lineRecords.length);w(props,12,Math.min(height,65535));w(props,14,Math.min(height,65535))
  put(start,27,1,props);put(start+1,9,lineRecords.length,join(lineRecords));put(start+2,13,bytes.length,bytes)
  const chars=runsOf(f).map(r=>{
   check(!r.tracking&&!r.rise&&(!r.caps||['normal','uppercase','small-caps'].includes(r.caps)),'Advanced character formatting cannot be represented in this PMD')
   const ch=record('chars')
   const leading=Math.round((r.leadPt||(f.size||r.size)*(f.leading||1.2))*10)
   check(leading>0&&leading<=32767,'Leading outside PageMaker range')
   w(ch,6,f.autoLeading?65535:leading)
   w(ch,0,r.text.length);w(ch,2,font(r.font));w(ch,4,r.size*10);w(ch,8,color(r.color||'#000000'))
   w(ch,10,(r.bold?1:0)|(r.italic?2:0)|(r.underline?4:0)|(r.strike?0x100:0)|
    (r.caps==='uppercase'?0x800:r.caps==='small-caps'?0x1000:0)|
    (r.script==='super'?0x200:r.script==='sub'?0x400:0));return ch
  })
  put(start+3,28,chars.length,join(chars))
  const paras=[],styles=[],alignments=paragraphAlignments(f)
  for(const segment of f.text.match(/[^\n]*\n|[^\n]+$/g)){
   const para=record('para'),style=record('style')
   w(para,0,segment.length);para[3]=({left:0,right:1,center:2,justify:3,force:4})[alignments[paras.length]]||0
   for(const [offset,key] of [[10,'leftIndent'],[12,'firstLine'],[14,'rightIndent']]){
    const twips=Math.round((f[key]||0)*20)
    check(twips>=-32768&&twips<=32767,'Indent outside PMD range')
    w(para,offset,twips&65535)
   }
   w(style,0,segment.length);paras.push(para);styles.push(style)
  }
  put(start+4,11,paras.length,join(paras));put(start+5,12,styles.length,join(styles))
 }
 // PMD stores the rotated bounding rectangle in the shape and the original
 // dimensions plus the transformed upper-left corner in a 26-byte XFORM.
 function writeBounds(shape,frame,page,transforms,allocate){
  const angle=Math.round((frame.angle||0)*1000),r=angle*Math.PI/180000
  const c=Math.cos(r),s=Math.sin(r)
  const width=Math.round(frame.w*20),height=Math.round(frame.h*20)
  const cx=(frame.x+frame.w/2-page.w/2)*20,cy=(frame.y+frame.h/2-page.h/2)*20
  const dx=(Math.abs(width*c)+Math.abs(height*s))/2,dy=(Math.abs(width*s)+Math.abs(height*c))/2
  function coords(a,at,values){
   values.forEach((v,j)=>{
    const n=Math.round(v)
    check(n>=-32768&&n<=32767,'Frame outside PMD coordinates')
    w(a,at+2*j,n)
   })
  }
  coords(shape,6,[cx-dx,cy-dy,cx+dx,cy+dy])
  if(!angle){d(shape,28,free);return}
  const tr=new Uint8Array(26),key=allocate(40)
  check(key<free&&transforms.length<65535,'Transform directory full')
  d(tr,0,-angle)
  coords(tr,10,[-width/2,-height/2,width/2,height/2,cx-(width*c-height*s)/2,cy-(width*s+height*c)/2])
  d(tr,22,key);transforms.push(tr);d(shape,28,key)
 }
 const shapeCodes={line:3,box:4,circle:5,polygon:12}
 const pens={solid:0,double:1,heavyOuter:2,heavyInner:3,dash:5,dot:7}
 function coord(b,i,n){check(Math.abs(n*20)<=32767,'Page coordinates too large');w(b,i,n*20)}
 // PageMaker can represent empty picture frames as standalone outlines.
 // For decorated stories, put the background before the text record.
 // Mask offsets are local to the picture, but PMD stores two independent
 // objects whose centers are expressed in page coordinates.
 function maskBounds(f){
  const {x,y,w,h}=f.mask,a=(f.angle||0)*Math.PI/180
  const dx=(x+w/2-.5)*f.w,dy=(y+h/2-.5)*f.h
  return {x:f.x+f.w*(1-w)/2+dx*Math.cos(a)-dy*Math.sin(a),
   y:f.y+f.h*(1-h)/2+dx*Math.sin(a)+dy*Math.cos(a),w:w*f.w,h:h*f.h,angle:(f.angle||0)+(f.mask.rotation||0)}
 }
 function relativeMask(f,outline){
  const a=(f.angle||0)*Math.PI/180
  const dx=outline.x-f.x+(outline.w-f.w)/2,dy=outline.y-f.y+(outline.h-f.h)/2
  const w=outline.w/f.w,h=outline.h/f.h
  return {outline:{...outline,angle:0},rotation:(outline.angle||0)-(f.angle||0),w,h,
   x:(1-w)/2+(dx*Math.cos(a)+dy*Math.sin(a))/f.w,
   y:(1-h)/2+(dy*Math.cos(a)-dx*Math.sin(a))/f.h}
 }
 function frameParts(f){
  if(f.kind==='image'&&f.src&&f.shape&&!f.mask){
   const outline={...f,kind:f.shape,fill:'transparent'}
   for(const k of ['shape','src','fileName','emptyFrame'])delete outline[k]
   f={...f,strokeWidth:0,mask:{outline,x:0,y:0,w:1,h:1}}
   delete f.shape
  }
  if(f.kind==='image'&&f.src&&f.mask){
   const {outline}=f.mask
   check(!outline.radius,'Rounded mask')
   const pic={...f};delete pic.mask
   return [pic,{...outline,maskOutline:true,behindText:f.behindText,nativeDepth:f.nativeDepth,
    ...maskBounds(f)}]
  }
  const empty=f.kind==='image'&&!f.src,story=f.kind==='text'
  if(!empty&&!(story&&(f.strokeWidth||f.fill&&f.fill!=='transparent')))return [f]
  const box={...f,kind:empty?f.shape||'box':'box',text:'',stroke:f.stroke||'#000000',
   fill:f.fill||'transparent',strokeWidth:f.strokeWidth??(empty?1:0)}
  if(empty)box.emptyFrame=true
  delete box.shape
  if(empty||!f.text)return [box]
  return [box,{...f,strokeWidth:0,fill:'transparent'}]
 }
 function readWrap(sh,points){
  if(![2,8].includes(sh[14])||![2,8].includes(sh[15]))return
  const gaps=[16,18,20,22].map(at=>view(sh).getInt16(at,true)/20)
  if(gaps.some(n=>n<0))return
  const wrap={mode:sh[15]===2?'skip':'box',side:'auto',gap:gaps[0]}
  if(gaps.some(n=>n!==gaps[0]))wrap.gaps=gaps
  if(sh[14]===8){
   check(sh[15]===8&&points&&points.length>=3&&points.length<=512,'Unsupported custom contour')
   wrap.mode='contour'
   wrap.points=points.map(pt=>[0,2].map(k=>view(pt).getInt16(k,true)/20))
  }
  return wrap
 }
 function writeWrap(sh,f,slot,put){
  if(!f.wrap)return
  const {mode,side,gap,gaps}=f.wrap
  check((['box','contour'].includes(mode)&&side==='auto')||mode==='skip','Choose Larger side for native PageMaker text wrap')
  sh[14]=2;sh[15]=mode==='skip'?2:8
  w(sh,26,65535)
  if(mode==='contour'){
   const points=contourPoints(f)
   check(points.length>=3&&points.length<=512&&slot<65535,'Invalid contour directory')
   const bytes=new Uint8Array(4*points.length)
   points.forEach(([x,y],i)=>{coord(bytes,i*4,x);coord(bytes,i*4+2,y)})
   sh[14]=8;w(sh,26,slot)
   put(slot,17,points.length,bytes)
  }
  for(let j=0;j<4;j++){
   const n=gaps?.[j]??gap
   check(Number.isFinite(n)&&n>=0&&n*20<=32767,'Invalid wrap clearance')
   w(sh,16+2*j,n*20)
  }
 }
 function writeDrawing(f,p,sh,color,put,slot,transforms,allocate){
  check(Object.hasOwn(shapeCodes,f.kind)&&!f.radius&&!f.mask,'Unsupported drawing or wrap')
  writeWrap(sh,f,slot+(f.kind==='polygon'?1:0),put)
  const pattern=f.strokeType||'solid',line=f.kind==='line'
  check(Object.hasOwn(pens,pattern),'Unsupported stroke')
  check(![1,2,3].includes(pens[pattern])||f.kind==='box','Compound borders require a rectangle')
  const weight=Math.round((f.strokeWidth??(line?f.h:0))*5)
  check(weight>=0&&weight<=500&&(!line||weight>0),'Invalid stroke weight')
  sh[0]=shapeCodes[f.kind];sh[32]=pens[pattern];w(sh,35,weight)
  d(sh,28,free)
  if(line){
   sh[4]=color(f.stroke||f.color)
   const [a,b]=lineEnds(f)
   const x=a.x-p.w/2,y=a.y-p.h/2,x2=b.x-p.w/2,y2=b.y-p.h/2
   w(sh,38,(x2<x?256:0)+(y2<y?1:0))
   for(const [j,v] of [x,y,x2,y2].entries())coord(sh,40+2*j,v)
   const vertical=Math.abs(x-x2)<.025
   for(const [j,v] of [Math.min(x,x2),Math.min(y,y2),Math.max(x,x2)+(vertical?weight/5:0),Math.max(y,y2)+(vertical?0:weight/5)].entries())coord(sh,6+2*j,v)
   w(sh,48,0);sh[51]=0
   return
  }
  writeBounds(sh,f,p,transforms,allocate)
  sh[4]=f.fill==='transparent'?0:color(f.fill||f.color)
  sh[38]=f.fill==='transparent'?0:f.diagonalHatch?7:2;sh[224]=100
  sh[40]=color(f.stroke||'#000000');sh[44]=100
  // PageMaker 7 empty content frame, with four 12 pt insets. Polygons
  // carry an additional 20-byte vertex descriptor before the frame data.
  if(f.emptyFrame){
   const offset=f.kind==='polygon'?70:50
   for(let i=0;i<8;i+=2)w(sh,offset+i,240)
   sh[offset+12]=1;sh[218]=9
  }
  if(f.kind==='polygon'){
   const points=polygonPoints(f),vertices=f.emptyFrame?points:[...points,f.openPath?points.at(-1):points[0]]
   const data=new Uint8Array(vertices.length*4)
   if(f.emptyFrame||f.openPath){
    sh.copyWithin(182,162,190)
    sh.fill(0,162,182)
   }
   for(const [j,[x,y]] of vertices.entries()){
    coord(data,4*j,(f.angle?-f.w/2:f.x-p.w/2)+x*f.w/100)
    coord(data,4*j+2,(f.angle?-f.h/2:f.y-p.h/2)+y*f.h/100)
   }
   w(sh,46,slot);w(sh,48,1);w(sh,52,1);sh[56]=3;w(sh,58,1000);w(sh,60,1);w(sh,64,points.length)
   if(f.polygonDescriptor?.length===16)sh.set(f.polygonDescriptor,48)
   if(f.openPath)sh[56]=1
   put(slot,17,vertices.length,data)
  }
 }
 // Rehydrate only drawings whose complete shape record can be reproduced
 // from our native template. Unrecognized shapes and opaque groups
 // remain untouched in the background publication.
 // Facing publications put the horizontal origin on the spine. The
 // bounds codecs use half the supplied width as their origin.
 // Native facing pages have separate directories but share a spine.
 // Some older imports already contain a single directory per spread.
 const sheetIndex=(i,facing)=>facing==='paired'?Math.ceil(i/2):i
 function facingPages(bytes){
  const data=stream(bytes)
  return !!(data[l(data,records(data)[0]+4)]&2)
 }
 const sheetSpace=(p,i,facing)=>facing?{w:i%2?p.w*2:0,h:p.h}:p
 function sheetMode(n,count,facing){
  if(n===count)return facing
  check(facing&&n===Math.floor(count/2)+1,'Unsupported spread layout')
  return 'paired'
 }
 // libpagemaker renders one directory per spread. Merge the two lists
 // only for the renderer, never for the original or the PMD writer.
 function renderSpreads(bytes){
  const data=stream(bytes),table=records(data),global=l(data,table[0]+4)
  if(!(data[global]&2))return
  const count=u(data,global+48)
  if(count<2)return
  return appendFrames(bytes,{pages:{length:count}},[],({pages,rows,put,facing})=>{
   if(facing==='paired')return false
   const spreads=[pages[0]]
   for(let i=1;i<pages.length;i+=2){
    const left=pages[i],right=pages[i+1],id=u(left,2)
    spreads.push(left)
    if(!right||id===u(right,2))continue
    const list=rows(id,25,258).concat(rows(u(right,2),25,258))
    put(id,25,list.length,join(list))
   }
   put(1,5,spreads.length,join(spreads))
  })
 }
 async function splitDrawings(bytes,pages,requested){
  const data=stream(bytes),table=records(data),template=record('rect')
  const read=(at,type,size,leaf=false)=>{
   if(!leaf&&data[at+1]===1){
    const off=l(data,at+4),n=u(data,at+2),rows=[]
    check(off+10*n<=data.length)
    for(let i=0;i<n;i++){
     const part=read(off+10*i,type,size,true)
     check(rows.length+part.length<=65535)
     rows.push(...part)
    }
    return rows
   }
   check(at!=null&&data[at+1]===type,'Invalid drawing directory')
   const n=u(data,at+2),off=l(data,at+4)
   check(!n||off+n*size<=data.length)
   return Array.from({length:n},(_,i)=>data.subarray(off+i*size,off+(i+1)*size))
  }
  const sheets=read(table[1],5,472),colors=read(table[8],21,210)
  const pageSlots=sheets.map(row=>u(row,2))
  check(new Set(pageSlots).size===pageSlots.length,'Shared shape lists')
  const facing=sheetMode(sheets.length,pages.length,!!(data[l(data,table[0]+4)]&2))
  const transforms=new Map()
  for(const at of table)if(data[at+1]===40){
   for(const tr of read(at,40,26))transforms.set(l(tr,22),tr)
  }
  function paint(index){
   const c=colors[index]
   check(c)
   const name=new TextDecoder().decode(c.subarray(0,Math.max(0,c.indexOf(0))))
   const value=({Black:'#000000',Paper:'#ffffff',Red:'#ff0000',Green:'#00ff00',Blue:'#0000ff'})[name]||name
   return ink(value)
  }
  const number=(b,i)=>view(b).getInt16(i,true)/20
  const pictures=new Map(),links=new Map()
  if(table[4]!=null&&data[table[4]+1]===16){
   for(const link of read(table[4],16,332)){
    if(u(link,318)!==6||link[304]&128)continue
    const path=link.subarray(16,276),end=path.indexOf(0)
    if(end<1)continue
    const name=new TextDecoder('windows-1252').decode(path.subarray(0,end)).split(/[\\/]/).pop()
    if(name)links.set(l(link,328),{name,size:l(link,12)})
   }
  }
  function imageBounds(sh,p){
    const key=l(sh,28)
    const x=number(sh,6)+p.w/2,y=number(sh,8)+p.h/2
    const f=frame('image',x,y,number(sh,10)-number(sh,6),number(sh,12)-number(sh,8))
    if(key!==free){
     const tr=transforms.get(key)
     check(tr&&!l(tr,4))
     f.angle=-view(tr).getInt32(0,true)/1000
     const width=number(tr,14)-number(tr,10),height=number(tr,16)-number(tr,12)
     f.x+=(f.w-width)/2;f.y+=(f.h-height)/2;f.w=width;f.h=height
    }
    check(f.w>0&&f.h>0)
    return f
  }
  async function decode(sh,p){
   const wrap=readWrap(sh,sh[14]===8?read(table[u(sh,26)],17,4):null)
   if(sh[0]===15){
    const id=l(sh,254),slot=u(sh,48),at=table[slot]
    check((!u(sh,2)&&!l(sh,220)||u(sh,2)===1024&&l(sh,220)===free)&&u(sh,50)===15)
    // Segmented EMFs use a type-1 directory of byte ranges.
    const chunks=[]
    let total=0
    function chunk(pos){
     const start=l(data,pos+4),size=u(data,pos+2)
     total+=size
     check(data[pos+1]===15&&start+size<=data.length&&total<=4000000)
     chunks.push(data.subarray(start,start+size))
    }
    if(data[at+1]===1){
     const n=u(data,at+2),start=l(data,at+4)
     check(n<=1024&&start+10*n<=data.length)
     for(let i=0;i<n;i++)chunk(start+10*i)
    }else chunk(at)
    const bytes=join(chunks)
    check(bytes.length>=88&&l(bytes,0)===1&&l(bytes,40)===0x464d4520&&l(bytes,48)<=bytes.length)
    const src=emfPreview(bytes.subarray(0,l(bytes,48)),null)
    check(src)
    const f=imageBounds(sh,p)
    pictures.set(id,{id,slot,src,emf:sh.slice()})
    return {...f,src,pictureId:id,metafile:true,...(wrap?{wrap}:{})}
   }
   if(sh[0]===6){
    const slot=u(sh,48),id=l(sh,254)
    check(!u(sh,2)||u(sh,2)===1024&&l(sh,220)===free)
    const bytes=pictureBytes(data,table,slot),bitmap=await tiffPixels(bytes)
    const f=imageBounds(sh,p)
    if(wrap)f.wrap=wrap
    f.src=pngPreview(bitmap);f.pictureId=id
    if(u(sh,50)===6){
     check(!u(sh,40)&&!u(sh,42))
     const link=links.get(l(sh,52))
     if(link&&u(sh,68)===1){
      f.linkName=link.name;f.linkSize=link.size
      f.linkWidth=u(sh,44);f.linkHeight=u(sh,46)
     }else check(u(sh,44)===bitmap.width&&u(sh,46)===bitmap.height)
     pictures.set(id,{id,slot,src:f.src,linked:!!f.linkName,fields:sh.slice(32,190)})
    }
    return f
   }
   const kind=Object.keys(shapeCodes).find(k=>shapeCodes[k]===sh[0])
   const strokeType=Object.keys(pens).find(k=>pens[k]===sh[32])
   if(!kind||!strokeType)return
   const line=kind==='line',stroke=paint(sh[line?4:40])
   const fill=line||sh[38]===0?'transparent':paint(sh[4])
   const f={...outlineShape(kind,0,0,1,1),fill,stroke,strokeType,strokeWidth:u(sh,35)/5,color:fill==='transparent'?stroke:fill}
   if(kind==='box'&&sh[38]===7)f.diagonalHatch=true
   const key=l(sh,28),tr=transforms.get(key)
   if(wrap)f.wrap=wrap
   if(line){
    const point=k=>({x:number(sh,k)+p.w/2,y:number(sh,k+2)+p.h/2})
    Object.assign(f,segment(point(40),point(44)))
   }else{
    const x=number(sh,6)+p.w/2,y=number(sh,8)+p.h/2
    const w=number(sh,10)-number(sh,6),h=number(sh,12)-number(sh,8)
    Object.assign(f,{x,y,w,h})
    if(key!==free){
     check(tr&&l(tr,4)===0)
     f.angle=-view(tr).getInt32(0,true)/1000
     f.w=number(tr,14)-number(tr,10);f.h=number(tr,16)-number(tr,12)
     f.x+=(w-f.w)/2;f.y+=(h-f.h)/2
    }
    if(kind==='polygon'){
     const points=read(table[u(sh,46)],17,4)
     const implicit=sh[218]===9&&points.length===u(sh,64)
     check(points.length>=(implicit?3:4)&&points.length<=201)
     if(implicit)points.push(points[0])
     const ox=f.angle?-f.w/2:f.x-p.w/2,oy=f.angle?-f.h/2:f.y-p.h/2
     f.vertices=points.slice(0,-1).map(pt=>[(number(pt,0)-ox)*100/f.w,(number(pt,2)-oy)*100/f.h])
     if(sh[56]===1&&!implicit){
      check(points.length===u(sh,64)+1&&points.at(-2).every((v,i)=>points.at(-1)[i]===v))
      f.openPath=true
     }else check(points[0].every((v,i)=>points.at(-1)[i]===v))
    }
   }
   check(f.w>0&&f.h>0)
   if(!line&&sh[218]===9)f.emptyFrame=true
   if(kind==='polygon'&&(f.emptyFrame||f.openPath))f.polygonDescriptor=Array.from(sh.subarray(48,64))
   const copy=template.slice()
   const mapColor=s=>s===stroke?sh[line?4:40]:sh[4]
   writeDrawing(f,p,copy,mapColor,()=>{},u(sh,46),[],()=>key)
   if(wrap?.points)w(copy,26,u(sh,26))
   // Adobe also writes ungrouped vectors with a null parent of -1,
   // and zero padding for unused line fields. Normalize only these cases.
   if(u(sh,2)===1024&&l(sh,220)===free){
    w(copy,2,1024);d(copy,220,free)
   }
   if(line){
    // Axis-aligned Adobe rules can carry either drag direction and
    // the pen can sit on either side of the endpoint coordinate.
    const vertical=u(sh,40)===u(sh,44),horizontal=u(sh,42)===u(sh,46)
    if((vertical||horizontal)&&sh[38]<=1&&sh[39]<=1){
     const x=number(sh,40),y=number(sh,42),x2=number(sh,44),y2=number(sh,46)
     const axis=(k,a,b)=>Math.abs(number(sh,k)-Math.min(a,b))<.11&&Math.abs(number(sh,k+4)-Math.max(a,b))<.11
     const pen=(k,a)=>Math.abs(number(sh,k+4)-number(sh,k)-f.strokeWidth)<.11&&
      [k,k+4].some(j=>Math.abs(number(sh,j)-a)<.11)
     // Older vertical rules can store zero width and include the nib
     // in the lower bound. The two endpoint records are authoritative.
     const extended=vertical&&axis(6,x,x2)&&axis(8,Math.min(y,y2),Math.max(y,y2)+f.strokeWidth)
     if(extended||vertical&&axis(8,y,y2)&&pen(6,x)||horizontal&&axis(6,x,x2)&&pen(8,y))copy.set(sh.slice(6,14),6)
     copy.set(sh.slice(38,40),38)
    }
    for(let i=162;i<190;i++)if(sh[i]===0&&copy[i]===255)copy[i]=0
   }
   // Bounds can differ by a twip after reversing a rotation.
   if(!copy.subarray(0,254).every((v,i)=>v===sh[i]||(i>=6&&i<14)))return
   for(let j=6;j<14;j+=2)check(Math.abs(number(sh,j)-number(copy,j))<.11)
   if(f.emptyFrame&&!requested){
    f.kind='image';f.shape=kind;delete f.emptyFrame
   }
   return f
  }
  const drawings=[]
  for(const [sheet,pg] of sheets.entries()){
   const at=table[u(pg,2)]
   const left=facing==='paired'&&sheet?2*sheet-1:sheet,right=facing==='paired'?2*sheet:sheet
   // Keep the native rules and outer border that recoverTable uses.
   // Independent artwork inside the grid can still be separated.
   const tablePage=!requested&&[pages[left],pages[right]].some(p=>p?.frames.some(f=>f.cell))
   // Compact the private copy across all leaves of a split shape list.
   const leaves=data[at+1]===1?Array.from({length:u(data,at+2)},(_,j)=>l(data,at+4)+10*j):[at]
   if(!leaves.every(k=>data[k+1]===25))continue
   const list=read(at,25,258)
   // Adobe can append a story after a drawing. Compact only the private
   // working stream, retaining every unrecognized record in its original order.
   const additions=requested?.filter(a=>sheetIndex(a.i,facing)===sheet)
   const first=additions?list.length-additions.length:0
   let n=0,behind=list.some(r=>r[0]===1)
   const firstDrawing=drawings.length
   const targets=new Set(list.filter(r=>r[0]===6&&l(r,226)).map(r=>l(r,226)))
   const paired=new Set()
   for(const [j,row] of list.entries()){
    if(paired.has(row))continue
    if(row[0]===1)behind=false
    // A graphic crossing the spine is painted on both pages by the
    // collector. Preserve one native record rather than duplicating it.
    const i=additions?.[j-first]?.i??(number(row,10)<=0||!pages[right]?left:right)
    const p=sheetSpace(pages[i],i,facing)
    let frame
    // The SVG backend emits simple PMD rectangles as four-point polygons.
    // A table must not freeze unrelated map lines elsewhere on the sheet.
    const bounds=pages[i].tableBounds
    const rule=row[0]===3&&(!bounds||(
     (Math.abs(number(row,40)-number(row,44))<.15||Math.abs(number(row,42)-number(row,46))<.15)&&
     [40,44].every(k=>{
      const x=number(row,k)+p.w/2,y=number(row,k+2)+p.h/2
      return x>=bounds[0]-3&&x<=bounds[2]+3&&y>=bounds[1]-3&&y<=bounds[3]+3
     })))
    const grid=tablePage&&(rule||(row[0]===4||row[0]===12&&pages[i].tablePolygon)&&(!pages[i].tableBounds||
     pages[i].tableBounds.every((v,k)=>Math.abs(number(row,6+k*2)+(k%2?p.h:p.w)/2-v)<.11)))
    if(!grid&&j>=first)try{frame=await decode(row,p)}catch{ /* Keep foreign records intact. */ }
    if(!requested&&targets.has(l(row,254)))frame=null
    if(frame?.src&&l(row,226)){
     const clip=list[j+1]
     try{
      check(clip&&[4,5,12].includes(clip[0])&&l(clip,254)===l(row,226))
      const outline=await decode(clip,p)
      check(outline&&!outline.shape)
      if(!requested){
       frame.mask=relativeMask(frame,outline)
       paired.add(clip)
      }
     }catch{frame=null}
    }
    if(frame){
     if(!requested&&behind)frame.behindText=true
     if(!requested)frame.nativeDepth=n
     drawings.push({i,frame})
    }
    else list[n++].set(row)
   }
   // Keep interleaved map labels and artwork in their native stacking order.
   // Trailing drawings already append naturally, including in new documents.
   for(let k=firstDrawing;k<drawings.length;k++)
    if(drawings[k].frame.nativeDepth===n)delete drawings[k].frame.nativeDepth
   if(n!==list.length)for(const leaf of leaves){
    const keep=Math.min(n,u(data,leaf+2))
    w(data,leaf+2,keep);n-=keep
   }
  }
  if(requested){
   check(drawings.length===requested.length,'Missing drawing after PMD save')
   for(const [j,{i,frame:f}] of drawings.entries()){
    const expected=requested[j].frame
    if(expected.wrap){
     const test=new Uint8Array(258)
     let points
     writeWrap(test,expected,0,(_,type,n,b)=>{points=Array.from({length:n},(_,i)=>b.subarray(i*4,i*4+4))})
     check(JSON.stringify(f.wrap)===JSON.stringify(readWrap(test,points)),'Graphic wrap changed')
    }
    if(expected.src){
     check(i===requested[j].i&&f.src&&['x','y','w','h','angle'].every(k=>Math.abs((f[k]||0)-(expected[k]||0))<.16),'Picture geometry changed')
     if(expected.metafile){
      check(f.metafile&&f.pictureId===expected.pictureId&&f.src===expected.src,'Changed native metafile')
      continue
     }
     check(f.src===pngPreview({width:l(expected.bitmap.header,18),height:l(expected.bitmap.header,30),pixels:expected.bitmap.pixels}),'Picture pixels changed')
     continue
    }
    check(i===requested[j].i&&f.kind===expected.kind&&!!f.openPath===!!expected.openPath&&!!f.emptyFrame===!!expected.emptyFrame&&f.strokeType===(expected.strokeType||'solid')&&
     f.stroke===ink(expected.stroke||(f.kind==='line'?expected.color:'#000000'))&&
     Math.abs(f.strokeWidth-(expected.strokeWidth??(f.kind==='line'?expected.h:0)))<=.101,'Changed drawing stroke or type')
    if(f.kind==='line'){
     const ends=lineEnds(expected)
     check(lineEnds(f).every((pt,k)=>Math.hypot(pt.x-ends[k].x,pt.y-ends[k].y)<.16),'Line endpoints changed')
    }else{
     check(!!f.diagonalHatch===!!expected.diagonalHatch&&f.fill===(expected.fill??expected.color).toLowerCase()&&['x','y','w','h','angle'].every(k=>Math.abs((f[k]||0)-(expected[k]||0))<.16),'Drawing geometry or fill changed')
    }
   }
  }
  return drawings.length?{bytes:compound(data),drawings,pictures}:null
 }
 // Appended vectors are checked at the end of each contiguous directory.
 // Restore the underlay before wrapping the native group markers.
 function restoreUnderlays(bytes,drawings){
  const positioned=a=>a.frame.behindText||a.frame.nativeDepth!=null
  if(!drawings.some(positioned))return bytes
  const data=stream(bytes),table=records(data),sheet=table[1]
  const slots=[]
  function collect(at){
   const off=l(data,at+4),n=u(data,at+2)
   if(data[at+1]===1){
    for(let i=0;i<n;i++)slots.push(...sheetSlots(off+i*10))
   }else slots.push(...sheetSlots(at))
  }
  function sheetSlots(at){
   check(data[at+1]===5)
   return Array.from({length:u(data,at+2)},(_,j)=>u(data,l(data,at+4)+472*j+2))
  }
  collect(sheet)
  const global=l(data,table[0]+4)
  const mode=sheetMode(slots.length,u(data,global+48),!!(data[global]&2))
  const sheetOf=a=>sheetIndex(a.i,mode)
  for(const i of new Set(drawings.filter(positioned).map(sheetOf))){
   const at=table[slots[i]],n=u(data,at+2),off=l(data,at+4)
   const added=drawings.filter(a=>sheetOf(a)===i)
   check(data[at+1]===25&&added.length<=n,'Missing underlay records')
   const kept=n-added.length,buckets=Array.from({length:kept+1},()=>[])
   const row=j=>data.slice(off+258*j,off+258*(j+1))
   for(const [j,{frame}] of added.entries()){
    const depth=frame.nativeDepth??(frame.behindText?0:kept)
    check(Number.isInteger(depth)&&depth>=0,'Invalid drawing depth')
    buckets[Math.min(depth,kept)].push(row(kept+j))
   }
   data.set(join(buckets.flatMap((items,j)=>j===kept?items:[...items,row(j)])),off)
  }
  return compound(data)
 }
 function create(doc,seed){
  check(doc.pages.length&&!doc.masters?.length,'Detach master pages first')
  const {w:width,h:height}=doc.pages[0]
  const base=seed?stream(seed):record('header')
  const table=seed?records(base).slice(0,20).map(i=>base.slice(i,i+16)):Array.from({length:20},()=>new Uint8Array(16))
  const {put,finish,offCandidate}=builder(base,table)
  const part=(id,len)=>base.slice(l(table[id],4),l(table[id],4)+len)
  if(seed)check(table.length===20&&table[0][1]===24&&u(table[1],2)===1&&u(table[2],2)===0&&u(table[8],2)===10,'Unexpected blank publication')
  const global=seed?part(0,2496):record('global'),colors=[],fonts=[],pages=[],blocks=[]
  if(seed){
   colors.push('None','Registration','#ffffff','#000000','#ff0000','#00ff00','#0000ff','Cyan','Magenta','Yellow')
   fonts.push('Times New Roman')
  }
  function color(s){
   s=ink(s)
   if(!colors.includes(s))colors.push(s)
   check(colors.length<=255,'Too many colors')
   return colors.indexOf(s)
  }
  function font(name){
   check(name&&raw(name).length<64,'Unsupported font name')
   if(!fonts.includes(name))fonts.push(name)
   return fonts.indexOf(name)
  }
  global[0]&=~3
  w(global,46,1) // Open new publications at the first page. Total pages are stored at 48.
  for(const [i,n] of [-width/2,-height/2,width/2,height/2].entries())coord(global,54+2*i,n)
  function guides(bytes,offset,page,master=false){
   const m=page.margins||{left:Math.min(45,width/6),right:Math.min(45,width/6),top:Math.min(54,height/6),bottom:Math.min(54,height/6)}
   const bounds=[m.left-width/2,m.top-height/2,width/2-m.right,height/2-m.bottom]
   for(const [i,v] of [...bounds,...bounds].entries())coord(bytes,offset+i*2,v)
   if(!master)return
   for(const pos of [offset-416,offset-332]){
    coord(bytes,pos,bounds[0]);coord(bytes,pos+2,bounds[2])
   }
  }
  if(seed){
   coord(global,2322,-width/2);coord(global,2324,-height/2)
   guides(global,2234,doc.pages[0])
   const master=l(table[17],4)
   for(const i of [484,992])guides(base,master+i,doc.pages[0],true)
   w(global,48,doc.pages.length)
   global.set(global.slice(54,62),62)
  }
  put(0,24,1,global)
  if(!seed)for(const [i,type] of [0,0,0,0,16,37,25,20,21,48,25,42,40,7,46,49,6,47,25,25].entries())if(type)put(i,type,0,new Uint8Array())
  color('#ffffff');color('#000000');font('Arial')
  const boardShapes=[],transforms=[]
  const serial={}
  const allocate=seed?recordIds(base,table):type=>serial[type]=(serial[type]||0)+1
  for(const p of doc.pages){
   check(!p.art&&p.w===width&&p.h===height,'Imported artwork or mixed page sizes cannot be represented in this PMD')
   const pg=seed?part(1,472):record('page'),sid=table.length,shapes=[]
   table.push(new Uint8Array(16))
   if(seed){
    d(pg,468,allocate(5))
    pg.fill(0,8,16)
    guides(pg,448,p,true)
   }
   w(pg,2,sid);pages.push(pg)
   for(const f of p.frames){
    check(!f.mask&&!f.radius&&!f.href&&!f.nonprinting&&!f.layer&&(!f.tabStop||f.tabStop===36)&&!f.forceJustify&&!f.hyphenate&&(!f.horizontalScale||f.horizontalScale===100)&&!f.gray&&(f.brightness??100)===100&&(f.contrast??100)===100,'This frame uses features the PMD writer cannot preserve')
    check(['text','image'].includes(f.kind)||Object.hasOwn(shapeCodes,f.kind),'Unsupported shape')
    const text=f.kind==='text',line=f.kind==='line'
    const sh=record(text?'shape':'rect')
    sh[0]=text?1:line?3:f.kind==='circle'?5:4
    for(const [i,v] of [f.x-width/2,f.y-height/2,f.x+f.w-width/2,f.y+(line?0:f.h)-height/2].entries())coord(sh,6+i*2,v)
    d(sh,28,free);d(sh,254,allocate(25))
    if(f.angle&&(text||f.kind==='image'))writeBounds(sh,f,p,transforms,allocate)
    if(text){
     writeStory(f,sh,allocate(26),table.length,put,font,color,seed,blocks,l(pg,468),allocate(27))
    }else if(f.kind==='image'){
     writePicture(sh,f,table,put,offCandidate)
     writeWrap(sh,f,table.length,put)
    }else writeDrawing(f,p,sh,color,put,table.length,transforms,allocate)
    connectMask(f.pasteboard?boardShapes:shapes,f,sh)
    if(f.pasteboard)boardShapes.push(sh);else shapes.push(sh)
   }
   put(sid,25,shapes.length,join(shapes))
  }
  if(transforms.length)put(12,40,transforms.length,join(transforms))
  if(boardShapes.length)put(6,25,boardShapes.length,join(boardShapes))
  put(1,5,pages.length,join(pages));put(2,26,blocks.length,join(blocks))
  put(3,19,fonts.length,join(fonts.map((name,i)=>{const b=seed?part(3,94):new Uint8Array(94);b.fill(0,0,64);b.set(raw(name));return b})))
  put(8,21,colors.length,join(colors.map((s,i)=>{
   if(seed&&i<10)return part(8,2100).slice(i*210,i*210+210)
   const b=new Uint8Array(210);b.set(raw(s));b[34]=24;b[36]=2;b.set(s.slice(1).match(/../g).map(v=>parseInt(v,16)),38);return b
  })))
  if(seed){
   while(table.length%32)table.push(new Uint8Array(16))
   base.fill(0,54,74)
  }
  return finish()
 }

 // Keep native record numbers stable. PageMaker uses a directory of
 // 256-entry leaves for large publications. Each added story needs six slots.
 function resourcesForStories(fonts,colors){
  const name=a=>new TextDecoder('windows-1252').decode(a.subarray(0,64)).split('\0')[0]
  const fontCount=fonts.length,colorCount=colors.length
  function font(s){
   const found=fonts.findIndex(a=>name(a)===s)
   if(found>=0)return found
   check(s&&s.length<64&&!s.includes('\0')&&fonts.length&&fonts.length<65535,'Unsupported added font')
   const a=fonts[0].slice();a.fill(0,0,64);a.set(raw(s));return fonts.push(a)-1
  }
  function color(s){
   s=ink(s)
   const found=colors.findIndex(a=>name(a)===s||s==='#000000'&&name(a)==='Black'||s==='#ffffff'&&name(a)==='Paper')
   if(found>=0)return found
   check(colors.length<255,'Too many colors')
   const a=new Uint8Array(210);a.set(raw(s));a[34]=24;a[36]=2
   a.set(s.slice(1).match(/../g).map(v=>parseInt(v,16)),38)
   return colors.push(a)-1
  }
  function commit(put){
   if(fontCount!==fonts.length)put(3,19,fonts.length,join(fonts))
   if(colorCount!==colors.length)put(8,21,colors.length,join(colors))
  }
  return {font,color,commit}
 }
 function resizePages(bytes,original,layout){
  return appendFrames(bytes,original,[],({pages,put,table,allocate,base,rows,blocks})=>{
   const global=table[0],at=l(global,4)
   check(global[1]===24&&u(global,2)===1&&at+2496<=base.length&&
    u(base,at+48)===pages.length&&layout.length&&layout.length<=9999,'Unsupported native page directory')
   check(!(base[at]&2),'Changing the number or order of facing pages needs a new spread layout')
   const kept=new Set(),slots=new Set(pages.map(pg=>u(pg,2)))
   check(slots.size===pages.length,'Shared page artwork')
   let cursor=0
   const expanded=layout.map(p=>{
    if(p.nativePage!=null){
     cursor=p.nativePage
     check(Number.isInteger(cursor)&&cursor>=0&&cursor<pages.length&&!kept.has(cursor),'Duplicate or invalid original page')
     kept.add(cursor)
     return pages[cursor++]
    }
    const model=original.pages[Math.max(0,cursor-1)]
    check(p.w===model.w&&p.h===model.h&&!p.art&&!p.boardArt&&!p.master,'Only blank pages of the publication size can be inserted')
    // Preserve the adjoining master, column and margin settings. Never
    // share its shape list or its unique page ID with the inserted page.
    const pg=pages[Math.max(0,cursor-1)].slice(),sid=table.length
    pg.fill(0,8,16)
    w(pg,2,sid);d(pg,468,allocate(5))
    put(sid,25,0,new Uint8Array())
    return pg
   })
   // Detach each removed list and retire only stories owned solely by it.
   // Check all remaining lists, including pasteboard and master objects.
   const retired=new Set(),removed=new Set()
   pages.forEach((pg,i)=>{
    if(kept.has(i))return
    const sid=u(pg,2)
    check(sid>=20,'Reserved page shape list')
    for(const sh of rows(sid,25,258))if(sh[0]===1)removed.add(l(sh,32))
    retired.add(sid)
   })
   if(removed.size){
    table.forEach((r,id)=>{
     if(retired.has(id)||!(r[1]===25||r[1]===1&&r[11]===25))return
     for(const sh of rows(id,25,258))
      check(sh[0]!==1||!removed.has(l(sh,32)),'A linked story still occupies a retained page')
    })
    const discard=blocks.filter(b=>removed.has(l(b,32)))
    check(discard.length===removed.size,'Ambiguous deleted story')
    const used=new Set()
    for(const b of blocks)if(!removed.has(l(b,32)))for(let i=0;i<6;i++)used.add(u(b,i*2))
    for(const b of discard){
     for(const [j,type] of [27,9,13,28,11,12].entries()){
      const id=u(b,j*2),rec=table[id]
      check(id>=20&&rec&&(rec[1]===type||rec[1]===1&&rec[11]===type),'Unexpected deleted story stream')
      if(!used.has(id))table[id]=new Uint8Array(16)
     }
    }
    for(let j=blocks.length-1;j>=0;j--)if(removed.has(l(blocks[j],32)))blocks.splice(j,1)
   }
   for(const id of retired)table[id]=new Uint8Array(16)
   const active=pages[u(base,at+46)-1]
   w(base,at+46,Math.max(1,expanded.indexOf(active)+1))
   w(base,at+48,expanded.length)
   put(1,5,expanded.length,join(expanded))
  })
 }
 // Table recognition needs the native dividers in place. Bind the visible
 // objects to their existing record IDs after recovery, without detaching
 // group members or turning a shared pasteboard into printable page art.
 // PageMaker's RGB swatches can have arbitrary user names. Retain their
 // original indexes on geometric edits, including duplicate RGB values.
 function nativePaint(c){
  if(c&&u(c,34)===24&&u(c,36)===2)
   return '#'+Array.from(c.slice(38,41),v=>v.toString(16).padStart(2,'0')).join('')
  const name=new TextDecoder().decode(c.subarray(0,c.indexOf(0)))
  return ink(({Black:'#000000',Paper:'#ffffff',Red:'#ff0000',Green:'#00ff00',Blue:'#0000ff'})[name]||name)
 }
 function backgroundFrames(bytes,publication){
  const found=[]
  appendFrames(bytes,publication,[],({pages,rows,colors,transforms,facing})=>{
   const point=(s,k)=>view(s).getInt16(k,true)/20
   function paint(id){
    return nativePaint(colors[id])
   }
   for(const [i,p] of publication.pages.entries()){
    // Independent left/right directories use the spine as their x origin.
    // A paired directory needs a separate partition of its shared objects.
    if(facing==='paired')continue
    const space=sheetSpace(p,i,facing)
    for(const board of [false,true]){
     if(board?(!p.boardArt||publication.pages.length!==1):(!p.art||p.tablePolygon))continue
     try{
      const xml=new DOMParser().parseFromString(board?p.boardArt:p.art,'image/svg+xml')
      const records=rows(board?6:u(pages[i],2),25,258)
      const shapes=records.filter(s=>![1,14].includes(s[0]))
      const nodes=xml.querySelectorAll('rect,line,polygon,ellipse,path,image,polyline')
      const loose=board||!p.tableBounds
      // Recover only a unique one-to-one match. Keep the remaining preview
      // intact when a sibling has an unknown fill, stroke or object type.
      const recoverShapes=()=>{
       if(!loose||board||facing||records.some(s=>s[0]===14)||xml.querySelector('use,style,parsererror'))return
       // Exclude only the affected subtree. A sibling clip definition
       // must not disable editing independent native paths.
       const pairs=[],candidates=Array.from(nodes).filter(n=>{
        if(n.closest('defs,clipPath,mask,pattern,symbol,marker,[transform],[clip-path],[mask],[filter]'))return false
        for(let a=n;a;a=a.parentElement)if(/(?:clip-path|mask|filter|transform)\s*:/i.test(a.getAttribute('style')))return false
        return true
       })
       const same=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<.03)
       const numbers=str=>(str?.match(/-?(?:\d+\.)?\d+(?:e[+-]?\d+)?/gi)||[]).map(Number)
       function matches(n,f){
        const {x,y,w,h}=f
        if(Math.abs(parseFloat(n.style.strokeWidth)-f.strokeWidth)>.01)return false
        if(f.kind==='line'){
         if(n.localName!=='line')return false
         const pts=['x1','y1','x2','y2'].map(k=>parseFloat(n.getAttribute(k)))
         const [a,b]=lineEnds(f)
         return same(pts,[a.x,a.y,b.x,b.y])||same(pts,[b.x,b.y,a.x,a.y])
        }
        // The SVG renderer bakes native rotations into page coordinates.
        const angle=f.angle||0,r=angle*Math.PI/180,c=Math.cos(r),d=Math.sin(r)
        const rotate=(a,b)=>[x+w/2+a*c-b*d,y+h/2+a*d+b*c]
        if(f.kind==='circle'){
         if(n.localName==='ellipse')return !angle&&same(['cx','cy','rx','ry'].map(k=>parseFloat(n.getAttribute(k))),[x+w/2,y+h/2,w/2,h/2])
         const path=n.getAttribute('d')
         return n.localName==='path'&&path?.replace(/[^a-z]/gi,'')==='MAAZ'&&
          same(numbers(path),[...rotate(-w/2,0),w/2,h/2,angle,0,0,...rotate(w/2,0),w/2,h/2,angle,1,0,...rotate(-w/2,0)])
        }
        if(n.localName!==(f.openPath?'polyline':'polygon'))return false
        const pts=f.kind==='box'?[[0,0],[100,0],[100,100],[0,100]]:f.vertices
        return same(numbers(n.getAttribute('points')),pts.flatMap(([a,b])=>rotate((a/100-.5)*w,(b/100-.5)*h)))
       }
       for(const s of shapes){
        if(![3,4,5,12].includes(s[0])||l(s,226)||![0,1].includes(s[14])||
           s[218]===9||![0,5,7].includes(s[32]))continue
        let f
        try{f=decodeShape(s)}catch{continue}
        const hit=candidates.filter(n=>matches(n,f))
        if(hit.length===1)pairs.push([hit[0],f])
       }
       if(!pairs.length||new Set(pairs.map(([n])=>n)).size!==pairs.length||
          new Set(pairs.map(([,f])=>f.backgroundId)).size!==pairs.length)return
       for(const [n] of pairs)n.remove()
       p.remainingArt=new XMLSerializer().serializeToString(xml)
       found.push({p,frames:pairs.map(([,f])=>f)})
      }
      if(loose){
       // Foreign padding may prevent a byte-identical reconstruction.
       // Keep the native records, including their opaque fields, in place.
       const double=shapes.filter(s=>s[0]===4&&[1,2,3].includes(s[32])).length
       if(!shapes.length||records.some(s=>s[0]===14)||shapes.length+double!==nodes.length||
          xml.querySelector('image,clipPath,mask')||
          xml.querySelectorAll('path,ellipse').length!==shapes.filter(s=>s[0]===5).length||
          shapes.some(s=>![3,4,5,12].includes(s[0])||l(s,226)||
           ![0,1].includes(s[14])||s[0]!==4&&[1,2,3].includes(s[32]))){recoverShapes();continue}
       if(shapes.filter(s=>s[0]===3).length!==xml.querySelectorAll('line').length)continue
      }else{
       if(!shapes.length||shapes[0][0]!==4||![1,2,3].includes(shapes[0][32])||
          shapes.slice(1).some(s=>s[0]!==3)||nodes.length!==shapes.length+1||
          xml.querySelectorAll('line').length!==shapes.length-1||
          !p.tableBounds.every((v,k)=>Math.abs(point(shapes[0],6+2*k)+(k%2?p.h:p.w)/2-v)<.11))continue
      }
      function decodeShape(s){
       const line=s[0]===3,id=l(s,254),key=l(s,28)
       const x=point(s,6)+space.w/2,y=point(s,8)+p.h/2
       const w=point(s,10)-point(s,6),h=point(s,12)-point(s,8)
       const f=outlineShape(line?'line':s[0]===5?'circle':s[0]===12?'polygon':'box',x,y,w,h)
       if(board)f.pasteboard=true
       f.backgroundId=id;f.behindText=true
       f.stroke=paint(s[line?4:40]);f.strokeWidth=u(s,35)/5
       f.strokeType=Object.keys(pens).find(k=>pens[k]===s[32])
       check(f.strokeType&&id!==free)
       if(line){
        check(key===free)
        const end=k=>({x:point(s,k)+space.w/2,y:point(s,k+2)+p.h/2})
        Object.assign(f,segment(end(40),end(44)),{h:1})
       }else{
        check([0,2].includes(s[38])||s[0]===4&&s[38]===7)
        if(s[38]===7)f.diagonalHatch=true
        if(s[38])f.fill=paint(s[4])
        if(key!==free){
         const tr=transforms.find(t=>l(t,22)===key)
         check(loose&&tr&&!l(tr,4))
         f.angle=-view(tr).getInt32(0,true)/1000
         f.w=point(tr,14)-point(tr,10);f.h=point(tr,16)-point(tr,12)
         f.x+=(w-f.w)/2;f.y+=(h-f.h)/2
        }
        if(s[0]===12){
         const pts=rows(u(s,46),17,4),open=s[56]===1&&s[218]!==9
         if(pts.length===u(s,64))pts.push(open?pts.at(-1):pts[0])
         check(f.w>0&&f.h>0&&[1,3].includes(s[56])&&pts.length===u(s,64)+1&&pts.length>=(open?3:4)&&pts.length<=2049)
         check(pts.at(-1).every((v,k)=>v===pts[open?pts.length-2:0][k]))
         const ox=f.angle?-f.w/2:f.x-space.w/2,oy=f.angle?-f.h/2:f.y-p.h/2
         f.vertices=pts.slice(0,-1).map(pt=>[(point(pt,0)-ox)*100/f.w,(point(pt,2)-oy)*100/f.h])
         check(f.vertices.flat().every(v=>v>=-.2&&v<=100.2))
         if(open)f.openPath=true
         f.polygonDescriptor=Array.from(s.slice(48,64))
        }
        if(s[218]===9){f.shape=f.kind;f.kind='image'}
       }
       f.color=f.fill==='transparent'?f.stroke:f.fill
       return f
      }
      let frames
      try{frames=shapes.map(decodeShape)}catch{recoverShapes();continue}
      if(new Set(frames.map(f=>f.backgroundId)).size===frames.length)found.push({p,frames})
     }catch{ /* Leave unrecognized artwork in its original SVG. */ }
    }
   }
   return false
  })
  for(const {p,frames} of found)p.frames.push(...frames)
 }
 // Replace only whole stories whose non-spacing bytes are accounted for.
 // The output is an independent publication with ordinary PageMaker objects.
 function separateTable(bytes,publication,i){
  const p=publication.pages[i],parts=p.frames.filter(f=>f.tableSource)
  const grid=p.frames.filter(f=>f.backgroundId!=null&&!f.pasteboard)
  check(p.tableBounds&&parts.some(f=>f.cell)&&grid.length,'Select a recovered ruled table page')
  const sources=new Map()
  for(const f of parts){
   const t=f.tableSource,key=JSON.stringify([t.x,t.y,t.w,t.h])
   if(!sources.has(key))sources.set(key,{...t,parts:[]})
   const story=sources.get(key)
   check(story.text===t.text&&t.text.slice(t.start,t.start+f.text.length)===f.text,'Inconsistent table story')
   story.parts.push(f)
  }
  const additions=[...grid,...parts].map(frame=>({i,frame:frame.cell&&!frame.text.includes('\n')&&frame.h<frame.size*1.5?
   {...frame,compactCell:true,leading:Math.min(frame.leading,frame.h/frame.size)}:frame}))
  return appendFrames(bytes,publication,additions,({rows,pages,lists,blocks,table,facing})=>{
   check(!facing,'Table spans a facing layout')
   const sid=u(pages[i],2),list=rows(sid,25,258),retire=new Set()
   for(const f of grid){
    const hit=list.filter(s=>s[0]===shapeCodes[f.kind]&&l(s,254)===f.backgroundId)
    check(hit.length===1,'Missing table rule')
    retire.add(hit[0])
   }
   for(const t of sources.values()){
    let end=0
    for(const f of t.parts.sort((a,b)=>a.tableSource.start-b.tableSource.start)){
     const start=f.tableSource.start
     check(start>=end&&!/\S/.test(t.text.slice(end,start)),'Table has unassigned content')
     end=start+f.text.length
    }
    check(!/\S/.test(t.text.slice(end)),'Table has unassigned footer text')
    const match=list.filter(s=>s[0]===1&&Math.abs(view(s).getInt16(6,true)/20+p.w/2-t.x)<.1&&
     Math.abs(view(s).getInt16(8,true)/20+p.h/2-t.y)<.1)
    check(match.length===1&&!retire.has(match[0]),'Ambiguous table story')
    const sh=match[0],group=blocks.filter(b=>l(b,32)===l(sh,32))
    check(group.length===1&&rows(u(group[0],0),27,24).length===1,'Linked table story')
    const b=group[0],data=rows(u(b,4),13,1),text=raw(t.text)
    check(data.length===text.length&&data.every((c,j)=>c[0]===text[j]),'Table bytes changed')
    retire.add(sh)
    blocks.splice(blocks.indexOf(b),1)
    for(let j=0;j<6;j++){
     const id=u(b,j*2)
     if(id>=20&&!blocks.some(other=>u(other,j*2)===id))table[id]=new Uint8Array(16)
    }
   }
   // A double border and its first rule can be one native group.
   // Remove paired markers only if the entire group belongs to this grid.
   const stack=[]
   for(const sh of list){
    if(sh[0]!==14)continue
    if(sh[40]===2){stack.push(sh);continue}
    const first=stack.pop()
    check(first&&sh[40]===1&&l(first,32)===l(sh,254),'Unpaired table group')
    const members=list.slice(list.indexOf(first)+1,list.indexOf(sh))
    if(!members.some(s=>retire.has(s)))continue
    check(members.every(s=>retire.has(s)),'Table shares a group with other content')
    retire.add(first);retire.add(sh)
   }
   check(!stack.length,'Incomplete group')
   lists.set(sid,list.filter(s=>!retire.has(s)))
  })
 }
 function updateBackgrounds(bytes,publication,changes){
  if(!changes.length)return bytes
  return appendFrames(bytes,publication,[],({rows,pages,lists,color,colors,transforms,allocate,table,put,facing})=>{
   for(const {i,f,remove} of changes){
    const sid=f.pasteboard?6:u(pages[i],2),objects=lists.get(sid)||rows(sid,25,258)
    const kind=f.kind==='image'&&!f.src?f.shape:f.kind
    const matches=objects.filter(s=>l(s,254)===f.backgroundId&&s[0]===shapeCodes[kind])
    check(matches.length===1,'Background object identity changed')
    const s=matches[0],page=publication.pages[i],p={...page,...sheetSpace(page,i,facing)},line=f.kind==='line'
    if(remove){
     check((f.pasteboard||!p.tableBounds)&&!objects.some(r=>r[0]===14||l(r,226)===f.backgroundId),'Shared or structural artwork')
     lists.set(sid,objects.filter(r=>r!==s))
     continue
    }
    check(!f.wrap&&!f.group&&!f.nonprinting&&!f.mask&&(!f.diagonalHatch||kind==='box')&&(!f.angle||line||f.pasteboard||!p.tableBounds),'Unsupported background transformation')
    check(Object.hasOwn(pens,f.strokeType)&&f.strokeWidth>=0&&f.strokeWidth<=100,'Invalid background stroke')
    s[32]=pens[f.strokeType];w(s,35,Math.round(f.strokeWidth*5))
    if(nativePaint(colors[s[line?4:40]])!==f.stroke)s[line?4:40]=color(f.stroke)
    if(line){
     const [a,b]=lineEnds(f),x=a.x-p.w/2,y=a.y-p.h/2,X=b.x-p.w/2,Y=b.y-p.h/2
     for(const [j,v] of [x,y,X,Y].entries())coord(s,40+2*j,v)
     w(s,38,(X<x?256:0)+(Y<y?1:0))
     const vertical=Math.abs(X-x)<.025
     for(const [j,v] of [Math.min(x,X),Math.min(y,Y),Math.max(x,X)+(vertical?f.strokeWidth:0),Math.max(y,Y)+(vertical?0:f.strokeWidth)].entries())coord(s,6+j*2,v)
    }else{
     writeBounds(s,f,p,transforms,allocate)
     if(kind==='polygon'){
      const points=polygonPoints(f)
      const implicit=rows(u(s,46),17,4).length===u(s,64)
      check(points.length>=(f.openPath?2:3)&&points.length<=2048&&!!f.openPath===(s[56]===1&&s[218]!==9),'Unsupported path change')
      const path=implicit?points:[...points,f.openPath?points.at(-1):points[0]],data=new Uint8Array(path.length*4)
      const ox=f.angle?-f.w/2:f.x-p.w/2,oy=f.angle?-f.h/2:f.y-p.h/2
      path.forEach(([x,y],j)=>{
       coord(data,4*j,ox+x*f.w/100)
       coord(data,4*j+2,oy+y*f.h/100)
      })
      // Copy on write. Another native object may share this point list.
      w(s,46,table.length);w(s,64,points.length)
      put(table.length,17,path.length,data)
     }
     if(f.fill!=='transparent'&&(!s[38]||nativePaint(colors[s[4]])!==f.fill))s[4]=color(f.fill)
     s[38]=f.fill==='transparent'?0:f.diagonalHatch?7:2
    }
    lists.set(sid,objects)
   }
  })
 }
 function paintTables(bytes,publication){
  if(!publication.pages.some(p=>p.tablePaint))return bytes
  return appendFrames(bytes,publication,[],({rows,pages,lists,facing,color})=>{
   for(const [i,p] of publication.pages.entries()){
    if(!p.tablePaint)continue
    const space=sheetSpace(p,i,facing),id=u(pages[sheetIndex(i,facing)],2)
    const shapes=lists.get(id)||rows(id,25,258)
    const borders=shapes.filter(sh=>(sh[0]===4||sh[0]===12&&p.tablePolygon)&&l(sh,28)===free&&p.tableBounds?.every((v,k)=>
      Math.abs(view(sh).getInt16(6+2*k,true)/20+(k%2?space.h:space.w)/2-v)<.11))
    check(borders.length===1,'Cannot uniquely identify the native table border')
    const sh=borders[0],clear=p.tablePaint==='none'
    sh[4]=clear?0:color(p.tablePaint)
    sh[38]=clear?0:2;sh[224]=100
    lists.set(id,shapes)
   }
  })
 }
 function appendFrames(bytes,publication, additions,edit){
  const base=stream(bytes),table=records(base).map(at=>base.slice(at,at+16))
  function rows(id,type,size){
   const result=[],r=table[id]
   function read(a){
    const n=u(a,2),start=l(a,4)
    check(a[1]===type&&start+n*size<=base.length&&result.length+n<=65535,'Invalid native frame directory')
    for(let j=0;j<n;j++)result.push(base.slice(start+j*size,start+(j+1)*size))
   }
   if(r[1]===1){
    for(let j=0;j<u(r,2);j++)read(base.subarray(l(r,4)+10*j,l(r,4)+10*j+10))
   }else read(r)
   return result
  }
  const pages=rows(1,5,472),blocks=rows(2,26,36),fonts=rows(3,19,94),colors=rows(8,21,210)
  const facing=sheetMode(pages.length,publication.pages.length,!!(base[l(table[0],4)]&2))
  const parts=[base]
  let pos=base.length
  function store(data){
   const start=pad(pos,64)
   parts.push(new Uint8Array(start-pos),data);pos=start+data.length
   return start
  }
  function put(id,type,count,data){
   check(id<65535&&count<=65535,'Publication directory full')
   const r=new Uint8Array(16)
   r[1]=r[11]=type;r[10]=1;w(r,2,count);w(r,8,65535);d(r,4,store(data));table[id]=r
  }
  const {font,color,commit}=resourcesForStories(fonts,colors)
  const allocate=recordIds(base,table)
  const slot=table.findIndex(r=>r[1]===40||r[1]===1&&r[11]===40)
  const transforms=slot<0?[]:rows(slot,40,26),previous=transforms.length
  const groups=new Map()
  if(edit&&edit({rows,put,table,pages,blocks,allocate,store,base,lists:groups,facing,color,colors,transforms})===false)return bytes
  for(const {i,frame:f,originalPicture} of additions){
   const pg=pages[sheetIndex(i,facing)],page=sheetSpace(publication.pages[i],i,facing),sid=u(pg,2)
   check(!f.chain&&!f.mask&&!f.nonprinting&&!f.layer&&!f.href&&!f.pasteboard&&
    (!f.horizontalScale||f.horizontalScale===100)&&(!f.tabStop||f.tabStop===36),'Unsupported added frame properties')
   if(!groups.has(sid))groups.set(sid,rows(sid,25,258))
   const shape=record(f.kind==='text'?'shape':'rect')
   d(shape,254,allocate(25))
   if(f.kind==='text'){
    writeBounds(shape,f,page,transforms,allocate)
    writeStory(f,shape,allocate(26),table.length,put,font,color,true,blocks,l(pg,468),allocate(27))
   }else if(f.kind==='image'){
    writeBounds(shape,f,page,transforms,allocate)
    if(f.metafile){
     check(originalPicture?.emf&&!f.crop&&!f.shape&&!f.strokeWidth,'Unsupported metafile transformation')
     const saved=originalPicture.emf.slice()
     saved.set(shape.subarray(6,14),6)
     d(saved,28,l(shape,28))
     shape.set(saved)
    }else writePicture(shape,f,table,put,()=>pos,originalPicture)
    if(f.metafile&&[2,8].includes(shape[14])&&!f.wrap){shape[14]=1;shape[15]=8;shape.fill(0,16,24);w(shape,26,65535)}
    writeWrap(shape,f,table.length,put)
   }else writeDrawing(f,page,shape,color,put,table.length,transforms,allocate)
   connectMask(groups.get(sid),f,shape)
   groups.get(sid).push(shape)
  }
  if(transforms.length!==previous){
   check(slot>=0,'Missing transform directory')
   put(slot,40,transforms.length,join(transforms))
  }
  for(const [id,shapes] of groups)put(id,25,shapes.length,join(shapes))
  put(2,26,blocks.length,join(blocks))
  commit(put)
  while(table.length%32)table.push(new Uint8Array(16))
  let root=table
  if(table.length>256){
   root=[]
   for(let j=0;j<table.length;j+=256){
    const leaf=table.slice(j,j+256),r=new Uint8Array(10)
    w(r,2,leaf.length);d(r,4,store(join(leaf)));w(r,8,65535);root.push(r)
   }
  }
  check(root.length<=256,'Publication directory full')
  const at=store(join(root))
  base[45]=Number(root!==table);w(base,46,root.length);d(base,48,at)
  // Synchronize the saved directory pointers with the current one.
  base.copyWithin(54,44,54);base.copyWithin(64,44,52);base[64]=1
  base[8]|=1;base[16]=4;d(base,30,0)
  d(base,22,pos);d(base,26,pos)
  return compound(join(parts))
 }
 // Use a private expanded copy for the editor. Adobe keeps a single set of
 // text/style streams per story and a pair of type-14 sentinels per group.
 // Adobe Group flattens the selection. Store just the inner memberships
 // outside the active directory, alongside the previous incremental records.
 // Prefer exact IDs. If Adobe renumbers members, require the same parent,
 // unique member geometry and an unchanged relative arrangement.
 const nestingTag=new TextEncoder().encode('AksharaGroups1:')
 function readNesting(base){
  for(let at=Math.floor((base.length-20)/64)*64;at>=0;at-=64){
   if(base[at]!==65||!nestingTag.every((v,j)=>v===base[at+j]))continue
   const start=at+nestingTag.length,n=l(base,start)
   if(n>1048576||start+4+n>base.length)continue
   try{
    const rows=JSON.parse(new TextDecoder().decode(base.subarray(start+4,start+4+n)))
    return new Map(rows)
   }catch{return new Map()}
  }
  return new Map()
 }
 const sideKey=(f,points)=>'side:'+JSON.stringify([f.wrap.gaps||f.wrap.gap,points])
 function restoreSides(bytes,pages){
  if(!pages.some(p=>p.frames.some(f=>f.wrap?.points)))return
  const saved=readNesting(stream(bytes))
  for(const p of pages)for(const f of p.frames){
   if(!f.wrap?.points)continue
   const v=saved.get(sideKey(f,f.wrap.points))
   if(!v||!['left','right'].includes(v.side)||!['box','contour'].includes(v.mode))continue
   const pts=v.points
   if(pts&&(!Array.isArray(pts)||pts.length<3||pts.length>512||!pts.every(pt=>
    Array.isArray(pt)&&pt.length===2&&pt.every(n=>Number.isFinite(n)&&Math.abs(n)<=1638.35))))continue
   const wrap={...f.wrap,side:v.side,mode:v.mode}
   if(pts)wrap.points=pts
   else delete wrap.points
   f.wrap=wrap
  }
 }
 function relationships(bytes,publication,unpack=false,hidden=[],sided=new Map(),flow=new Map()){
  const links=new Map(),groups=new Map(),bindings=[]
  const add=(map,id,item)=>{if(!map.has(id))map.set(id,[]);map.get(id).push(item)}
  if(!unpack&&!sided.size&&!flow.size&&!publication.pages.some(p=>p.frames.some(f=>f.group||f.chain||f.wrap?.points)))return bytes
  const result=appendFrames(bytes,publication,[],({rows,put,table,pages,blocks,allocate,store,base,lists,facing})=>{
   // A directory belongs to a sheet. Match in native spine coordinates,
   // retaining the original frame references for group and story bindings.
   function sheet(pub,i){
    if(!facing)return pub.pages[i]
    const indices=i&&facing==='paired'?[2*i-1,2*i]:[i]
    const frames=[],spaces=new Map()
    for(const j of indices){
     const page=pub.pages[j]
     if(!page)continue
     const space=sheetSpace(page,j,true)
     for(const f of page.frames){
      if(f.pasteboard)continue
      spaces.set(f,space);frames.push(f)
     }
    }
    return {frames,spaces}
   }
   const directory=pages.map((pg,i)=>({i,id:u(pg,2),list:rows(u(pg,2),25,258)}))
   check(new Set(directory.map(dir=>dir.id)).size===directory.length,'Shared spread directory')
   const changed=new Set(),nesting=unpack?readNesting(base):new Map(sided)
   const signature=(id,rows)=>id+'|'+rows.map(sh=>sh[0]+'.'+l(sh,254)).join(',')
   function relativeGroup(id,rows){
    const x=Math.min(...rows.map(sh=>view(sh).getInt16(6,true)))
    const y=Math.min(...rows.map(sh=>view(sh).getInt16(8,true)))
    const entries=rows.map(sh=>({sh,key:[sh[0],...[6,8,10,12].map((at,j)=>
     view(sh).getInt16(at,true)-(j%2?y:x))].join('.')})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
    if(entries.some((e,i)=>i&&entries[i-1].key===e.key))return
    return {key:'layout:'+id+'|'+entries.map(e=>e.key).join(','),rows:entries.map(e=>e.sh)}
   }
   // Adobe can reorder a group's records. Keep the membership keyed by
   // native IDs, and still accept the ordered signatures from older saves.
   const ordered=rows=>rows.slice().sort((a,b)=>l(a,254)-l(b,254))
   const types=[27,9,13,28,11,12],sizes=[24,16,1,30,80,4]
   const composed=new Map()
   function streams(block){
    return types.map((t,j)=>{
     const id=u(block,j*2)
     check(!blocks.some(b=>b!==block&&u(b,j*2)===id),'Shared story stream')
     if(j<2&&composed.has(block))return j?composed.get(block).lines:composed.get(block).props
     return rows(id,t,sizes[j])
    })
   }
   function write(block,data){
    data.forEach((items,j)=>put(u(block,2*j),types[j],items.length,join(items)))
   }
   function locate(sh,spread){
    const kind=sh[0]
    const found=spread.frames.filter(f=>{
     const p=spread.spaces?.get(f)||spread
     if(f.pasteboard||f.cell||(f.kind==='text'?1:f.metafile?15:f.src?6:shapeCodes[f.shape||f.kind])!==kind)return false
     const tmp=new Uint8Array(258)
     if(kind===3){
      writeDrawing(f,p,tmp,()=>0,()=>{},0,[],()=>1)
      return [40,42,44,46].every(k=>Math.abs(view(tmp).getInt16(k,true)-view(sh).getInt16(k,true))<=3)
     }
     else writeBounds(tmp,f,p,[],()=>1)
     return [6,8,10,12].every(k=>Math.abs(view(tmp).getInt16(k,true)-view(sh).getInt16(k,true))<=3)
    })
    check(found.length===1,'Ambiguous group or link position')
    return found[0]
   }
   if(unpack){
    const byStory=new Map()
    for(const dir of directory){
     const stack=[],remove=new Set()
     for(const sh of dir.list){
      if(sh[0]===1)add(byStory,l(sh,32),{dir,sh})
      if(sh[0]!==14){
       if(stack.length)stack.at(-1).children.push(sh)
       continue
      }
      if(sh[40]===2){
       check(stack.length<64,'Group depth limit')
       stack.push({start:sh,children:[]})
       continue
      }
      check(sh[40]===1&&stack.length,'Unpaired group marker')
      const node=stack.pop()
      node.end=sh
      if(stack.length){stack.at(-1).children.push(node);continue}
      // Only detach a complete, supported tree. Masks and placed objects
      // must keep their native markers and payload together.
      const members=[],markers=[],paths=[]
      function collect({start,end,children},parents){
       const id=l(start,254)
       if(l(start,32)!==l(end,254)||children.length<2||![start,end].every(row=>
        l(row,28)===free&&[id,parents.at(-1)].includes(l(row,220))))return false
       markers.push(start,end)
       for(const row of children){
        if(row.children){
         if(!collect(row,[...parents,id]))return false
        }else{
         if(![1,3,4,5,6,12,15].includes(row[0])||l(row,220)!==id||u(row,2)!==1088)return false
         members.push(row);paths.push([...parents,id].slice(1))
        }
       }
       return true
      }
      if(!collect(node,[]))continue
      for(const marker of markers)remove.add(marker)
      const id=l(node.start,254),group='group-'+id
      const sorted=ordered(members)
      let saved=nesting.get(signature(id,members))
      if(!saved&&new Set(sorted.map(row=>l(row,254))).size===members.length){
       // Adobe Group can replace the outer ID even when the member
       // records survive. Require both member IDs and relative geometry.
       const layout=relativeGroup(0,sorted)
       const snapshot=nesting.get(signature(id,sorted))||
        (layout&&nesting.get(signature(0,sorted)+layout.key))
       if(Array.isArray(snapshot)&&snapshot.length===members.length){
        const byRow=new Map(sorted.map((row,j)=>[row,snapshot[j]]))
        saved=members.map(row=>byRow.get(row))
       }
      }
      if(!saved&&nesting.size){
       const match=relativeGroup(id,members),paths=match&&nesting.get(match.key)
       if(Array.isArray(paths)&&paths.length===members.length){
        const byRow=new Map(match.rows.map((sh,i)=>[sh,paths[i]]))
        saved=members.map(sh=>byRow.get(sh))
       }
      }
      const valid=markers.length===2&&Array.isArray(saved)&&saved.length===members.length&&saved.every(path=>
       Array.isArray(path)&&path.length<=64&&path.every(v=>Number.isSafeInteger(v)&&v>=0))
      for(const [index,row] of members.entries()){
       w(row,2,0);d(row,220,0)
       if(members.some(r=>r[0]===6&&l(r,226)===l(row,254)))continue
       const block=row[0]===1&&blocks.find(b=>l(b,32)===l(row,32))
       if(block&&!u(table[u(block,4)],2))hidden.push({group,i:dir.i,id:l(row,254)})
       else{
        const props={row,i:dir.i,group},path=valid?saved[index]:paths[index]
        if(path.length)props.innerGroups=path.map(v=>group+'-'+v)
        bindings.push(props)
       }
      }
     }
     check(!stack.length,'Incomplete group')
     if(remove.size){dir.list=dir.list.filter(row=>!remove.has(row));changed.add(dir)}
    }
    for(const [id,items] of byStory){
     if(items.length<2)continue
     const block=blocks.find(b=>l(b,32)===id)
     check(block,'Missing linked story')
     const data=streams(block)
     let start=0,line=0
     check(data[0].length===items.length,'Incomplete linked frames')
     data[0].forEach((prop,order)=>{
      const match=items.find(t=>l(t.sh,36)===l(prop,20))
      check(match,'Missing linked frame')
      const {dir,sh}=match
      const end=start+u(prop,0),last=line+u(prop,4)
      const slice=arr=>{
       let pos=0
       return arr.flatMap(r=>{
        const n=Math.min(pos+u(r,0),end)-Math.max(pos,start)
        pos+=u(r,0)
        if(n<=0)return []
        const copy=r.slice();w(copy,0,n);return [copy]
       })
      }
      const part=[ [prop],data[1].slice(line,last),data[2].slice(start,end),...data.slice(3).map(slice)]
      check(end>start&&part.slice(1).every((a,j)=>j===1?a.length===end-start:a.reduce((n,r)=>n+u(r,0),0)===end-start),'Incomplete flow records')
      const dest=order?block.slice():block
      if(order){
       d(dest,32,allocate(26));blocks.push(dest)
       types.forEach((_,j)=>w(dest,2*j,table.length+j))
      }
      write(dest,part)
      d(sh,32,l(dest,32));sh[40]=1;sh[41]=2
      changed.add(dir)
      bindings.push({row:sh,i:dir.i,chain:'story-'+id,order})
      start=end;line=last
     })
     check(start===data[2].length&&line===data[1].length,'Overset native story')
    }
    if(!bindings.length)return false
   }else{
    for(const dir of directory){
     const p=sheet(publication,dir.i)
     for(const f of p.frames){
      if(!f.group&&!f.chain&&!flow.has(f))continue
      const candidates=dir.list.filter(sh=>{
       try{return locate(sh,p)===f}catch{return false}
      })
      if(flow.has(f)&&candidates.length===1){
       const block=blocks.find(b=>l(b,32)===l(candidates[0],32))
       if(block){
        const props=rows(u(block,0),27,24),original=rows(u(block,2),9,16)
        const text=structuredClone(f)
        convertTelugu(text)
        const actual=rows(u(block,4),13,1)
        if(props.length===1&&original.length&&actual.length===text.text.length&&
           encodeText(text).every((v,i)=>v===actual[i][0])){
         const lines=layoutLines(text,record('lines'),flow.get(f))
         const height=Math.min(65535,lines.reduce((n,r)=>n+u(r,6),0))
         w(props[0],4,lines.length);w(props[0],12,height);w(props[0],14,height)
         composed.set(block,{props,lines})
        }
       }
      }
      if(!f.group&&!f.chain)continue
      check(candidates.length===1,'Cannot identify a group member or linked frame on page '+(dir.i+1))
      const sh=candidates[0]
      check(!l(sh,220)&&!u(sh,2)||l(sh,220)===free&&u(sh,2)===1024,'Already grouped or locked frame')
      if(f.group){
       add(groups,f.group,{dir,sh,f})
       if(sh[0]===6&&l(sh,226)){
        const clip=dir.list.find(row=>l(row,254)===l(sh,226))
        check(clip&&[4,5,12].includes(clip[0]),'Missing mask outline')
        add(groups,f.group,{dir,sh:clip,f})
       }
      }
      if(f.chain)add(links,f.chain,{dir,sh,f})
      changed.add(dir)
     }
    }
    for(const [block,{props,lines}] of composed){
     put(u(block,0),27,1,props[0]);put(u(block,2),9,lines.length,join(lines))
    }
    for(const chain of links.values()){
     if(chain.length<2)continue
     chain.sort((a,b)=>a.f.order-b.f.order)
     const combined=types.map(()=>[])
     let first
     for(const [n,{sh}] of chain.entries()){
      const block=blocks.find(b=>l(b,32)===l(sh,32))
      check(block&&sh[0]===1,'Invalid chain member')
      const data=streams(block)
      check(data[0].length===1&&u(data[0][0],0)===data[2].length,'Invalid linked story length')
      data.forEach((arr,j)=>{
       check(combined[j].length+arr.length<=65535,'Linked story exceeds the native record limit')
       for(const item of arr)combined[j].push(item)
      })
      if(!n)first=block
      else{
       blocks.splice(blocks.indexOf(block),1)
       types.forEach((_,j)=>table[u(block,2*j)]=new Uint8Array(16))
      }
      d(sh,32,l(first,32));sh[40]=Number(n===0);sh[41]=n===chain.length-1?2:3
     }
     write(first,combined)
    }
    // Adobe can group a zero-length story that the text renderer omits.
    // Keep that native member attached when the visible group survives.
    for(const {group,i,id} of hidden){
     if(!groups.has(group))continue
     const dir=directory[i],sh=dir.list.find(row=>row[0]===1&&l(row,254)===id)
     check(sh,'Missing empty group member')
     groups.get(group).push({dir,sh})
     changed.add(dir)
    }
    for(const members of groups.values()){
     if(members.length<2)continue
     const dir=members[0].dir
     check(members.every(t=>t.dir===dir),'Group spans multiple pages')
     const shapes=dir.list.filter(sh=>members.some(t=>t.sh===sh))
     const a=allocate(25),b=allocate(25),marker=new Uint8Array(258)
     marker[0]=14;marker[1]=3;w(marker,2,1088);w(marker,14,2049)
     d(marker,28,free);d(marker,32,b);d(marker,42,free);d(marker,220,a)
     marker[230]=1;marker.fill(255,246,254)
     for(const k of [6,8,10,12]){
      const vals=shapes.map(sh=>view(sh).getInt16(k,true))
      w(marker,k,(k<10?Math.min(...vals):Math.max(...vals))&65535)
     }
     if(members.some(t=>t.f?.innerGroups?.length)){
      const ids=new Map(),paths=new Map()
      for(const {sh,f} of members){
       check((f?.innerGroups?.length||0)<=64,'Too many group levels')
       paths.set(sh,(f?.innerGroups||[]).map(id=>{
        if(!ids.has(id))ids.set(id,ids.size)
        return ids.get(id)
       }))
      }
      const sorted=ordered(shapes)
      nesting.set(signature(a,sorted),sorted.map(sh=>paths.get(sh)))
      const layout=relativeGroup(0,sorted)
      if(layout)nesting.set(signature(0,sorted)+layout.key,sorted.map(sh=>paths.get(sh)))
      const match=relativeGroup(a,shapes)
      if(match)nesting.set(match.key,match.rows.map(sh=>paths.get(sh)))
     }
     const end=marker.slice()
     marker[40]=2;end[40]=1;d(marker,254,a);d(end,254,b)
     for(const sh of shapes){w(sh,2,1088);d(sh,220,a)}
     dir.list=dir.list.flatMap(sh=>sh===shapes.at(-1)?[marker,...shapes,end]:shapes.includes(sh)?[]:[sh])
    }
   }
   if(!unpack&&(nesting.size||readNesting(base).size)){
    const payload=new TextEncoder().encode(JSON.stringify([...nesting])),size=new Uint8Array(4)
    check(payload.length<=1048576,'Group data too large')
    d(size,0,payload.length);store(join([nestingTag,size,payload]))
   }
   for(const dir of changed)lists.set(dir.id,dir.list)
   if(unpack){
    const cache=new Map()
    for(const t of bindings)t.locate=(row,pub,i)=>{
     if(!cache.has(i))cache.set(i,sheet(pub,i))
     return locate(row,cache.get(i))
    }
   }
  })
  if(!unpack)return result
  if(!bindings.length)return null
  return {bytes:result,hidden,apply(pub){
   const mapped=bindings.map(({row,i,locate,...props})=>[locate(row,pub,i),props])
   for(const [f,props] of mapped)Object.assign(f,props)
  }}
 }
 function revise(bytes,changes){
  const base=stream(bytes),offsets=records(base)
  const table=offsets.map(i=>base.slice(i,i+16))
  // Preserve the native directory tree. PageMaker also keeps a saved
  // directory and recovery metadata in the header. Flattening just the
  // current directory can make Adobe reopen stale text after recovery.
  const extra=[]
  let next=base.length
  function put(id,type,count,data){
   const at=offsets[id],r=table[id]
   check(r&&r[1]===type&&count<=65535,'Invalid imported record')
   if(count===u(r,2)){
    base.set(data,l(r,4))
    return
   }
   w(base,at+2,count);d(base,at+4,next)
   const part=new Uint8Array(pad(data.length,64))
   part.set(data);extra.push(part);next+=part.length
  }
  function finish(){
   if(extra.length){
    d(base,22,next);d(base,26,next)
   }
   // Finalize the rewritten stream as a saved publication. The old session
   // directory would otherwise override the revised records on Adobe reopen.
   if(base[8]===0x22&&base[16]===7&&l(base,30)){
    base[8]=0x23;base[16]=4;d(base,30,0);base[64]=1
   }
   return compound(join([base,...extra]))
  }
  // Some PageMaker pages have a directory of 10-byte subrecords, rather
  // than one contiguous array of shapes. Resolve both layouts by block ID.
  function entries(type,size){
   const out=[]
   const add=(at,n)=>{
    check(at+n*size<=base.length&&out.length+n<=100000,'Invalid record bounds')
    for(let i=0;i<n;i++)out.push(at+size*i)
   }
   for(const r of table){
    const off=l(r,4),n=u(r,2)
    if(r[1]===type)add(off,n)
    if(r[1]===1)for(let j=0;j<n;j++){
     const sub=off+10*j
     if(base[sub+1]===type)add(l(base,sub+4),u(base,sub+2))
    }
   }
   return out
  }
  const blocks=entries(26,36),shapes=entries(25,258).filter(at=>base[at]===1)
  const transforms=entries(40,26).map(at=>base.slice(at,at+26))
  let transformsChanged=false
  // Match against the unedited stream, including when a text patch and a
  // geometry update refer to the same original frame.
  const initial=base.slice(),allocate=recordIds(base,table)
  let resources
  // Repeated labels can live in identical boxes on different pages. Match
  // the native page first, then compare the original (possibly tilted) bounds.
  const pages=entries(5,472)
  const global=l(table[0],4)
  const facing=sheetMode(pages.length,u(initial,global+48),!!(initial[global]&2))
  function pageShapes(i){
   const row=pages[i],r=row==null?null:table[u(initial,row+2)]
   if(!r)return null
   const addresses=new Set()
   function add(a){
    if(a[1]===25)for(let j=0;j<u(a,2);j++)addresses.add(l(a,4)+258*j)
   }
   if(r[1]===1){
    for(let j=0;j<u(r,2);j++)add(initial.subarray(l(r,4)+10*j))
   }else add(r)
   return addresses
  }
  const deleted=new Set(),affected=new Map()
  function leaves(index,type){
   const r=table[index]
   if(r[1]===type)return [offsets[index]]
   const start=l(r,4),n=u(r,2)
   check(r[1]===1&&n&&start+10*n<=initial.length,'Invalid frame directory')
   const parts=Array.from({length:n},(_,j)=>start+j*10)
   check(parts.every(at=>initial[at+1]===type),'Mixed frame directory')
   return parts
  }
  for(const {before,frame,alignOnly,geometry,source,rebuild,remove,cells,leadingEdited} of [...changes].sort((a,b)=>Number(!!b.geometry)-Number(!!a.geometry))){
   const sheet=source&&sheetIndex(source.page,facing)
   const space=facing&&source&&!frame.pasteboard
   const shift=space?(source.page%2?-1:1)*source.pageWidth/2:0
   const pattern=raw(before),replacement=remove?pattern:encodeText(frame)
   const hits=table.flatMap((r,i)=>r[1]===13&&u(r,2)===pattern.length&&pattern.every((v,k)=>initial[l(r,4)+k]===v)?[i]:[])
   let candidates=blocks.filter(off=>hits.includes(u(base,off+4)))
   const linked=off=>shapes.filter(at=>l(base,at+32)===l(base,off+32))
   if((remove||candidates.length>1)&&source){
    const page=frame.pasteboard?null:pageShapes(sheet)
    const rad=(source.angle||0)*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad))
    const x=source.x+shift+(source.w*(1-c)-source.h*s)/2,y=source.y+(source.h*(1-c)-source.w*s)/2
    candidates=candidates.filter(off=>linked(off).some(at=>
     (!page||page.has(at))&&Math.abs(view(initial).getInt16(at+6,true)/20-x)<.085&&
     Math.abs(view(initial).getInt16(at+8,true)/20-y)<.085))
   }
   check(candidates.length===1,'Cannot identify a unique native story')
   const block=candidates[0],id=u(base,block+4),diff=replacement.length-pattern.length
   check(blocks.filter(off=>u(base,off+4)===id).length===1,'Shared story')
   if(cells){
    // Retain the original tab leaders, borders, paragraph styles and line
    // boundaries. Only resize the runs containing the edited characters.
    const spans=cells.map(({start,end,to})=>{
     const delta=to.length-(end-start)
     // Trim matching ends before mapping the insertion/deletion to its
     // containing run. An insertion at a boundary inherits the next run.
     while(to.length&&end>start&&before[end-1]===to.at(-1)){end--;to=to.slice(0,-1)}
     while(to.length&&end>start&&before[start]===to[0]){start++;to=to.slice(1)}
     if(start===end&&start===before.length)start--
     return {start,end,delta}
    })
    for(const [j,type,size] of [[0,27,24],[1,9,16],[3,28,30],[4,11,80],[5,12,4]]){
     const seq=u(initial,block+j*2),rec=table[seq]
     check(rec?.[1]===type&&blocks.every(b=>b===block||u(initial,b+j*2)!==seq),'Shared table formatting')
     let offset=0
     for(let n=0;n<u(rec,2);n++){
      const at=l(rec,4)+n*size,count=u(initial,at),end=offset+count
      let length=count
      for(const edit of spans){
       if(edit.start>=end||edit.end<offset||edit.end===offset&&edit.start<offset)continue
       const delta=edit.delta
       if(!delta)continue
       check(edit.start>=offset&&edit.end<=end,'Table edit crosses a formatting or line boundary')
       length+=delta
      }
      check(length>=0&&length<=65535,'Invalid table run length')
      w(base,at,length);offset=end
     }
     check(offset===before.length,'Incomplete table story')
    }
    put(id,13,replacement.length,replacement)
    continue
   }
   if(remove){
    const matches=linked(block)
    check(matches.length===1&&!deleted.has(block),'Cannot remove a shared or linked story')
    const shape=matches[0],slot=frame.pasteboard?6:u(initial,pages[sheet]+2)
    const belongs=(index,type,size,at)=>{
     affected.set(index,type)
     return leaves(index,type).filter(part=>{
      const offset=l(initial,part+4)
      return at>=offset&&at<offset+size*u(initial,part+2)&&(at-offset)%size===0
     }).length===1
    }
    check(belongs(slot,25,258,shape)&&belongs(2,26,36,block),'Shared frame directory')
    const types=[27,9,13,28,11,12]
    for(const [j,type] of types.entries()){
     const idx=u(initial,block+2*j)
     check(table[idx]?.[1]===type&&blocks.every(b=>b===block||u(initial,b+2*j)!==idx),'Shared story properties')
     base.fill(0,offsets[idx],offsets[idx]+16)
    }
    deleted.add(block);deleted.add(shape)
    continue
   }
   if(geometry){
    const matches=linked(block)
    check(matches.length===1,'Cannot identify a unique text frame')
    const at=matches[0],oldId=l(base,at+28)
    if(source.angle){
     const old=transforms.find(tr=>l(tr,22)===oldId)
     check(old&&!l(old,4),'Unsupported text skew')
    }else{
     check([0,free].includes(oldId),'Transformed frame')
     check(Math.abs(view(base).getInt16(at+6,true)/20-source.x-shift)<.06&&Math.abs(view(base).getInt16(at+8,true)/20-source.y)<.06,'Spread or grouped coordinates')
    }
    writeBounds(base.subarray(at,at+258),frame,sheetSpace(geometry,source.page,facing),transforms,allocate)
    if(frame.angle)transformsChanged=true
    if(frame.w!==source.w){
     const info=table[u(base,block)]
     if(info?.[1]===27&&u(info,2)===1)w(base,l(info,4)+10,frame.w*20)
    }
    continue
   }
   if(rebuild){
    check(linked(block).length===1,'Cannot recompose linked frames independently')
    const seq=[0,1,2,3,4,5].map(j=>u(initial,block+j*2))
    const types=[27,9,13,28,11,12],sizes=[24,16,1,30,80,4]
    const old=seq.map((index,j)=>{
     const r=table[index]
     check(r&&r[1]===types[j]&&u(r,2)>0&&blocks.every(b=>b===block||u(initial,b+2*j)!==index),'Shared or split story records')
     const at=l(r,4),size=sizes[j]
     check(at+u(r,2)*size<=initial.length,'Invalid story record length')
     return Array.from({length:u(r,2)},(_,k)=>initial.subarray(at+k*size,at+(k+1)*size))
    })
    check(old[0].length===1&&u(old[0][0],0)===before.length,'Partial frame or overflow story')
    // Keep all old resource indices stable, even across several edited stories.
    resources??=resourcesForStories(entries(19,94).map(a=>initial.slice(a,a+94)),
     entries(21,210).map(a=>initial.slice(a,a+210)))
    const {font,color}=resources
    // Match unchanged prefixes and suffixes to their original style bytes.
    let prefix=0,suffix=0
    while(prefix<Math.min(before.length,frame.text.length)&&before[prefix]===frame.text[prefix])prefix++
    while(suffix<Math.min(before.length,frame.text.length)-prefix&&before.at(-1-suffix)===frame.text.at(-1-suffix))suffix++
    function replace(j,type,n,data){
     const size=sizes[j]
     if(j===0){
      const a=old[0][0].slice()
      for(const k of [0,4,10,12,14])w(a,k,u(data,k))
      data=a
     }else if(j>=3){
      const starts=[],sourceRuns=old[j]
      let total=0
      for(const r of sourceRuns){starts.push(total);total+=u(r,0)}
      check(total===before.length,'Incomplete formatting records')
      // A single visible run can span multiple PM character records (even
      // a final return with its own leading). Keep donor boundaries in
      // unchanged text when rebuilding after an insertion or deletion.
      if(j===3){
       const tail=frame.text.length-suffix
       const cuts=[prefix,tail,...starts.filter(x=>x<prefix),
        ...starts.filter(x=>x>before.length-suffix).map(x=>x+diff)].sort((a,b)=>a-b)
       const parts=[]
       let cursor=0,cut=0
       for(let k=0;k<n;k++){
        const run=data.subarray(k*size,(k+1)*size),end=cursor+u(run,0)
        while(cursor<end){
         while(cut<cuts.length&&cuts[cut]<=cursor)cut++
         const next=Math.min(end,cuts[cut]??end),part=run.slice()
         w(part,0,next-cursor);parts.push(part);cursor=next
        }
       }
       check(parts.length<=65535,'Too many character records')
       data=join(parts);n=parts.length
      }
      let pos=0,idx=0
      for(let k=0;k<n;k++){
       const target=data.subarray(k*size,(k+1)*size)
       const originalPos=pos<prefix?pos:pos>=frame.text.length-suffix?pos-diff:Math.max(0,prefix-1)
       while(idx+1<starts.length&&starts[idx+1]<=originalPos)idx++
       const a=sourceRuns[idx].slice()
       w(a,0,u(target,0));pos+=u(target,0)
       if(j===3){
        for(const field of [2,4,8])w(a,field,u(target,field))
        if(leadingEdited||frame.leadPt)w(a,6,u(target,6))
        w(a,10,(u(a,10)&~0x1f07)|u(target,10))
       }else if(j===4){
        a[3]=target[3]
        for(const field of [10,12,14])w(a,field,u(target,field))
       }
       target.set(a)
      }
     }
     put(seq[j],type,n,data)
    }
    writeStory(frame,record('shape'),1,0,replace,font,color,false,[])
    continue
   }
   if(alignOnly){
    // A single 80-byte paragraph property run may span several hard returns.
    // Split it at the requested boundaries and retain every other property.
    const seq=u(base,block+8),rec=table[seq]
    check(rec?.[1]===11&&u(rec,2)>0,'Split or missing paragraph properties')
    const out=[],align=paragraphAlignments(frame)
    let pos=0,line=0
    for(let j=0;j<u(rec,2);j++){
     const at=l(rec,4)+80*j,run=base.slice(at,at+80)
     const end=pos+u(run,0)
     check(end<=before.length,'Shared paragraph properties')
     while(pos<end){
      const br=before.indexOf('\n',pos)
      const next=br<0?end:Math.min(br+1,end)
      const part=run.slice()
      w(part,0,next-pos)
      part[3]=({left:0,right:1,center:2,justify:3,force:4})[align[line]]??run[3]
      out.push(part);pos=next
      if(br>=0&&pos===br+1)line++
     }
    }
    check(pos===before.length,'Incomplete paragraph properties')
    put(seq,11,out.length,join(out))
    const cache=table[u(base,block+2)]
    check(cache?.[1]===9,'Unsupported split line cache')
    let start=0,para=0,first=true
    for(let j=0;j<u(cache,2);j++){
     const at=l(cache,4)+16*j,end=start+u(base,at)
     const {offset}=linePosition(frame,align[para],first,u(base,at+12)/20)
     w(base,at+10,offset*20)
     first=before[end-1]==='\n'
     if(first)para++
     start=end
    }
    continue
   }
   // An equal-length correction needs no run resizing or line reflow.
   // Address its story directly instead of searching the whole compound file.
   if(!diff){
    put(id,13,replacement.length,replacement)
    continue
   }
   let head=0,tail=0
   while(head<Math.min(pattern.length,replacement.length)&&pattern[head]===replacement[head])head++
   while(tail<Math.min(pattern.length,replacement.length)-head&&pattern[pattern.length-1-tail]===replacement[replacement.length-1-tail])tail++
   const oldEnd=pattern.length-tail
   check(!before.slice(head,oldEnd).includes('\n')&&!frame.text.slice(head,replacement.length-tail).includes('\n'),'Changing paragraph breaks cannot be represented in this PMD')
   for(const [j,type,size] of [[0,27,0],[1,9,0],[3,28,30],[4,11,80],[5,12,0]]){
    const seq=u(base,block+2*j),rec=table[seq]
    if(seq===65535||!rec||!u(rec,2))continue
    check(rec[1]===type,'Split style records')
    const n=u(rec,2),off=l(rec,4)
    if(type===9){
     if(n===1&&!before.includes('\n')){
      const lines=layoutLines(frame,base.slice(off,off+16))
      if(lines.length===1)for(const k of [10,12])w(base,off+k,u(lines[0],k))
     }
     if(n>1)continue
    }
    if(!size&&n>1){
     check(false,'Multi-part style records')
    }
    let length=0,updated=false
    for(let i=0;i<n;i++){
     const pos=off+i*size,count=u(base,pos)
     if(!updated&&head>=length&&oldEnd<=length+count&&(head<length+count||i===n-1)){
      check(count+diff>0,'Deleting an entire formatting run cannot be represented in this PMD')
      w(base,pos,count+diff);updated=true
     }
     length+=count
    }
    check(updated,'Edit crosses a formatting boundary')
   }
   put(id,13,replacement.length,replacement)
  }
  // Compact after all matches are resolved. Surviving records retain their
  // IDs, so later stories and pasteboard items still reference the same data.
  for(const [i,type] of affected){
   const size=type===25?258:36,parts=leaves(i,type)
   let live=0
   for(const part of parts){
    const start=l(initial,part+4),n=u(initial,part+2)
    check(start+n*size<=initial.length,'Invalid frame block')
    let count=0
    for(let j=0;j<n;j++){
     const at=start+j*size
     if(deleted.has(at))continue
     if(j!==count)base.copyWithin(start+count*size,at,at+size)
     count++
    }
    w(base,part+2,count)
    if(count<n)base.fill(0,start+count*size,start+n*size)
    if(count&&table[i][1]===1)base.copyWithin(parts[live++],part,part+10)
   }
   if(table[i][1]===1){
    if(!live)base[offsets[i]+1]=type
    w(base,offsets[i]+2,live)
   }
  }
  resources?.commit((slot,type,count,data)=>{
   const r=table[slot]
   check(r&&table.filter(a=>a[1]===type||a[1]===1&&a[11]===type).length===1,'Ambiguous resource directory')
   if(r[1]===type)return put(slot,type,count,data)
   // Preserve segmented PageMaker font/ink tables. Only extend the last leaf.
   const size=type===19?94:210,n=u(r,2),start=l(r,4)
   check(r[1]===1&&n&&start+10*n<=initial.length,'Invalid resource directory')
   let prior=0
   for(let j=0;j<n;j++){
    const at=start+10*j
    check(initial[at+1]===type,'Mixed resource records')
    if(j<n-1){prior+=u(initial,at+2);continue}
    check(count>prior+u(initial,at+2)&&count<=65535,'Invalid resource count')
    w(base,at+2,count-prior);d(base,at+4,next)
    const part=new Uint8Array(pad((count-prior)*size,64))
    part.set(data.subarray(prior*size));extra.push(part);next+=part.length
   }
  })
  if(transformsChanged){
   const slot=table.findIndex(r=>r[1]===40)
   check(slot>=0&&table.filter(r=>r[1]===40).length===1,'Unsupported transform directory')
   put(slot,40,transforms.length,join(transforms))
  }
  return finish()
 }
 // Build an empty publication using only format defaults from the public
 // LibreOffice shapes fixture. Never copy its story, links, graphics or undo data.
 async function portableSeed(){
  const reply=await fetch('/sample.pmd')
  check(reply.ok,'Missing bundled PMD defaults')
  const sample=stream(new Uint8Array(await reply.arrayBuffer()))
  const src=records(sample)
  check(src.length===32&&l(sample,src[0]+4)===960&&sample[src[17]+1]===47)
  const b=new Uint8Array(26624),directory=25920
  b.set(sample.subarray(0,960))
  w(b,8,1);w(b,16,4);d(b,18,0x1e04cc)
  for(const k of [22,26])d(b,k,directory+512)
  d(b,48,directory);b.fill(0,54,74)
  b.fill(0,94,106);d(b,94,0x2a695a95)
  d(b,112,0x1e0604);d(b,116,0);d(b,120,0x174018c)
  w(b,126,0);d(b,132,0x1740204);w(b,144,1152)
  for(const k of [552,566,580,762])w(b,k,1)
  for(const [id,type,count,start,len] of [
   [0,24,1,960,2496],[1,5,1,3456,472],[2,26,0,0,0],[3,19,1,3968,94],
   [7,20,6,4096,2004],[8,21,10,6144,2100],[11,42,1,8256,192],
   [12,40,0,0,0],[14,46,16384,8448,16384],[15,49,1,24832,64],
   [17,47,2,24896,1024],[20,25,0,0,0]
  ]){
   const entry=directory+16*id
   b[entry+1]=b[entry+11]=type;b[entry+10]=1
   w(b,entry+2,count);d(b,entry+4,start);w(b,entry+8,65535)
   if(!len)continue
   const from=id===3?4126:l(sample,src[id]+4)
   b.set(sample.subarray(from,from+len),start)
  }
  for(const id of [4,5,6,9,10,13,16,18,19])b.set(sample.subarray(src[id],src[id]+16),directory+16*id)
  const g=b.subarray(960,3456)
  g.fill(0,1676,1745);g[960]=g[2196]=0
  w(g,2294,700);w(g,2410,-4);w(g,2414,872);w(g,2416,577)
  b.fill(0,3464,3472);b[3968+64]=0
  for(let i=0;i<6;i++)b[4096+334*i+248]=0
  return compound(b)
 }
 // Translate complete Telugu syllables to Anu symbol bytes using the installed
 // Apple key table. A dependent vowel modifies its base before subjoined letters.
 function anuTelugu(text){
  const rules=anu.keys.apple
  check(rules&&anu.fonts.has('AnupamaThin'),'Install the bundled Telugu fonts and layout')
  const keys=new Map(Object.entries(apple).filter(([k,v])=>rules[k]&&v.length===1).map(([k,v])=>[v,k]))
  for(const [base,sign] of Object.entries(signs))if(sign&&keys.has(base))keys.set(sign,keys.get(base))
  const bytes=[]
  function emit(codes,min){
   check(codes,'No Anu equivalent for this Telugu syllable. Type it with Anu Apple or DOE')
   for(const c of codes){
    if(c===8){check(bytes.length>min,'Unsupported Anu combining sequence');bytes.pop()}
    else bytes.push(c)
   }
  }
  for(const match of text.normalize('NFC').matchAll(/[క-హ](?:్[క-హ])*[ా-ౌ్]?|./gu)){
   const syllable=match[0],start=bytes.length
   // Use the native Anu pre-base ra (Apple %) and the dedicated Sri ligature.
   if(syllable==='శ్రీ'){emit(rules.U,start);continue}
   const leadingRa=syllable.startsWith('్ర',1)
   if(leadingRa)emit(rules['%'],start)
   // Shift+Y is a distinct Anu base with its own vowel replacements.
   const ksha=syllable.startsWith('క్ష')
   const first=ksha?'Y':keys.get(syllable[0])
   emit(rules[first],start)
   if(syllable.length===1)continue
   const suffix=syllable.at(-1)
   if(/[ా-ౌ]/.test(suffix))emit(rules[first+keys.get(suffix)],start)
   // Uppercase H closes the base. Lowercase h is a pending conjunct
   // whose temporary ampersand must be replaced by the next consonant.
   if(suffix==='్')emit(rules[first+'H'],start)
   for(let i=(leadingRa||ksha)?3:1;i+1<syllable.length&&syllable[i]==='్';i+=2){
    const at=bytes.length
    emit(rules.h,at)
    if(i+1<syllable.length)emit(rules['h'+keys.get(syllable[i+1])],at)
   }
  }
  return bytes.map(c=>String.fromCharCode(c>32?0xf000+c:c)).join('')
 }
 // Only repair old trailing ra on a known consonant/vowel sequence.
 // Do not reinterpret arbitrary PMD bytes on import.
 let raPattern
 function repairRa(text){
  if(!text.includes('\uf0e3'))return text
  if(!raPattern){
   const bases=new Set()
   for(const c of 'కఖగఘఙచఛజఝఞటఠడఢణతథదధనపఫబభమయరఱలళవశషసహ'){
    for(const sign of Object.values(signs)){
     const key=Object.keys(apple).find(k=>apple[k]===c)
     if(sign&&!Object.keys(apple).some(k=>signs[apple[k]]===sign&&anu.keys.apple[key+k]))continue
     if(anu.keys.apple[key])bases.add(anuTelugu(c+sign))
    }
   }
   raPattern=new RegExp('('+[...bases].sort((a,b)=>b.length-a.length).join('|')+')\uf0e3','g')
  }
  return text.replace(raPattern,(_,base)=>base==='\uf06a'?'\uf04e':'\uf0a2'+base)
 }
 // Upgrade only complete old ka + subjoined sha sequences, on request.
 let kshaForms
 function repairKsha(text){
  if(!text.includes('\uf0c2'))return text
  if(!kshaForms){
   kshaForms=['',...Object.values(signs).filter(Boolean),'్'].map(sign=>
    [anuTelugu('క'+sign)+'\uf0c2',anuTelugu('క్ష'+sign)]
   ).sort((a,b)=>b[0].length-a[0].length)
  }
  for(const [old,value] of kshaForms)text=text.replaceAll(old,value)
  return text
 }
 function convertTelugu(f){
  if(!/[\u0c00-\u0c7f]/.test(f.text))return
  const out=[]
  for(const run of runsOf(f)){
   const face=anu.fonts.has(run.font)?run.font:'AnupamaThin'
   for(const text of run.text.split(/([\u0c00-\u0c7f]+)/)){
    if(!text)continue
    if(/[\u0c00-\u0c7f]/.test(text))out.push({...run,font:face,text:anuTelugu(text)})
    else out.push({...run,text,...(/^\s+$/.test(text)&&/[\u0c00-\u0c7f]/.test(run.text)?{font:face}:{})})
   }
  }
  putRuns(f,out)
 }
 // Convert the editor's cover crop into a complete bitmap plus a native
 // clipping shape. The uncropped source stays available after Unmask.
 async function expandCrop(f){
  if(f.kind!=='image'||!f.crop||!f.src)return
  check(!f.metafile&&!f.mask&&!f.radius,'Cannot combine this crop with another mask')
  const img=new Image()
  img.src=f.src;await img.decode()
  const ratio=1.28*Math.max(f.w/img.naturalWidth,f.h/img.naturalHeight)
  const width=ratio*img.naturalWidth,height=ratio*img.naturalHeight
  const {x:dx,y:dy}=f.crop,a=(f.angle||0)*Math.PI/180
  const outline={...f,kind:f.shape||'box',angle:0,fill:'transparent',strokeWidth:f.strokeWidth||0}
  for(const k of ['src','shape','fileName','crop','pictureId'])delete outline[k]
  f.mask={outline,w:f.w/width,h:f.h/height,x:.5-(f.w/2+dx)/width,y:.5-(f.h/2+dy)/height}
  f.x+=(f.w-width)/2+dx*Math.cos(a)-dy*Math.sin(a)
  f.y+=(f.h-height)/2+dx*Math.sin(a)+dy*Math.cos(a)
  f.w=width;f.h=height;f.strokeWidth=0
  delete f.crop;delete f.shape
 }
 async function exportNew(layout=doc){
  await resources
  const publication=structuredClone(layout)
  for(const [i,p] of publication.pages.entries()){
   check(!p.boardArt,'Cannot rebuild shared pasteboard artwork')
   if(i)p.frames=p.frames.filter(f=>!f.pasteboard)
   if(p.art){
    const svg=new DOMParser().parseFromString(p.art,'image/svg+xml').documentElement
    check(svg.localName==='svg','Unreadable imported artwork')
    const background=Array.from(svg.children,node=>{
     const css=node.style,points=node.getAttribute('points')?.trim().split(/[ ,]+/).map(Number)||[]
     const [x,y,x2,y2,x3,y3,x4,y4]=points
     check(node.localName==='polygon'&&!node.hasAttribute('transform')&&points.length===8&&x===x4&&x2===x3&&y===y2&&y3===y4&&x2>x&&y3>y&&
      (!css.strokeDasharray||css.strokeDasharray==='none')&&!css.opacity,'Cannot rebuild this imported graphic. The original file was left unchanged')
     const paint=v=>{
      if(v==='none')return 'transparent'
      const ctx=document.createElement('canvas').getContext('2d')
      check(/^#|^rgb\(/.test(v),'Unsupported paint')
      ctx.fillStyle=v;return ctx.fillStyle
     }
     const fill=paint(css.fill),stroke=paint(css.stroke)
     return {kind:'box',x,y,w:x2-x,h:y3-y,fill,color:fill==='transparent'?'#000000':fill,stroke:stroke==='transparent'?'#000000':stroke,strokeWidth:stroke==='transparent'?0:parseFloat(css.strokeWidth)}
    })
    p.frames.unshift(...background);delete p.art
   }
   const master=masterPage(doc.pages[i])
   if(master){check(!master.art,'Imported master artwork');p.frames.unshift(...master.frames)}
   p.frames=p.frames.flatMap(frameParts).filter(f=>f.kind!=='text'||f.text)
   for(const f of p.frames){
    if(f.kind==='text')convertTelugu(f)
    if(f.kind==='image')await raster(f)
   }
  }
  delete publication.masters
  const seed=await portableSeed()
  let bytes=create(publication,seed)
  // Verify against native stories before the editor splits ruled text
  // into cell frames, which intentionally changes the frame count.
  let parsed=await readPublication(new File([bytes],'publication.pmd'),false)
  // For newly drawn grids use independent native text frames. A single
  // story with default tabs cannot place text in unequal or merged cells.
  let positioned=false
  for(const [i,p] of publication.pages.entries()){
   if(!parsed.next.pages[i]?.art)continue
   p.frames=p.frames.flatMap(f=>{
    if(f.kind!=='text'||!f.text.includes('\t')||f.angle||f.chain||f.group||f.pasteboard)return [f]
    const probe={art:parsed.next.pages[i].art,frames:[{...f,imported:true}]}
    if(!recoverTable(probe)||!probe.frames.every(c=>c.cell&&c.text)||
       probe.frames.map(c=>c.text).join('')!==f.text.replace(/[\t\n]/g,''))return [f]
    positioned=true
    return probe.frames
   })
  }
  if(positioned){
   bytes=create(publication,seed)
   parsed=await readPublication(new File([bytes],'publication.pmd'),false)
  }
  check(parsed.next.pages.length===publication.pages.length,'Page count did not round trip')
  for(const [i,p] of publication.pages.entries()){
   const page=parsed.next.pages[i]
   const frames=p.frames.filter(f=>f.kind==='text').sort((a,b)=>Number(!!a.pasteboard)-Number(!!b.pasteboard))
   if(i)page.frames=page.frames.filter(f=>!f.pasteboard)
   check(Math.abs(page.w-p.w)<.15&&Math.abs(page.h-p.h)<.15&&frames.length===page.frames.length,'Page geometry did not round trip')
   const artwork=new DOMParser().parseFromString(page.art,'image/svg+xml')
   check(artwork.querySelectorAll('polygon,polyline,ellipse,line,path,rect').length>=p.frames.filter(f=>Object.hasOwn(shapeCodes,f.kind)).length,'Missing graphic on re-import')
   const pictures=p.frames.filter(f=>f.kind==='image')
   if(pictures.length)check((page.art.match(/data:image\/png;base64/g)||[]).length===pictures.length,'Picture could not be reopened')
   for(const [j,f] of frames.entries()){
    const result=page.frames[j]
    check(['leftIndent','firstLine','rightIndent'].every(k=>Math.abs((f[k]||0)-(result[k]||0))<.051),'Paragraph indents did not round trip')
    const stylesRead=paragraphAlignments(result)
    const lineTexts=f.text.split('\n')
    check(paragraphAlignments(f).every((a,n)=>!lineTexts[n]||stylesRead[n]===(a==='force'?'justify':a)),'Paragraph alignment did not round trip')
    check(Math.abs((result.angle||0)-(f.angle||0))<.0011,'Text rotation did not round trip')
    check(result.text===f.text&&['x','y','w','h'].every(k=>Math.abs(f[k]-result[k])<.2),'Text or frame bounds did not round trip')
    for(const [k,run] of runsOf(f).entries()){
     const actual=runsOf(result)[k]
     check(actual&&actual.script===run.script&&['bold','italic','underline'].every(k=>!!actual[k]===!!run[k])&&actual.text===run.text&&actual.font===run.font&&Math.abs(actual.size-run.size)<.11&&actual.color===ink(run.color||'#000000'),'Character formatting did not round trip')
    }
   }
  }
  return bytes
 }
 // The SVG importer omits the native leading and some character flags.
 // Bind only single-frame stories with matching geometry and text bytes.
 function readType(bytes,publication){
  appendFrames(bytes,publication,[],({rows,pages,blocks,facing})=>{
   const stories=new Map(blocks.map(b=>[l(b,32),b]))
   for(const [i,page] of publication.pages.entries()){
    const space=sheetSpace(page,i,facing),sheet=pages[sheetIndex(i,facing)]
     const board=i===0&&!facing?page.pasteboard:null
     const shared=board?rows(6,25,258):[]
     for(const sh of [...rows(u(sheet,2),25,258),...shared]){
     if(sh[0]!==1)continue
     const block=stories.get(l(sh,32))
     if(!block||rows(u(block,0),27,24).length!==1)continue
     const left=view(sh).getInt16(6,true)/20+space.w/2,top=view(sh).getInt16(8,true)/20+space.h/2
     const found=(shared.includes(sh)?board:page).frames.filter(f=>{
      if(f.kind!=='text'||!f.text)return false
      const b=objectBounds(f)
      return Math.abs(b.x-left)<.16&&Math.abs(b.y-top)<.16
     })
     if(found.length!==1)continue
     const f=found[0],chars=rows(u(block,6),28,30)
     if(!chars.length||chars.reduce((n,c)=>n+u(c,0),0)!==f.text.length)continue
     const data=rows(u(block,4),13,1)
     let text
     try{text=raw(f.text)}catch{continue}
     if(data.length!==text.length||!data.every((v,j)=>v[0]===text[j]))continue
     const lead=u(chars[0],6)
     if(lead===65535&&chars.every(c=>u(c,6)===65535)){
      // Native lines store the advance and 80% em in twips. Ignore
      // spacers and use the dominant ratio to avoid paragraph gaps.
      const votes=new Map()
      for(const line of rows(u(block,2),9,16)){
       if(!u(line,0)||!u(line,8))continue
       const percent=Math.round(80*u(line,6)/u(line,8))
       if(percent>=80&&percent<=300)votes.set(percent,(votes.get(percent)||0)+1)
      }
      f.leading=([...votes].sort((a,b)=>b[1]-a[1])[0]?.[0]??120)/100
      f.autoLeading=true
     }
     if(lead>0&&lead<32768&&f.size&&chars.every(c=>u(c,6)===lead)){
      f.leading=lead/10/f.size
      f.fixedLeading=true
     }
     const mixed=!f.fixedLeading&&chars.every(c=>u(c,6)>0&&u(c,6)<32768)
     const rememberLines=()=>{
      if(!chars.every(c=>u(c,6)===65535||u(c,6)>0&&u(c,6)<32768))return
      const lines=rows(u(block,2),9,16)
      if(lines.every(c=>Math.abs(u(c,14)/20-f.w)<.2))
       rememberComposition(f,lines.map(c=>[u(c,0),u(c,6)/20,u(c,10)/20,u(c,12)/20,u(c,8)/20]))
     }
     if(!mixed&&!chars.some(c=>u(c,10)&0x1900)){rememberLines();continue}
     let start=0
     const runs=[]
     for(const ch of chars){
      const end=start+u(ch,0),flags=u(ch,10)
      for(const r of sliceRuns(f,start,end)){
       if(mixed)r.leadPt=u(ch,6)/10
       if(flags&256)r.strike=true
       if(flags&0x1800)r.caps=flags&0x800?'uppercase':'small-caps'
       runs.push(r)
      }
      start=end
     }
     putRuns(f,runs)
     rememberLines()
    }
   }
   return false
  })
 }
 return {compound,separateTable,backgroundFrames,updateBackgrounds,readType,sideKey,restoreSides,renderSpreads,paintTables,facingPages,expandCrop,tiffPreview,maskBounds,relativeMask,raster,relationships,restoreUnderlays,frameParts,splitDrawings,appendFrames,resizePages,convertTelugu,anuTelugu,repairRa,repairKsha,portableSeed,create,exportNew,revise,stream,decodeRaster}
})()
