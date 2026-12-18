"""Read local Anu resources and preserve byte-based PageMaker text runs."""
import struct
from pathlib import Path

ANU = Path(__file__).resolve().parent / 'Telugu typing' / 'AnuSM'


def family(path):
    data = path.read_bytes()
    def unpack(fmt, offset):
        return struct.unpack_from('>'+fmt, data, offset)
    tables = {tag: pos for tag, _, pos, _ in
              (unpack('4sIII', 12+i*16) for i in range(unpack('H',4)[0]))}
    base = tables[b'name']
    _, count, start = unpack('3H', base)
    for i in range(count):
        platform, _, _, name, length, offset = unpack('6H', base+6+i*12)
        if platform == 3 and name == 1:
            pos = base + start + offset
            return data[pos:pos+length].decode('utf-16-be')


def read_fonts():
    fonts = {}
    for path in sorted((ANU/'ttf').glob('*')):
        if path.suffix.lower() != '.ttf':
            continue
        try:
            name = family(path)
            if name:
                fonts[name] = path
        except (KeyError, struct.error, UnicodeError, OSError):
            continue
    return fonts


def keyboard(path):
    data = path.read_bytes()
    if len(data)%52:
        raise ValueError('Incomplete key table')
    rules = {}
    # Each record holds ten output codes, then two input keys and a separator.
    # The final plaintext record repeats the last encoded rule.
    for i in range(len(data)//52-1):
        block = data[i*52:(i+1)*52]
        row = bytes((v-65-17*i-j)%256 for j,v in enumerate(block))
        codes = [v for v in struct.unpack_from('<10I',row) if v]
        if any(v>255 for v in codes):
            raise ValueError('Unexpected key record')
        end = 50 if path.name.startswith('hindi') else 42 if row[42]==58 else 43
        rules[row[40:end].split(bytes(1))[0].decode('latin1').rstrip(' ')] = codes
    return rules


def layouts():
    result = {}
    for i,name in enumerate(['doe','apple','modular','roma'],1):
        try:
            result[name] = keyboard(ANU/f'telugu_{i}.key')
        except (OSError, ValueError):
            continue
    for lang,count in [('kannada',4),('tamil',5),('hindi',1)]:
        for i in range(1,count+1):
            name=f'{lang}_{i}'
            try:
                result[name]=keyboard(ANU/(name+'.key'))
            except (OSError,ValueError):
                continue
    return result


FONTS = read_fonts()


def make_frame(box):
    x,y,w,h = box['geometry']
    raw = box['raw']
    runs = []
    offset = 0
    for length,size,bold,italic,underline,rgb,font in box['runs']:
        part = raw[offset:offset+length]
        offset += length
        if not part:
            continue
        if font in FONTS:
            # Anu symbol fonts map their 8-bit character set into the PUA.
            text = ''.join(chr(0xf000+c) if c>32 else chr(c) for c in part)
        else:
            text = part.decode('cp1252','replace')
        runs.append(dict(text=text.replace('\r','\n'),font=font,size=size or 12,
                         bold=bool(bold),italic=bool(italic),underline=bool(underline & 1),
                         color=f'#{rgb:06x}'))
        if underline & 6:
            runs[-1]['script']='super' if underline & 2 else 'sub'
    if offset < len(raw):
        runs.append(dict(text=raw[offset:].decode('cp1252','replace').replace('\r','\n'),
                         font='Arial',size=12,color='#000000'))
    if not runs:
        return
    primary = max(runs,key=lambda r:len(r['text']))
    frame = dict(primary,kind='text',x=x,y=y,w=max(w,1),h=max(h,1),
                 leading=1.14,align=box['align'],imported=True)
    frame.update({k:box[k] for k in ('leftIndent','rightIndent','firstLine') if k in box})
    frame['text'] = ''.join(r['text'] for r in runs)
    if len(box['paragraphs'])>1:
        frame['paragraphs']=box['paragraphs']
    if len(runs)>1:
        frame['runs'] = runs
    if box.get('angle'): frame['angle']=box['angle']
    return frame


def stories(stream):
    pages = []
    for line in stream.splitlines():
        if not line.startswith(b'AK '):
            continue
        _,kind,*args = line.decode('ascii').split()
        if kind == 'page':
            pages.append([])
        elif kind == 'box':
            box = dict(geometry=list(map(float,args[:4])),raw=bytes.fromhex(args[4] if len(args)>4 else ''),
                       runs=[],align='left',paragraphs=[])
            pages[-1].append(box)
        elif kind == 'angle': box['angle']=float(args[0])
        elif kind == 'para':
            align = {'1':'right','2':'center','3':'justify','4':'justify'}.get(args[1],'left')
            if not box['paragraphs']:
                box['align']=align
            indents={k:float(v) for k,v in zip(('firstLine','leftIndent','rightIndent'),args[2:]) if float(v)}
            if not box['paragraphs']: box.update(indents)
            box['paragraphs'].append(dict(length=int(args[0]),align=align,**indents))
        elif kind == 'run':
            name = bytes.fromhex(args[6]).decode('cp1252','replace') if len(args)>6 else 'Arial'
            box['runs'].append((int(args[0]),float(args[1]),*map(int,args[2:6]),name))
    return [[f for box in page if (f:=make_frame(box))] for page in pages]
