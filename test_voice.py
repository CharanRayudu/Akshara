"""Test only the workspace release executable with an isolated WebView2 profile."""
import os, sys, socket, subprocess, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw, tempfile.TemporaryDirectory(dir=Path.cwd(), ignore_cleanup_errors=True) as profile:
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    env=dict(os.environ,LOCALAPPDATA=profile,WEBVIEW2_USER_DATA_FOLDER=profile,
             WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=f'--remote-debugging-port={port} --remote-debugging-address=127.0.0.1')
    executable=Path(sys.argv[1] if len(sys.argv)>1 else 'target/release/akshara.exe').resolve()
    env['PATH']=os.environ['SystemRoot']+r'\System32;'+os.environ['SystemRoot']
    startup=Path(profile)/'Save Check.pmd'
    sample=Path('sample.pmd').read_bytes()
    startup.write_bytes(sample)
    proc=subprocess.Popen([str(executable),str(startup)],env=env,cwd=profile)
    try:
        for i in range(50):
            try:
                browser=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}',timeout=1000)
                break
            except Exception:
                time.sleep(.2)
        else:
            raise RuntimeError('No test window')
        for i in range(60):
            tab=next((p for c in browser.contexts for p in c.pages if 'akshara.localhost' in p.url),None)
            if tab:
                break
            browser.new_browser_cdp_session().send("Target.getTargets")
            time.sleep(.1)
        tab.set_default_timeout(5000)
        tab.wait_for_selector('#addText')
        tab.context.set_offline(True)
        ev=tab.evaluate
        for _ in range(200):
            if ev("typeof destination!=='undefined'&&destination!=null"):break
            tab.wait_for_timeout(60)
        assert ev("destination!=null && page().frames[0].text==='Hello'")
        tab.set_default_timeout(120000)
        import base64, wave
        with wave.open(sys.argv[2]) as wav:
            assert wav.getframerate()==16000 and wav.getnchannels()==1 and wav.getsampwidth()==2
            audio=base64.b64encode(wav.readframes(wav.getnframes())).decode()
        ev("""b=>{
          const ctx=new AudioContext({sampleRate:16000})
          const pcm=new Int16Array(Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer)
          const buf=ctx.createBuffer(1,pcm.length,16000)
          buf.copyToChannel(Float32Array.from(pcm,x=>x/32768),0)
          window.liveTimings=[]
          new MutationObserver(()=>{if(document.querySelector('.voicePreview'))liveTimings.push(performance.now()-window.started)}).observe($('sheet'),{childList:true,subtree:true})
          navigator.mediaDevices.getUserMedia=async()=>{
           await ctx.resume()
           const dst=ctx.createMediaStreamDestination(),src=ctx.createBufferSource()
           src.buffer=buf;src.connect(dst);src.start(ctx.currentTime+.15)
           window.started=performance.now()
           return dst.stream
          }
        }""",audio)
        tab.on('pageerror',lambda e:print('page error',e))
        tab.on('console',lambda e:print(e.text[:200]) if e.type=='error' else None)
        assert ev("formatSpeech('సర్వే 247/3 ఏ, 12/2 బి, 5,789 బై 2026')")=='సర్వే 247/3A, 12/2B, 5789/2026'
        assert ev("formatSpeech('49,00,000 64,000 రూపాయలు')")=='49,00,000 64,000 రూపాయలు'
        assert ev("formatSpeech('వయస్సు కామా 45 ఫుల్ స్టాప్ కొత్త పేరా మొత్తం 2 చుక్కలు 25,00,000 స్లాష్ డాష్ బ్రాకెట్ ఓపెన్ రూపాయలు బ్రాకెట్ క్లోజ్ ఫుల్ స్టాప్.')")=='వయస్సు, 45.\n\nమొత్తం: 25,00,000/- (రూపాయలు).'
        for layout,font in [('anu-apple','AnupamaThin'),('anu-doe','AnupamaBold')]:
            ev("newTab({name:'Dictation',pages:[blank()]})")
            tab.select_option('#keys',layout)
            tab.select_option('#anuFont',font)
            tab.click('#addText')
            print(ev("[current().font,$('keys').value,document.activeElement.className]"))
            tab.keyboard.press('F8')
            tab.wait_for_timeout(3800)
            print(ev("[aksharaVoice.active,$('status').innerText,$('contents').innerText,liveTimings.slice(0,4),current().text.length]"))
            if not ev("aksharaVoice.active"):raise RuntimeError('Audio input stopped early')
            tab.wait_for_timeout(2800)
            tab.keyboard.press('F8')
            for i in range(400):
                if not ev('aksharaVoice.active'):break
                tab.wait_for_timeout(100)
            print(ev("[current().text.length,current().font,liveTimings.length,$('contents').innerText]"))
            assert ev("liveTimings.length>=2 && liveTimings[0]<6600 && !document.querySelector('.voicePreview') && current().text.length>8 && !aksharaVoice.active")
            assert ev("current().font")==font
            assert ev("!current().text.includes(String.fromCharCode(0xf0ca))")
            before=ev("current().text")
            # Move into a dictated word, replace a partial Anu glyph selection
            # and verify that unrelated text and the adjacent marks survive.
            bounds=ev("""()=>{const f=current()
              for(let i=1;i<f.text.length;i++){
                const part=insideAnu(f,i)
                if(part&&i>4){
                  selectRange(activeState().body,part.start,part.start+1)
                  return [part.start,part.end]
                }
              }
              return null}""")
            assert bounds
            tab.keyboard.type('j' if layout=='anu-apple' else 'k')
            expected=ev("PM.anuTelugu('క')")
            assert ev("current().text")==before[:bounds[0]]+expected+before[bounds[1]:]
            assert ev('current().text')!=before
            tab.keyboard.press('Control+z')
            assert ev("page().frames.some(f=>f.text==="+__import__('json').dumps(before)+")")
            encoded=ev("""async()=>{const b=await checkedPMD(true);await openPublication(new File([b],'Voice.pmd'));return btoa(String.fromCharCode(...new Uint8Array(b)))}""")
            assert ev("page().frames.find(f=>f.text).text")==before
            assert ev("page().frames.find(f=>f.text).font")==font
            print('PMD reopened',layout)
            if len(sys.argv)>3:
                Path(sys.argv[3],layout+'-voice.pmd').write_bytes(base64.b64decode(encoded))
            ev('liveTimings.length=0')
        # Supply a deterministic recognition result to isolate the command layer.
        spoken='పేరు రెండు చుక్కలు, కొత్త లైన్, శ్రీ వెంకటేశ్వరరావు కామా వయస్సు 45 ఫుల్ స్టాప్ కొత్త పేరా నంబరు 12/2 బి, 5,789 బై 2026'
        ev("""speech=>{
          const original=window.fetch
          window.fetch=(path,options)=>path==='/voice'?Promise.resolve(new Response(options.body.length?speech:'')):original(path,options)
        }""",spoken)
        for layout,font in [('anu-apple','AnupamaThin'),('anu-doe','AnupamaBold')]:
            ev("newTab({name:'Dictation',pages:[blank()]})")
            tab.select_option('#keys',layout)
            tab.select_option('#anuFont',font)
            tab.set_checked('#voiceCommands',layout=='anu-apple')
            tab.click('#addText')
            print(ev("[current().font,$('keys').value,document.activeElement.className]"))
            tab.keyboard.press('F8')
            # Poll through CDP without requiring unsafe-eval in the application.
            for _ in range(100):
                if ev('liveTimings.length>=2'):break
                tab.wait_for_timeout(50)
            print(ev("[aksharaVoice.active,$('status').innerText,$('contents').innerText,liveTimings.slice(0,4),current().text.length]"))
            if not ev("aksharaVoice.active"):raise RuntimeError('Audio input stopped early')

            tab.keyboard.press('F8')
            for i in range(400):
                if not ev('aksharaVoice.active'):break
                tab.wait_for_timeout(100)
            print(ev("[current().text.length,current().font,liveTimings.length,$('contents').innerText]"))
            assert ev("liveTimings.length>=2 && liveTimings[0]<6600 && !document.querySelector('.voicePreview') && current().text.length>8 && !aksharaVoice.active")
            assert ev("current().font")==font
            assert ev("!current().text.includes(String.fromCharCode(0xf0ca))")
            before=ev('current().text')
            plain=''.join(chr(ord(i)&255) if 0xf000<=ord(i)<=0xf0ff else i for i in before)

            if layout=='anu-apple':
                assert ':\n' in plain and '.\n\n' in plain and '12/2B, 5789/2026' in plain
                assert ev("current().runs.some(r=>r.font==='Arial'&&r.text==='B')")
            else:
                assert '\n' not in plain and '5,789' in plain
            encoded=ev("""async()=>{const b=await checkedPMD(true);await openPublication(new File([b],'Voice.pmd'));return btoa(String.fromCharCode(...new Uint8Array(b)))}""")
            assert ev("page().frames.find(f=>f.text).text")==before
            assert ev("page().frames.find(f=>f.text).font")==font
            print('PMD reopened',layout)
            ev('liveTimings.length=0')
        # Four short utterances separated by real silence. Each is too short
        # for a preview before the gap, so assign the same text to previews
        # and the final chunk using its distinctive signal level.
        ev("""()=>{
          const original=window.fetch
          const phrases=['పత్రం ముద్ర దస్తావేజు నంబర్ 5,789.', '1998 ఫుల్ స్టాప్ కొత్త',
                         'పేరా మొత్తం 12345678 స్లాష్ డాష్ బ్రాకెట్ ఓపెన్ అక్షరాలా',
                         '1,23,45,678 రూపాయలు బ్రాకెట్ క్లోజ్ ఫుల్ స్టాప్']
          window.fetch=(path,options)=>{
            if(path!=='/voice')return original(path,options)
            let peak=0
            for(const sample of options.body)peak=Math.max(peak,sample)
            return Promise.resolve(new Response(phrases[Math.round(peak*10)-1]||''))
          }
          navigator.mediaDevices.getUserMedia=async()=>{
            const ctx=new AudioContext({sampleRate:16000})
            await ctx.resume()
            const dst=ctx.createMediaStreamDestination(),src=ctx.createBufferSource()
            src.buffer=ctx.createBuffer(1,16000*6,16000)
            const data=src.buffer.getChannelData(0)
            for(let n=0;n<4;n++)data.fill((n+1)/10,n*22400,n*22400+5600)
            src.connect(dst);src.start(ctx.currentTime+.3)
            return dst.stream
          }
          newTab({name:'Split commands',pages:[blank()]})
        }""")
        tab.select_option('#keys','anu-apple')
        tab.set_checked('#voiceCommands',True)
        tab.click('#addText')
        tab.keyboard.press('F8')
        tab.wait_for_timeout(6100)
        assert ev('aksharaVoice.active')
        tab.keyboard.press('F8')
        for _ in range(100):
            if not ev('aksharaVoice.active'):break
            tab.wait_for_timeout(100)
        expected='పత్రం ముద్ర దస్తావేజు నంబర్ 5789/1998.\n\nమొత్తం 1,23,45,678/- (అక్షరాలా కోటి ఇరవై మూడు లక్షల నలభై ఐదు వేల ఆరు వందల డెబ్బై ఎనిమిది రూపాయలు).'
        before=ev("current().text")
        assert before==ev(r"""s=>s.split(/([\u0c00-\u0c7f]+)/).map((part,i)=>i%2?PM.anuTelugu(part):part.replace(/[!-~]/g,c=>String.fromCharCode(0xf000+c.charCodeAt(0)))).join('')""",expected),ev("$('status').innerText")
        ev("""async()=>{const b=await checkedPMD(true);await openPublication(new File([b],'Split.pmd'))}""")
        assert ev("page().frames.find(f=>f.text).text")==before
        print('Split commands, identifiers and rupees reopened')
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
        time.sleep(.6)
