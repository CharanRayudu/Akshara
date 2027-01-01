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
                if(i===11){
                  const source=doc,sourceOrigin=sourcePMD
                  newTab(next);sourcePMD=origin;go(i);setTool('pointer')
                  const art=()=>page().frames.filter(f=>['box','circle','line'].includes(f.kind))
                    .map(f=>[f.kind,...[f.x,f.y,f.w,f.h].map(v=>Math.round(v*20))].join()).sort().join('|')
                  const baseline=art(),n=page().frames.length
                  for(const duplicate of [false,true]){
                    pickFrame(page().frames.findIndex(f=>f.kind==='text'&&f.x>360&&f.y>280&&f.y<290),false)
                    if(reflowTableRow(duplicate)!==true)throw Error('Short column refused')
                    await loadTable(await checkedPMD(true))
                    if(art()!==baseline||page().frames.length!==n-(duplicate?0:1))throw Error('Spanning art moved')
                  }
                  const shortCell=()=>page().frames.findIndex(f=>f.kind==='text'&&f.x>360&&f.y>280&&f.y<290)
                  pickFrame(shortCell(),false)
                  if(!reflowTableRow(false))throw Error('No spare slot')
                  pickFrame(shortCell(),false)
                  const active=current(),heightNeeded=active.h+4
                  if(!reflowTableRow(false,{cell:active,height:heightNeeded}))throw Error('Slot expansion refused')
                  await loadTable(await checkedPMD(true))
                  if(page().frames.length!==n-2||Math.abs(page().frames[shortCell()].h-heightNeeded)>.2)
                    throw Error('Wrong divider or expanded cell after reload')
                  newTab(source);sourcePMD=sourceOrigin
                }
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
                const saved=await checkedPMD(true)
                for(const duplicate of [false,true,false]){
                  const index=page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>455&&f.y<475)
                  pickFrame(index,false)
                  if(!reflowTableRow(duplicate))throw Error('Row reflow refused')
                  await loadTable(await checkedPMD(true))
                  if(page().frames.length!==(duplicate?before:before-5)||
                     Math.abs(height()-initial+(duplicate?0:25.2))>.15)throw Error('Row geometry changed')
                }
                await loadTable(saved)
                pickFrame(page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>455&&f.y<475),false)
                if(reflowTableRow(true)!==true||doc.pages.length!==18||index!==6)throw Error('Overflow page missing')
                const total=()=>page().frames.filter(f=>f.kind==='text'&&f.x>435&&f.x<450).sort((a,b)=>b.y-a.y)[0]
                const originalTotal=total().text
                pickFrame(page().frames.indexOf(total()),false)
                const confirmBefore=window.confirm
                try{
                  window.confirm=()=>false
                  calculateTableTotal()
                  if(total().text!==originalTotal)throw Error('Cancelled total changed')
                  window.confirm=()=>true
                  if(calculateTableTotal()!==true)throw Error('Calculation failed')
                }finally{window.confirm=confirmBefore}
                const expected=doc.pages.slice(5,7).flatMap(p=>p.frames.filter(f=>f.kind==='text'&&
                  f.x>435&&f.x<450&&f!==total())).reduce((sum,f)=>sum+(tableAmount(f.text)?.paise??0n),0n)
                const amount=doc.pages[5].frames.find(f=>f.kind==='text'&&f.x>435&&f.x<450&&tableAmount(f.text))
                const original=tableAmount(amount.text)
                writeTableAmount(amount,original,'123.45')
                if(refreshTotals(amount)||tableAmount(total().text).paise!==expected-original.paise+12345n)
                  throw Error('Cross-page recalculation failed')
                writeTableAmount(amount,tableAmount(amount.text),formatAmount(original.paise,original))
                refreshTotals(amount)
                await loadTable(await checkedPMD(true));go(6)
                if(expected<=0n||tableAmount(total().text)?.paise!==expected)throw Error('Total changed on reload')
                if(!total().sumColumn)throw Error('Lost automatic total on continuation')
                const removed=page().frames.filter(f=>f.kind==='text'&&f.x>435&&f.x<450&&f!==total())
                  .map(f=>tableAmount(f.text)?.paise).filter(v=>v!==undefined)
                if(removed.length!==1||!removed[0])throw Error('Expected one nonzero continuation amount')
                pickFrame(page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>70&&f.y<89),false)
                try{
                  window.confirm=()=>true
                  if(!reflowTableRow(false)||doc.pages.length!==17)throw Error('Continuation did not consolidate')
                }finally{window.confirm=confirmBefore}
                await loadTable(await checkedPMD(true))
                if(doc.pages.length!==17||!total().sumColumn||tableAmount(total().text)?.paise!==expected-removed[0])
                  throw Error('Joined footer mismatch '+tableAmount(total().text)?.paise+' expected '+(expected-removed[0]))
                await loadTable(saved)
                setTool('text')
                select(page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>455&&f.y<475))
                const typed=current(),body=$('sheet').querySelector('.selected .body')
                selectRange(body,typed.text.length)
                insert(capture(body),'\\n')
                if(doc.pages.length!==18||selectionState.body!==document.activeElement)throw Error('Lost live reflow or caret')
                await loadTable(await checkedPMD(true))
                if(doc.pages.length!==18)throw Error('Lost continuation after typing')
                await loadTable(saved)
                for(let k=0;k<10&&doc.pages.length<20;k++){
                  go(5);setTool('pointer')
                  pickFrame(page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>455&&f.y<475),false)
                  if(!reflowTableRow(true))throw Error('Middle split failed')
                }
                await loadTable(await checkedPMD(true))
                if(doc.pages.length!==20)throw Error('Missing continuation in chain')
                try{
                  window.confirm=()=>true
                  for(const length of [19,18]){
                    go(6);setTool('pointer')
                    pickFrame(page().frames.findIndex(f=>f.kind==='text'&&f.x>75&&f.x<81&&f.y>70&&f.y<89),false)
                    if(!reflowTableRow(false))throw Error('Middle consolidation refused')
                    await loadTable(await checkedPMD(true))
                    if(doc.pages.length!==length)throw Error('Chain length '+doc.pages.length+' expected '+length)
                  }
                }finally{window.confirm=confirmBefore}
                async function loadTable(bytes){
                  await openPublication(new File([bytes],'Rows.pmd'))
                  go(i);setTool('pointer')
                }
              }
            }""")
            print("Table conversions, short rows, spanning art, overflow page and totals passed")
    browser.close()
    http.shutdown()
