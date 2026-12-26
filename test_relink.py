"""Usage: test_relink.py executable linked.pmd original.tif (raw RGB, DPI tags)."""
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
    sample=Path(sys.argv[2]).read_bytes()
    startup.write_bytes(sample)
    image=Path(sys.argv[3])
    links=Path(profile)/'Links'
    links.mkdir()
    match=links/image.name
    original=image.read_bytes()
    match.write_bytes(original)
    proc=subprocess.Popen([str(executable),str(startup)],env=env,cwd=profile)
    try:
        for i in range(150):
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
        tab.set_default_timeout(120000)
        tab.wait_for_selector('#addText')
        tab.context.set_offline(True)
        ev=tab.evaluate
        for _ in range(200):
            if ev("typeof destination!=='undefined'&&destination!=null"):break
            tab.wait_for_timeout(60)
        for _ in range(1200):
            if ev("doc.name==='Save Check'"):break
            tab.wait_for_timeout(100)
        assert ev("doc.name==='Save Check'")
        def resolved():
            return ev("""async()=>{
                const f=page().frames.find(f=>f.linkName)
                if(!f)throw Error('Missing linked preview')
                const src=linkedSource(f)
                if(!src)return false
                const img=new Image();img.src=src;await img.decode();prepare()
                return img.naturalWidth===f.linkWidth&&img.naturalHeight===f.linkHeight&&
                    [...$('output').querySelectorAll('img')].some(i=>i.src===src)
            }""")
        def reopen(expected):
            ev("async()=>await openNative('/startup')")
            assert resolved()==expected
            assert startup.read_bytes()==sample
        assert resolved()
        match.rename(links/'hidden.bak')
        reopen(False)
        sibling=Path(profile)/image.name
        sibling.write_bytes(original)
        reopen(True)
        from PIL import Image
        with Image.open(image) as im:
            Image.new(im.mode,im.size).save(match,dpi=im.info['dpi'])
        assert match.stat().st_size==len(original)
        reopen(False)
        sibling.rename(links/'other.bak')
        reopen(False)
        match.rename(links/'wrong.bak')
        images=Path(profile)/'Images'
        images.mkdir()
        (images/image.name).write_bytes(original)
        reopen(True)
        for _ in range(2):
            x=ev("""()=>{
                setTool('pointer')
                pickFrame(page().frames.findIndex(f=>f.linkName),false)
                return current().x
            }""")
            tab.keyboard.press('Shift+ArrowRight')
            tab.keyboard.press('Control+s')
            for i in range(1200):
                if ev('!savingPMD'):break
                tab.wait_for_timeout(100)
            assert ev('!savingPMD')
            assert not ev('dirty'),ev("$('contents').textContent")
            assert startup.read_bytes()!=sample
            sample=startup.read_bytes()
            reopen(True)
            assert abs(ev('page().frames.find(f=>f.linkName).x')-x-10)<.1
        print('Two offline Ctrl+S cycles passed')
        print('Offline relinking, preview fallback and conflicting candidates passed')
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
        time.sleep(.6)
