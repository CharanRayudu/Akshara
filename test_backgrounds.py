"""Run against a compound table PMD and/or a one-page pasteboard ellipse PMD.
All edits and reloads happen in memory. No fixture is overwritten.
"""
import base64
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from studio import Handler, server

if not sys.argv[1:]:
    raise SystemExit("Usage: python test_backgrounds.py fixture.pmd [...]")

Handler.log_message = lambda *args: None
with server() as http, sync_playwright() as pw:
    threading.Thread(target=http.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(channel="chrome")
    tab = browser.new_page()
    tab.goto(http.origin)
    tab.evaluate("async()=>await resources")
    for path in sys.argv[1:]:
        result = tab.evaluate("""async b=>{
          const load=data=>openPublication(new File([data],'Fixture.pmd'))
          await load(Uint8Array.from(atob(b),c=>c.charCodeAt(0)))
          const targets=()=>doc.pages.map(p=>p.frames.find(f=>f.backgroundId!=null&&
            (f.kind==='circle'||f.kind==='line'&&Math.abs(f.angle)===90))).filter(Boolean)
          const cells=()=>JSON.stringify(doc.pages.map(p=>p.frames.filter(f=>f.cell).map(f=>f.text)))
          const before=cells(),count=targets().length
          if(!count)throw Error('No matching native artwork')
          for(const delta of [.5,-.5,.5]){
            const expected=targets().map(f=>{
              f.x+=delta
              if(f.kind==='circle')f.angle+=6*delta
              else f.stroke=delta>0?'#113388':'#116633'
              return {...f}
            })
            await load(await checkedPMD(true))
            if(cells()!==before||targets().length!==count)throw Error('Table or artwork changed')
            targets().forEach((f,i)=>{
              const g=expected[i]
              if(f.kind!==g.kind||f.stroke!==g.stroke||Math.abs(f.x-g.x)>.06||
                 Math.abs(Math.sin((f.angle-g.angle)*Math.PI/360))>.0001)
                throw Error('Native object failed to round trip')
            })
          }
          return count
        }""", base64.b64encode(Path(path).read_bytes()).decode())
        print(result, "background edits passed three PMD reloads")
        if tab.evaluate("doc.pages.length===17 && doc.pages[5].tableBounds!=null"):
            tab.evaluate("""async()=>{
              for(const i of [9,11,15,5]){
                const {next,origin}=await independentTable(doc,sourcePMD,i)
                if(i!==5)continue
                newTab(next);sourcePMD=origin;go(i);setTool('pointer')
                const cells=page().frames.filter(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>430&&f.y<540)
                if(!cells.length)throw Error('No converted cells')
                pickFrame(page().frames.indexOf(cells.at(-1)),false)
                selectCellBand('x')
                if(selectedFrames().length<2)throw Error('Column selection failed')
                selectCellBand('y')
                if(selectedFrames().length!==5)throw Error('Incorrect row length '+selectedFrames().length)
                const before=page().frames.length
                const height=()=>page().frames.find(f=>f.kind==='box').h
                const initial=height()
                for(const duplicate of [false,true,false]){
                  const index=page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>455&&f.y<475)
                  pickFrame(index,false)
                  if(!reflowTableRow(duplicate))throw Error('Row reflow refused')
                  await loadTable(await checkedPMD(true))
                  if(page().frames.length!==(duplicate?before:before-5)||
                     Math.abs(height()-initial+(duplicate?0:25.2))>.15)throw Error('Row geometry changed')
                }
                async function loadTable(bytes){
                  await openPublication(new File([bytes],'Rows.pmd'))
                  go(i);setTool('pointer')
                }
              }
            }""")
            print("Four table conversions, column selection and row deletion passed")
    browser.close()
    http.shutdown()
