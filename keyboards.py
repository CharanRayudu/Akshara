"""Generate offline base, Shift and Right Alt maps from Keyman Basic keyboards."""
from concurrent.futures import ThreadPoolExecutor
import json
import re
from pathlib import Path
import requests

base='https://raw.githubusercontent.com/keymanapp/keyboards/master/release/basic/'
names=dict(tel='Telugu',kan='Kannada',tam='Tamil',mal='Malayalam',dev='Devanagari',ben='Bengali',
           guj='Gujarati',pun='Punjabi',ori='Odia',asa='Assamese',mar='Marathi')
punct={'BKQUOTE':'\x60','HYPHEN':'-','EQUAL':'=','LBRKT':'[','RBRKT':']','BKSLASH':'\\',
       'COLON':';','QUOTE':"'",'COMMA':',','PERIOD':'.','SLASH':'/'}

def layout(code):
    name='basic_kbdin'+code
    res=requests.get(base+name+'/source/'+name+'.kmn',timeout=30)
    res.raise_for_status()
    src=res.content.decode('utf-8-sig')
    keys={}
    for mod,key,value in re.findall(r'^\+ \[((?:SHIFT |RALT )*)K_(\w+)\] > (.+)',src,re.M):
        k=punct.get(key,key.lower())
        if len(k)!=1:continue
        if re.fullmatch(r'(?:U\+[0-9a-fA-F]+\s*)+',value):
            keys[mod+k]=''.join(chr(int(c[2:],16)) for c in value.split())
        elif re.fullmatch(r"'.+'",value):
            keys[mod+k]=value[1:-1]
    print(name,len(keys),ascii(keys.get('k')),set(re.findall(r'K_(\w+)\]',src))-set(punct)-set('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'))
    return code,keys
if __name__=='__main__':
    license_file=requests.get(base+'basic_kbdintel/LICENSE.md')
    license_file.raise_for_status()
    Path('Keyman-LICENSE.md').write_bytes(license_file.content)
    with ThreadPoolExecutor(max_workers=6) as pool:
        layouts=dict(pool.map(layout,names))
    Path('layouts.js').write_text('const layouts='+json.dumps(layouts,indent=1)+'\nconst languages='+json.dumps(names)+'\n')
