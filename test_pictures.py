"""Round-trip single-block and segmented masked pictures through native PMDs."""
import threading, io, random, base64, os
from PIL import Image
from pathlib import Path
from playwright.sync_api import sync_playwright
from studio import Handler,server

Handler.log_message=lambda *a: None
http=server()
threading.Thread(target=http.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    tab=browser.new_page(viewport={"width":1440,"height":960})
    tab.set_default_timeout(5000)
    errors=[]
    tab.on('pageerror',lambda e:errors.append(str(e)))
    tab.goto(http.origin)
    tab.wait_for_selector('#anuFont')
    ev=tab.evaluate
    kb=tab.keyboard
    tab.route("https://**",lambda route:route.abort())
    # Two subpaths exercise EMF compound polygons and the even-odd fill rule.
    import struct
    def words(*values):
        return struct.pack('<'+'I'*len(values),*values)
    header=bytearray(88)
    header[:24]=words(1,88,0,0,99,99)
    header[40:44]=words(0x464d4520)
    for record,fmt in [(8,'i'),(91,'h')]:
        points=struct.pack('<16'+fmt,0,0,90,0,90,90,0,90,30,30,60,30,60,60,30,60)
        emf=header+words(39,24,1,0,0x123456,0,37,12,1,record,40+len(points),0,0,99,99,2,8,4,4)+points+words(14,20,0,0,20)
        uri=ev('src=>PM.decodeRaster(src)','data:image/tiff;base64,'+base64.b64encode(emf).decode())
        preview=Image.open(io.BytesIO(base64.b64decode(uri.split(',')[1])))
        assert preview.getpixel((15,15))==(86,52,18,255) and preview.getpixel((45,45))[3]==0
    print('EMF 16-bit and 32-bit compound polygon previews passed')
    # Four padded tiles. Both edge tiles and the bottom row are partial.
    import zlib
    for compression in (1,8):
        pixels=Image.frombytes('RGB',(27,21),random.Random(88).randbytes(27*21*3))
        chunks=[]
        for y in (0,16):
            for x in (0,16):
                tile=pixels.crop((x,y,x+16,y+16)).tobytes()
                chunks.append(zlib.compress(tile) if compression==8 else tile)
        entries=[(256,27),(257,21),(258,8),(259,compression),(262,2),(277,3),(322,16),(323,16)]
        start=8+2+12*(len(entries)+2)+4
        data=b'II*\x00'+words(8)+struct.pack('<H',len(entries)+2)
        for tag,v in entries:
            data+=struct.pack('<HHII',tag,3,1,v)
        data+=struct.pack('<HHIIHHII',324,4,4,start,325,4,4,start+16)+words(0)
        sizes=list(map(len,chunks))
        data+=words(*(start+32+sum(sizes[:i]) for i in range(4)))+words(*sizes)+b''.join(chunks)
        uri=ev('b=>PM.tiffPreview(Uint8Array.from(atob(b),c=>c.charCodeAt(0)))',base64.b64encode(data).decode())
        decoded=Image.open(io.BytesIO(base64.b64decode(uri.split(',')[1]))).convert('RGB')
        assert decoded.size==pixels.size and decoded.tobytes()==pixels.tobytes()
    print('Raw and Deflate tiled TIFF edges passed')
    for mode in ['RGB','L','CMYK','P','1','I;16B']:
        original=Image.frombytes(mode,(353,210),random.Random(86).randbytes(353*210*len(mode)))
        if mode=='P':
            original.putpalette([channel for i in range(256) for channel in (i,255-i,i//2)])
        if mode=='I;16B':
            original=Image.frombytes('I;16B',(353,210),bytes(i//2%256 for i in range(353*210*2)))
        for codec in (['raw','packbits','tiff_lzw','tiff_adobe_deflate'] if mode in ['RGB','L'] else ['raw']):
            buf=io.BytesIO()
            original.save(buf,format='TIFF',compression=codec,tiffinfo={317:2} if codec=='tiff_lzw' else {})
            ev("newTab({name:'TIFF',pages:[blank()]})")
            with tab.expect_file_chooser() as fc:
                tab.click('#photo')
            fc.value.set_files(dict(name='placed.tif',mimeType='image/tiff',buffer=buf.getvalue()))
            tab.wait_for_selector('#sheet .selected img[src^="data:image/png"]')
            data=ev('''async()=>{
                const b=await checkedPMD(true)
                await openPublication(new File([b],'TIFF.pmd'))
                return page().frames.find(f=>f.src).src.split(',')[1]
            }''')
            decoded=Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')
            expected=original.convert('RGB')
            if mode=='I;16B':
                expected=Image.frombytes('L',original.size,original.tobytes()[::2]).convert('RGB')
            if mode=='P':
                expected=Image.open(io.BytesIO(buf.getvalue())).convert('RGB')
            assert decoded.tobytes()==expected.tobytes(),(mode,codec)
            print(mode,codec,'pixel comparison passed')
    for kind in ('circle','box','polygon'):
        ev("""kind=>{
            newTab({name:'Test',pages:[blank()]})
            setTool('pointer')
            const c=document.createElement('canvas')
            c.width=kind==='polygon'?240:120
            c.height=c.width*2/3
            const ctx=c.getContext('2d')
            ctx.fillStyle='#125577'
            ctx.fillRect(0,0,c.width,c.height)
            ctx.fillStyle='#ffaa00'
            ctx.fillRect(c.width/6,c.height/4,c.width*2/3,c.height/2)
            page().frames=[{...frame('image',100,100,240,160),src:c.toDataURL()},outlineShape(kind,140,120,160,120)]
            page().frames[1].angle=-31
            render()
            selectObjects()
            maskSelection()
            add(outlineShape('box',375,145,60,55))
            selectObjects()
            groupSelection()
        }""",kind)
        for x in (100,110):
            result=ev("""async()=>{
                const b=await checkedPMD(true)
                await openPublication(new File([b],'Cycle.pmd'))
                setTool('pointer')
                pickFrame(page().frames.findIndex(f=>f.src),false)
                const f=current(), img=new Image()
                img.src=f.src
                await img.decode()
                const c=document.createElement('canvas'),ctx=c.getContext('2d')
                ctx.drawImage(img,0,0,60,40)
                const rgb=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3)
                return [selectedFrames().length,f.mask?.outline.kind,f.x,rgb(2,2),rgb(30,20),img.naturalWidth]
            }""")
            assert result==[2,kind,x,[18,85,119],[255,170,0],240 if kind=='polygon' else 120],result
            kb.press('Shift+ArrowRight')
        for angle in (17,-29):
            result=ev('''async angle=>{
                const f=current()
                f.angle=angle
                f.mask.x=.1
                f.mask.y=.05
                const b=await checkedPMD(true)
                await openPublication(new File([b],'Rotated.pmd'))
                pickFrame(page().frames.findIndex(f=>f.src),false)
                if(PM.maskBounds(current()).angle!==angle-31)throw Error('Lost independent mask angle')
                if(!$('sheet').querySelector('.selected .body').style.clipPath)throw Error('Missing clip')
                return [current().angle,current().mask.x,current().mask.y,selectedFrames().length]
            }''',angle)
            assert result[0]==angle and abs(result[1]-.1)<.001 and abs(result[2]-.05)<.001 and result[3]==2,result
        ev('()=>{current().angle=0;current().mask.x=1/6}')
        kb.press('Control+Alt+Shift+g')
        ev('()=>{pickFrame(page().frames.findIndex(f=>f.src),false);maskSelection(true)}')
        result=ev("""async()=>{
            const b=await checkedPMD(true)
            await openPublication(new File([b],'Unmasked.pmd'))
            return page().frames.map(f=>[f.kind,f.x,!!f.mask])
        }""")
        assert ['image',120,False] in result and [kind,160,False] in result,result
        assert ev('''async kind=>{
            const src=page().frames.find(f=>f.src).src
            newTab({name:'Placed',pages:[blank()]})
            page().frames=[{...outlineShape('image',50,50,240,160),shape:kind,src}]
            const b=await checkedPMD(true)
            await openPublication(new File([b],'PlacedAgain.pmd'))
            const f=page().frames[0]
            return !!f.src && f.mask?.outline.kind===kind && f.mask.w===1 && f.mask.h===1
        }''',kind),kind
        assert ev('''async kind=>{
            const src=page().frames.find(f=>f.src).src
            newTab({name:'Crop',pages:[blank()]})
            page().frames=[{...outlineShape('image',110,130,160,140),shape:kind,src,angle:14,crop:{x:9,y:-4}}]
            const b=await checkedPMD(true)
            await openPublication(new File([b],'Cropped.pmd'))
            const f=page().frames[0],bounds=PM.maskBounds(f)
            return !!f.src && f.mask.outline.kind===kind && f.angle===14 &&
                Math.abs(bounds.x-110)<.1 && Math.abs(bounds.y-130)<.1 &&
                Math.abs(bounds.w-160)<.1 && Math.abs(bounds.h-140)<.1 && f.w>160 && f.h>140
        }''',kind),kind
        print(kind,'picture cycles and unmask passed')
    # Optional Adobe fixture containing one externally linked RGB TIFF.
    if os.getenv('AKSHARA_LINK_FIXTURE'):
        file=Path(os.environ['AKSHARA_LINK_FIXTURE'])
        ev('''async data=>openPublication(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'Linked.pmd'))''',
           base64.b64encode(file.read_bytes()).decode())
        name=ev('page().frames.find(f=>f.linkName).linkName')
        assert Path(name).name==name and name.lower().endswith(('.tif','.tiff'))
        ev('pictures()')
        with tab.expect_file_chooser() as fc:
            tab.get_by_text('Locate original TIFF…').click()
        fc.value.set_files(file.with_name(name))
        tab.get_by_text('Original loaded').wait_for()
        ev("$('popup').close();prepare()")
        assert ev('''Array.from($('output').querySelectorAll('img')).some(i=>
            i.src===linkedOriginals.get(page().frames.find(f=>f.linkName)))''')
        for _ in range(2):
            assert ev('''async()=>{
                const f=page().frames.find(f=>f.linkName)
                f.x+=4
                const b=await checkedPMD(true)
                await openPublication(new File([b],'Moved.pmd'))
                const m=page().frames.find(f=>f.linkName)
                return m?.linkName===f.linkName && m.src===f.src && Math.abs(m.x-f.x)<.1
            }''')
        print('Original TIFF for print and two linked moves passed')
    assert ev('''async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=100;canvas.height=80
      canvas.getContext('2d').fillRect(0,0,100,80)
      const src=canvas.toDataURL()
      const pts=[{x:110,y:130},{x:260,y:130},{x:180,y:170},{x:260,y:210},{x:110,y:210}]
      const lines=pts.map((a,i)=>({...outlineShape('line',0,0,1,1),...segment(a,pts[(i+1)%pts.length])}))
      if(closedMask(lines.slice(1))||closedMask([...lines,lines[1]]))throw Error('Accepted disconnected outline')
      for(const outline of [[lines[3],lines[1],lines[4],lines[0],lines[2]],[{...outlineShape('box',110,130,150,80),radius:30,angle:19}]]){
        newTab({name:'Custom mask',pages:[blank()]})
        setTool('pointer')
        page().frames=[{...frame('image',100,100,200,160),src},...outline]
        render();selectObjects();maskSelection()
        const points=current().mask.outline.vertices
        for(const angle of [15,-37,8]){
          const pic=page().frames.find(f=>f.mask)
          pic.mask.rotation=angle
          pic.x+=2
          await openPublication(new File([await checkedPMD(true)],'Mask.pmd'))
          const mask=page().frames.find(f=>f.mask)?.mask
          if(!mask||Math.abs(mask.rotation-angle)>.01||mask.outline.vertices.length!==points.length||
             points.flat().some((n,i)=>Math.abs(n-mask.outline.vertices.flat()[i])>.1))throw Error('Lost mask geometry')
        }
      }
      return true
    }''')
    print('Rounded and concave loop masks survived three PMD saves')
    assert not errors,errors
    browser.close()
http.shutdown()
