"""Exercise the editor through visible UI with browser keyboard and mouse input."""
import threading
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
    ev("""()=>{doc.name='Exchange';const f=frame('text',60,80,380,70,'Akshara PMD offline',18,'#000000')
        Object.assign(f,{font:'Times New Roman',leftIndent:12,firstLine:6})
        page().frames.push(f,frame('box',80,160,120,60,'',0,'#ff0000'))
        doc.pages.push(blank())
        doc.pages[1].frames.push({...f,text:'Page two'})
        dirty=true;render()}""")
    ev('async()=>{await checkedPMD()}')
    for key in ('Control+s','Control+Shift+s'):
        with tab.expect_download() as dl:
            kb.press(key)
        assert dl.value.suggested_filename=='Exchange.pmd'
        data=dl.value.path().read_bytes()
        assert data[:8]==bytes.fromhex('d0cf11e0a1b11ae1')
        import sys
        if len(sys.argv)>1 and key=='Control+s':
            with open(sys.argv[1],'xb') as out:out.write(data)
        print(key, len(data),'native PMD bytes')
    assert ev("""async()=>{
        newTab({name:'Empty',pages:[blank()]})
        const b=await checkedPMD()
        return b.length>0
    }""")
    assert ev("""async()=>{
        const pages=[blank(),blank(),blank()]
        for(const [i,p] of pages.entries()){
            // Coordinates in spread space, a different text label on each side.
            for(const side of (i?[-1,1]:[1])){
                const t=frame('text',p.w/2+side*200,350,120,28,'Side '+(2*i+(side>0?1:0)))
                t.font='Arial';p.frames.push(t)
            }
        }
        pages[1].frames.push(frame('box',350,100,160,140,'',0,'#ff0000'))
        for(const y of [120,155,180])pages[1].frames.push(frame('line',360,y,115,1,'',0,'#0000ff'))
        const bytes=PM.create({pages},await PM.portableSeed())
        const view=new DataView(bytes.buffer,1024)
        const toc=view.getUint32(48,true),g=view.getUint32(toc+4,true)
        view.setUint8(g,view.getUint8(g)|2)
        view.setUint16(g+48,5,true)
        const {next}=await readPublication(new File([bytes],'spread.pmd'))
        if(next.pages.length!==5||next.pages.some((p,i)=>p.frames.length!==1||p.frames[0].text!=='Side '+(i+1)))return false
        const graphic=next.pages[2].art
        if(!graphic.includes('#ff0000')||!graphic.includes('#0000ff')||next.pages[1].art.includes('#ff0000'))return false
        const even=bytes.slice()
        new DataView(even.buffer,1024).setUint16(g+48,4,true)
        const shortened=await readPublication(new File([even],'even.pmd'))
        return shortened.next.pages.length===4
    }""")
    print('Facing spreads, distinct page slots, drawing colors and intersecting lines passed')
    assert not errors,errors
    ev("""()=>{
        newTab({name:'Angles',pages:[blank()]})
        const t=frame('text',87.34,411.3,263.1,54.44,'ఛాయ',18,'#000000')
        page().frames.push(t,{...t,x:110,y:520,angle:-17,text:'Rotation check',font:'Arial'})
        sel=0;render()
    }""")
    tab.fill('#barAngle','1')
    tab.press('#barAngle','Tab')
    assert ev('current().angle')==1
    for angle in [1,0,-1,.25,45,89,90,127,180,-90,270,359.99,360]:
        result=ev("""async a=>{
            current().angle=a
            const file=new File([await checkedPMD()],'angles.pmd')
            const {next}=await readPublication(file)
            const previous=doc
            try{
                doc=structuredClone(next)
                const f=doc.pages[0].frames[0]
                f.angle=a+.5;f.x+=5.73;f.w+=4
                const bytes=await reviseSource({original:next,file},doc)
                const {next:again}=await readPublication(new File([bytes],'again.pmd'))
                const [first,second]=again.pages[0].frames
                return Math.abs(first.angle-f.angle)<.0011&&Math.abs(first.x-f.x)<.1&&
                    Math.abs(first.w-f.w)<.1&&second.angle===-17&&first.text===PM.anuTelugu('ఛాయ')
            }finally{doc=previous}
        }""",angle)
        assert result,angle
    print('13 angles, move, resize, second save and Telugu reopen passed')
    assert ev("""async()=>{
        const pages=[blank(),blank()]
        for(const p of pages)p.frames.push({...frame('text',60,90,223.3,58,'Repeated label',14,'#000000'),font:'Arial',angle:12})
        pages[0].frames.push({...frame('box',50,280,130,50,'',0,'#ff0000'),angle:20},
           {...frame('line',240,280,135,1,'',0,'#000000'),angle:-31},
           {...frame('circle',100,470,90,30,'',0,'#0000ff'),angle:8})
        newTab({name:'Mixed',pages})
        const file=new File([await checkedPMD()],'Mixed.pmd')
        const {next}=await readPublication(file)
        doc=structuredClone(next)
        const t=doc.pages[1].frames[0]
        t.angle=-5;t.x+=20;t.h+=10
        putRuns(t,[{...styleAt(t,0),text:'Revised heading'}])
        doc.pages[1].frames.push({...frame('text',90,320,180,60,'New label',15,'#000000'),font:'Arial',angle:1})
        const bytes=await reviseSource({file,original:next},doc)
        const {next:again}=await readPublication(new File([bytes],'Mixed.pmd'))
        const [a,b]=again.pages
        return a.frames[0].angle===12&&a.frames[0].text==='Repeated label'&&a.art===next.pages[0].art&&
            b.frames[0].angle===-5&&b.frames[0].text==='Revised heading'&&b.frames[1].angle===1
    }""")
    print('Identical rotated frames on separate pages, mixed drawing, resize, longer title and added tilted label passed')
    assert not errors,errors
    assert ev(r"""async()=>{
        const pages=[blank(),blank()]
        for(const p of pages)p.frames.push({...frame('text',80,80,300,70,'First label',18,'#000000'),font:'Arial'})
        newTab({name:'Roundtrip',pages})
        let file=new File([await checkedPMD()],'Roundtrip.pmd')
        for(const angle of [1,-7]){
            const {next}=await readPublication(file)
            doc=structuredClone(next)
            const p=doc.pages[1],f=p.frames[0],style=styleAt(f,0)
            putRuns(f,[{...style,text:'Akshara\n'},{...style,bold:true,italic:true,size:17,text:'check '+angle}])
            Object.assign(f,{angle,x:f.x+5.5,h:90,leftIndent:6,lineAlign:['left','right']})
            if(angle===1)p.frames.push({...frame('text',92,525,320,55,'Cross app check',16,'#000000'),font:'Arial',angle:-12})
            const output=await reviseSource({original:next,file},doc)
            const base=PM.stream(output),v=new DataView(base.buffer,base.byteOffset,base.byteLength)
            for(const type of [5,25,26,27,40]){
                const counter=v.getUint32(v.getUint32(86,true)+14*type+10,true)
                if(counter<=(type===5||type===40?2:3))throw Error('Record counter '+type+' = '+counter)
            }
            file=new File([output],file.name)
            const {next:again}=await readPublication(file)
            const [t,u]=again.pages[1].frames
            if(t.text!==f.text||t.angle!==angle||paragraphAlignments(t)[1]!=='right'||!runsOf(t).at(-1).bold||
               !runsOf(t).at(-1).italic||u.angle!==-12||again.pages[0].frames[0].text!=='First label')return false
        }
        return true
    }""")
    print('Two saves with native counters, mixed styles, hard returns, independent alignment and rotations passed')
    assert not errors,errors
    browser.close()
http.shutdown()
