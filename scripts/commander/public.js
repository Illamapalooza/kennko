() => {
 const text=(node,q)=>node.querySelector(q)?.textContent.trim()||''
 const num=(node,q)=>parseInt(text(node,q),10)||0
 const mine=text(document,'#me .player .name .who')
 const seats=[...document.querySelectorAll('#match .seat')].map(el=>{
  const count=zone=>num(el,'.zone-tile[data-zone="'+zone+'"] .zone-count')
  return {name:text(el,'.player .name .who'),life:num(el,'.player .life'),
    hand:num(el,'.player .hand-count'),library:count('Library'),grave:count('Graveyard'),exile:count('Exile'),
    command:!!el.querySelector('.zone-tile[data-zone="Command"] img[data-key]'),
    field:[...el.querySelectorAll('.battlefield .card')].map(c=>{
      const face=c.getAttribute('data-face')||''
      const token=face.startsWith('t:')
      const shown=(token||face.startsWith('c:'))&&!c.matches('.face-down,.facedown,[data-face-down="true"]')
      const flags=['tapped','attacking','blocking','blocked'].filter(k=>c.classList.contains(k))
      return {id:c.dataset.key||'',token:shown&&token,name:shown?text(c,'.frame .name')||'Permanent':'Face down',flags,
        stats:shown?text(c,'.pt'):'',damage:Number(c.dataset.damage)||0}
    })}
 })
 if(!mine||seats.length<2)return null
 const active=text(document,'.owner b')
 // Only forward public combat events. Never send raw logs or private messages.
 const events=[]
 const log=[...document.querySelectorAll('#log .log-entry')].slice(-80)
 for(const line of log){
  const msg=line.textContent.trim()
  if(/^Turn [0-9]+/.test(msg))events.length=0
  const action=msg.match(/^(Blue|Amber|Jade|Violet|Rose|Slate) assigned (.+?) \((\d+)\) to (attack|block) (.+?)(?: \((\d+)\))?\.?$/)
  if(action){
   const [,owner,source,from,kind,target,to]=action
   events.push({owner,source,from,kind,target,to})
  }
  const hit=msg.match(/^(.+?) \((\d+)\) deals? (\d+) (?:combat )?damage(?: \([^)]*\))? to (.+?)(?: \((\d+)\))?\.?$/)
  if(hit){
   const [,source,from,amount,target,to]=hit
   events.push({kind:'damage',source,from,amount:Number(amount),target,to})
  }
 }
 const spells=[...document.querySelectorAll('.pile .stack-item:not(.awaiting)')].map(e=>({
  id:e.dataset.key,name:text(e,'.frame')||'Ability',owner:text(e,'.who'),ability:e.dataset.ability==='1',
  detail:text(e,'.desc').slice(0,320),targets:text(e,'.targets').replace(/^→\s*/,'')
 }))
 return {seats,events,spells,active:active==='Your turn'?mine:active,turn:text(document,'.owner .turn'),
   phase:text(document,'.phase.current .label'),
   stack:spells.map(s=>s.name)}
}
