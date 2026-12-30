"""One isolated browser context per local player, with a public-only board feed."""
import os
import base64
from playwright.sync_api import TimeoutError as FrameTimeout
import json
from pathlib import Path
import queue
import sys
import threading
import time
from rehearse import setup, click, sync_playwright

extract = Path(__file__).with_name('public.js').read_text()
finish_result = Path(__file__).with_name('result.js').read_text()
controls = Path(__file__).with_name('controls.js').read_text()
messages = queue.Queue(maxsize=64)

def send(**data):
    print(json.dumps(data, separators=(',', ':')), flush=True)

def read_input():
    for line in sys.stdin:
        messages.put(json.loads(line))
    messages.put(None)

# This runs only inside the corresponding private controller context.
visible_hand = """() => [...document.querySelectorAll('#hand .card[data-key]:not(.elsewhere)')]
 .filter(c=>c.offsetWidth && c.offsetHeight && c.dataset.face?.startsWith('c:') &&
  !c.matches('.face-down,.facedown,[data-face-down="true"]'))
 .map(c=>({key:c.dataset.key,name:c.dataset.face.slice(2).split('|')[0]}))"""

def pick_card(page,key):
    # Resolve the key at tap time so drawing a card never shifts a queued tap.
    point=page.evaluate("""key=>{
     for(const c of document.querySelectorAll('#hand .card[data-key]:not(.elsewhere)')){
      if(c.dataset.key!==key||!c.dataset.face?.startsWith('c:'))continue
      const r=c.getBoundingClientRect()
      for(const v of [.42,.22,.62,.12])for(const u of [.3,.5,.14,.7]){
       const x=r.x+u*r.width,y=r.y+v*r.height
       if(document.elementFromPoint(x,y)?.closest('.card')===c)return {x,y}
      }
     }
    }""",key)
    if point:
        page.mouse.click(point['x'],point['y'],delay=45)
        page.mouse.move(970,135)

def control(page, m):
    kind = m['kind']
    if kind == 'pick':
        pick_card(page,m['key'])
    elif kind == 'key':
        page.keyboard.press(m['key'])
    elif kind == 'wheel':
        page.mouse.move(m['x'], m['y'])
        page.mouse.wheel(0, m['dy'])
    elif kind == 'drag':
        page.mouse.move(m['x'],m['y'])
        page.mouse.down()
        page.mouse.move(m['ex'],m['ey'],steps=6)
        page.mouse.up()
    elif kind=='hover':
        page.mouse.move(m['x'], m['y'])
    elif kind in ('left','right'):
        page.mouse.click(m['x'],m['y'],button=kind,delay=45)
    elif kind=='text':
        page.keyboard.insert_text(m['text'])

def run(browser,url,names):
    threading.Thread(target=read_input,daemon=True).start()
    send(status='Preparing your decks in Forge')
    human=int(os.environ.get('KENNKO_HUMAN','-1'))
    order=list(range(len(names))) if human<0 else [human]+[i for i in range(len(names)) if i!=human]
    forge_names=[names[i] for i in order]
    host=setup(browser,url,forge_names,computers=human>=0)
    controlled=order if human<0 else [human]
    pages=dict(zip(controlled,[ctx.pages[0] for ctx in browser.contexts]))
    if len(pages)!=len(controlled):
        raise RuntimeError('Check the Forge player count')
    send(status='Dealing the opening hands')
    click(host,'Play')
    host.wait_for_selector('#match #me', timeout=25000)
    if os.environ.get('KENNKO_MODE')=='intro':
        host.wait_for_function('''() => {
            const life=document.querySelector('#me .player .life')
            const count=document.querySelector('#me .zone-tile[data-zone="Library"] .zone-count')
            return life?.textContent.trim()==='20' && count?.textContent.trim()==='60'
        }''',timeout=10000)
    for page in pages.values():
        page.mouse.move(970,135)
    public=None
    times=[0]*len(names)
    states=[None]*len(names)
    revisions=[0]*len(names)
    focus=-1
    last=0
    result=None
    while True:
        for _ in range(10):
            try:
                m=messages.get_nowait()
            except queue.Empty:
                break
            if m is None:
                return
            i=m['seat']
            if i not in pages and m['kind']!='focus':
                continue
            if m['kind']=='native':
                if m['rev']==revisions[i] and states[i]:
                    page=pages[i]
                    point=page.evaluate(controls,dict(index=m['index'],state=states[i]))
                    if point:
                        states[i]=None
                        page.mouse.click(point['x'],point['y'],delay=40)
                        page.mouse.move(970,135)
            elif m['kind']=='focus':
                focus=i
            else:
                control(pages[i],m)
            if i>=0:
                times[i]=0
        now=time.monotonic()
        if now-last>.22:
            if not result:
                result=host.evaluate(finish_result,forge_names)
                if result:
                    send(result=result)
            public=host.evaluate(extract)
            if public and len(public['seats'])==len(names):
                public['seats'].sort(key=lambda u:names.index(u['name']) if u['name'] in names else 99)
                send(board=public,status='Live')
            else:
                send(board=None,status='Waiting for Forge')
            last=now
        due={i:now-times[i]-(.16 if i==focus or human>=0 else 1.5) for i in controlled}
        if max(due.values())<0:
            host.wait_for_timeout(40)
            continue
        i=max(due,key=due.get)
        page=pages[i]
        if not page.url.startswith(url.split('?')[0]):
            raise RuntimeError('Left Forge')
        state=page.evaluate(controls,None)
        if state!=states[i]:
            revisions[i]+=1
            states[i]=state
        private=json.loads(state)
        prompt=private['prompt']
        if public and any(u['hand'] for u in public['seats']) and 'coin toss' in prompt:
            prompt=''
        send(seat=i,rev=revisions[i],controls=private['controls'],priority=private['priority'],modal=private['modal'],hand=page.evaluate(visible_hand),prompt=prompt[:450])
        try:
            frame=page.screenshot(type='jpeg',quality=78 if i==focus else 46,timeout=5000)
            send(seat=i,frame=base64.b64encode(frame).decode())
        except FrameTimeout:
            # Keep the previous preview. Native decisions do not require a frame.
            pass
        times[i]=time.monotonic()

if __name__=='__main__':
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='chrome')
            try:
                run(browser,sys.stdin.readline().strip(),sys.argv[1:])
            finally:
                browser.close()
    except Exception as exc:
        send(status='Forge setup or connection failed. Stop the session and retry.',failed=True)
        print(type(exc).__name__,str(exc).split('http')[0][:260],file=sys.stderr)
