// Evaluated in one private Forge tab. Never add these controls to public.js.
request=>{
 const all=s=>[...document.querySelectorAll(s)]
 const text=(el,q)=>el?.querySelector(q)?.textContent.trim()||''
 const shown=el=>el?.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'
 let prompt=text(document,'#prompt .message')
 const controls=[],nodes=[]
 const add=(el,kind,label,props={})=>{
  if(!shown(el)||!label)return
  controls.push({kind,label,disabled:!!el.disabled,...props})
  nodes.push(el)
 }
 // Forge draws some questions outside .dialog: revealed cards (also when folded away), ability menus and optional costs.
 // Miss one and both phones say "Waiting for", with nothing to press.
 const dialog=all('#dialog-layer .dialog,#dialog-layer .reveal-panel,#dialog-layer .minimised .zone-bar,#dialog-layer .card-menu').filter(shown).at(-1)
 const reveal=!!dialog?.matches('.reveal-panel')
 const zone=all('#zones .zone-ask').find(shown)
 const modal=dialog||zone
 if(dialog){
  const heading=text(dialog,'h3')||text(dialog,'.zone-who')||text(dialog,'b')
  const body=text(dialog,'p')
  const count=dialog.querySelector('.number-step input')?.value
  const cards=reveal?[...dialog.querySelectorAll('.cards .card')].map(c=>/^c:/.test(c.dataset.face||'')?c.dataset.face.slice(2).split('|')[0]:c.getAttribute('aria-label')||c.querySelector('img')?.alt||'').filter(Boolean).join(', '):''
  prompt=[heading,body,cards,count&&'Selected '+count].filter(Boolean).join(' · ')||'Choose an option'
  for(const el of dialog.querySelectorAll('button:not(.zone-fold),[role="button"]:not(button),.card[tabindex="0"],label.card-menu-item')){
   if(!shown(el)||el.closest('.dialog-head')||reveal&&el.closest('.cards'))continue
   const copy=el.cloneNode(true)
   for(const key of copy.querySelectorAll('kbd'))key.remove()
   const label=(copy.textContent.trim()||el.getAttribute('aria-label')||el.title||el.querySelector('img')?.alt||'').slice(0,450)
   const picked=el.matches('.picked,.selected,[aria-pressed="true"]')||!!el.querySelector('input:checked')
   add(el,'option',label,{picked,primary:el.classList.contains('primary')})
  }
 }else if(zone){
  prompt=text(zone,'.ask-text')||prompt
  for(const el of all('#zones .zone-answer'))add(el,'option',text(el,'.label'),{primary:true})
 }
 for(const el of all('#coin-toss.asking .first-seat'))add(el,'first',text(el,'.reveal-name'))
 const coin=!!document.querySelector('#coin-toss.asking')
 const opening=document.querySelector('#opening:not(.closing)')
 const buttons=coin?'#coin-toss .first-answers button':opening?'#opening .first-answers button':'#prompt .buttons button'
 if(!modal)for(const el of all(buttons)){
  add(el,el.classList.contains('ok')?'ok':'cancel',text(el,'.label')||el.firstChild?.textContent.trim())
 }
 if(!coin&&!modal){
  for(const el of all('#prompt .choose-player'))add(el,'target',text(el,'span'))
  for(const el of all('.seat .avatar.selectable'))add(el,'target',text(el.closest('.player'),'.who'))
  for(const el of all('#stack .stack-item:not(.awaiting)')){
   const name=text(el,'.frame')||'Ability'
   add(el,'stack',name,{owner:text(el,'.who'),detail:text(el,'.desc').slice(0,250),targets:text(el,'.targets')})
  }
  for(const el of all('#seat-tabs .seat-tab:not(.out)'))add(el,'opponent',text(el,'.who'),{life:text(el,'.life'),current:el.classList.contains('on')})
  for(const el of all('#me .mana-chip'))add(el,'mana',el.querySelector('img')?.alt,{amount:Number(text(el,'.amount'))})
 }
 if(!coin&&!dialog){
  for(const el of all(zone?'#zones .card[data-key]':'#hand .card[data-key],.seat .battlefield .card[data-key]')){
   if(!shown(el)||el.matches('.face-down,.facedown,[data-face-down="true"]'))continue
   const own=el.closest('#me')||el.closest('#hand'),hand=el.closest('#hand')
   const face=el.dataset.face||''
   const token=face.startsWith('t:')
   if(!face.startsWith('c:')&&!token)continue
   const kind=zone?'zone':hand?el.classList.contains('elsewhere')?'extra':'hand':own?'field':'enemy'
   const name=token?text(el,'.frame .name'):face.slice(2).split('|')[0]
   add(el,kind,name,{key:el.dataset.key,token,stats:text(el,'.pt'),owner:text(el.closest('.seat'),'.player .who'),
    flags:['playable','selectable','tapped','attacking','blocking'].filter(f=>el.classList.contains(f))})
  }
 }
 const state={priority:!!document.querySelector("#prompt.priority"),prompt,controls,modal:!!modal,turn:text(document,'.owner .turn'),phase:text(document,'.phase.current .label'),stack:all('.pile .stack-item:not(.awaiting)').map(el=>el.dataset.key)}
 // The index only has meaning for this precise visible list and decision.
 if(request){
  const el=nodes[request.index]
  if(!el||el.disabled||JSON.stringify(state)!==request.state)return null
  // Modal lists can extend below the visible part of the Forge window.
  if(controls[request.index].kind==='option'||controls[request.index].kind==='zone')el.scrollIntoView({block:'nearest'})
  const r=el.getBoundingClientRect()
  for(const v of [.45,.22,.62,.12])for(const u of [.5,.3,.14,.7]){
   const x=r.x+u*r.width,y=r.y+v*r.height
   if(el.contains(document.elementFromPoint(x,y)))return {x,y}
  }
  return null
 }
 return JSON.stringify(state)
}
