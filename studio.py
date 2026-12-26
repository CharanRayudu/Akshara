"""Local-only page editor and PageMaker conversion bridge."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
from legacy import FONTS, layouts, stories
import subprocess
import tempfile
import webbrowser
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
SVG = '{http://www.w3.org/2000/svg}'
ET.register_namespace('', SVG[1:-1])
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')


def convert(data):
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder) / 'input.pmd').write_bytes(data)
        proc = subprocess.run([ROOT / 'ucrt64/bin/pmd2svg.exe', 'input.pmd'],
                              env=dict(os.environ, AKSHARA_STORIES="1"), cwd=folder, capture_output=True, timeout=30,
                              creationflags=subprocess.CREATE_NO_WINDOW)
    if proc.returncode:
        raise ValueError('Cannot read this publication. It may be damaged, encrypted or unsupported.')
    pages = []
    texts = stories(proc.stderr)
    for page in ET.fromstring(proc.stdout).iter(SVG + 'svg'):
        _, _, width, height = map(float, page.get('viewBox').split())
        if len(pages)>=len(texts):
            raise ValueError('PMD converter mismatch. Rebuild with build.ps1.')
        frames = texts[len(pages)]
        pages.append(dict(w=width,h=height,art=ET.tostring(page,encoding='unicode'),frames=frames,
                          emptyImport=not frames and not len(page)))
    if b'AK pasteboard' in proc.stderr.splitlines() and len(pages)>1:
        pages[0]['pasteboard']=pages.pop()
    if not pages:
        raise ValueError('No pages recovered.')
    return pages


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, mime, status=200):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/sample.pmd':
            return self.reply((ROOT/'sample.pmd').read_bytes(),'application/octet-stream')
        if self.path == '/legacy':
            return self.reply(json.dumps(dict(fonts=list(FONTS),keys=layouts())).encode(),'application/json')
        if self.path.startswith('/font/') and self.path[6:].isdigit():
            index = int(self.path[6:])
            if index < len(FONTS):
                return self.reply(list(FONTS.values())[index].read_bytes(), 'font/ttf')
        mime = {'/voice.js':'text/javascript','/mic.js':'text/javascript','/':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/workspace.js':'text/javascript; charset=utf-8','/editor.js':'text/javascript; charset=utf-8',
                '/press.js':'text/javascript','/pmd-writer.js':'text/javascript','/publishing.js':'text/javascript','/legacy.js':'text/javascript','/layouts.js':'text/javascript','/NotoSerifTelugu.ttf':'font/ttf','/style.css':'text/css'}.get(self.path)
        if self.path in {'/languages/'+f.name for f in (ROOT/'languages').glob('*.ttf')}:
            mime = 'font/ttf'
        if not mime:
            return self.send_error(404)
        self.reply((ROOT / (self.path[1:] or 'index.html')).read_bytes(),mime)

    def do_POST(self):
        if self.path != '/import' or self.headers.get('Origin') != self.server.origin:
            return self.send_error(403)
        try:
            length = int(self.headers.get('Content-Length',0))
            if not 0 < length <= 128*1024*1024:
                raise ValueError('Select a nonempty PMD up to 128 MB.')
            self.reply(json.dumps(convert(self.rfile.read(length))).encode(),'application/json')
        except (ET.ParseError, ValueError, OSError, subprocess.TimeoutExpired) as exc:
            self.reply(str(exc).encode(),'text/plain',422)


def server():
    http = ThreadingHTTPServer(('127.0.0.1',0), Handler)
    http.origin = 'http://127.0.0.1:' + str(http.server_port)
    return http


if __name__ == '__main__':
    with server() as http:
        print('Keep this window open while editing.', http.origin)
        webbrowser.open(http.origin)
        http.serve_forever()
