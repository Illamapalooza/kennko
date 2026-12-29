"""Use the private Kennko artwork snapshot only inside the controlled rehearsal."""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

def dress(page,seat):
    folder=Path(os.environ['KENNKO_FACES'])
    names=json.loads((folder/'names.json').read_text())
    ids={name.casefold():i for i,name in enumerate(names)}
    frames=json.loads((folder/'frames.json').read_text())
    deck=frames['seats'][['Blue','Amber','Jade','Violet','Rose','Slate'].index(seat)]
    tokens=json.loads((folder/'tokens.json').read_text())
    def art(route):
        key=parse_qs(urlsplit(route.request.url).query).get('key',[''])[0]
        name=key[2:].split('|')[0] if key.startswith('c:') else ''
        number=ids.get(name.casefold(),'back')
        path=folder/'back.svg'
        if key.startswith('t:'):
            value='_'+re.sub('[^a-z0-9]+','_',key[2:].casefold())+'_'
            slug=next((t for t in tokens if t!='token' and '_'+t+'_' in value),'token')
            path=folder/f'token-{slug}.svg'
        preferred=frames['plan'].get(str(number))
        if preferred is not None:
            path=folder/f'{deck}-{number}.svg'
            if not path.exists() or names[number] not in frames['lists'][frames['seats'].index(deck)]:
                path=folder/f'{preferred}-{number}.svg'
        route.fulfill(path=path,content_type='image/svg+xml')
    page.route(re.compile(r'/img\?'),art)
    page.route(re.compile(r'/sleeve[?]'),lambda route:route.fulfill(path=folder/'back.svg',content_type='image/svg+xml'))
    page.add_init_script("""document.addEventListener('DOMContentLoaded',()=>{
      const style=document.createElement('style')
      style.textContent=`
      body #match {background-color:#e6efff!important;background-image:linear-gradient(#0055ff0a 1px,transparent 1px),linear-gradient(90deg,#0055ff0a 1px,transparent 1px)!important;background-size:26px 26px!important}
      #match .battlefield{background:transparent!important}
      #match .player .life{color:white!important;text-shadow:none!important}
      #match .player .who {color:#0d1b3d!important;text-shadow:0 1px white!important}
      #match .player {background:#fffffff2!important;border-radius:14px}
      #match .player .hand-count {color:#0055ff!important}
      #match .seat-tab{background:#26446e!important}
      #match .seat-tab.on{background:#0055ff!important}
      #match .board-fade{opacity:0}
      #match .battlefield:before {content:'kennko   /   TABLETOP';position:absolute;inset:45% 0 auto;text-align:center;color:#0055ff20;font-weight:bold;font-size:25px;pointer-events:none}
      `
      document.head.appendChild(style)
    })""")
