// Public board effects are observers only. No effect writes to Forge.
const ink=document.createElement('div')
ink.id='ink'
ink.setAttribute('aria-hidden','true')
document.body.append(ink)
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let prior=null,links=[]
const center=el=>{
 const r=el.getBoundingClientRect()
 return {x:r.left+r.width/2,y:r.top+r.height/2}
}
function transient(kind,p,frames,duration,delay=0){
 const el=document.createElement('div')
 el.className=kind
 Object.assign(el.style,{left:p.x+'px',top:p.y+'px'})
 ink.append(el)
 el.animate(frames,{duration,delay,easing:'ease-out',fill:'both'}).finished.then(()=>el.remove(),()=>el.remove())
 return el
}
function petals(p,heal){
 if(reduced.matches)return
 const palette=heal?['#55b89a','#87b77b','#f3ce73','#c2dfb7']:['#cb5332','#faac69','#f4cb75','#e78876']
 for(let n=0;n<16;n++){
  const a=n*2.4,r=32+12*(n%5),x=Math.sin(a)*r,y=Math.cos(a)*r*.74
  const el=transient('mote',p,[{transform:'scale(.2)',opacity:0},{opacity:1,offset:.2},{transform:'translate('+x+'px,'+(y-(heal?55:0))+'px) rotate('+n*47+'deg)',opacity:0}],1050,n*13)
  Object.assign(el.style,{width:6+n%6+'px',height:5+n%4+'px',background:palette[n%4]})
 }
}
function delta(p,value){
 if(!value||!p)return
 const heal=value>0
 petals(p,heal)
 const el=transient('delta'+(heal?' heal':''),{x:Math.max(5,p.x-30),y:Math.max(44,p.y-15)},reduced.matches?[{opacity:1},{opacity:1}]:[{opacity:0,transform:'scale(.55)'},{opacity:1,transform:'translateY(-18px) scale(1.22)',offset:.22},{opacity:1,transform:'translateY(-29px)',offset:.78},{opacity:0,transform:'translateY(-40px)'}],1750)
 el.textContent=(heal?'+':'−')+Math.abs(value)
}
function emerge(card,el){
 if(!card.face||reduced.matches)return
 const p=center(el),w=Math.min(212,innerWidth*.23),h=w*.56
 const q={x:Math.max(6,Math.min(innerWidth-w,p.x-w/2)),y:Math.max(68,p.y-h*.67)}
 const art=transient('sprout'+(card.token?' token':''),q,[
  {opacity:0,transform:'scale(.22) rotate(-8deg)'},{opacity:1,offset:.28,transform:'translateY(-33px) scale(1.04) rotate(2deg)'},
  {opacity:1,offset:.73,transform:'translateY(-40px)'},{opacity:0,transform:'translateY(-12px) scale(.5)'}],2050)
 Object.assign(art.style,{width:w+'px',height:h+'px'})
 art.append(Object.assign(new Image(),{src:card.face}))
 petals(p,true)
}
function stackLabel(s,i){
 return '<button class="cast '+(s.ability?'ability':'')+'" data-stack="'+i+'">'+(s.face?'<img alt="" src="'+esc(s.face)+'">':'')+'<small>'+esc(s.owner)+' · '+(s.ability?'Ability':'Spell')+'</small> '+esc(s.name)+(s.targets?' → '+esc(s.targets):'')+'</button>'
}
function spellEffects(board,units,players){
 const casts=board.spells||[]
 const marks=[]
 for(const [i,s] of casts.entries()){
  const badge=document.querySelector('[data-stack="'+i+'"]')
  if(!badge)continue
  const color=s.ability?'#158673':'#8153be'
  const key=JSON.stringify([s.id,s.name,s.owner,s.targets,s.ability])
  const source=units.filter(u=>u.owner===s.owner&&u.c.name===s.name)
  const origin=s.ability&&source.length===1?source[0].el:badge
  const mark={key,points:[]}
  marks.push(mark)
  // Forge names targets in the public caption, including names with commas.
  const destinations=new Map(players)
  for(const {c,el} of units)destinations.set(c.name,destinations.has(c.name)?null:el)
  let rest=s.targets||''
  const targets=[]
  while(rest){
   const name=[...destinations.keys()].filter(n=>n&&(rest===n||rest.startsWith(n+', '))).sort((a,b)=>b.length-a.length)[0]
   if(!name){targets.length=0;break}
   const el=destinations.get(name)
   if(el)targets.push(el)
   rest=rest.slice(name.length+2)
  }
  if(!s.targets)targets.push(s.ability?origin:players.get(s.owner))
  for(const el of targets.filter(Boolean)){
   el.style.setProperty('--ink',color)
   el.classList.add('aim')
   mark.points.push(center(el))
   links.push({a:origin===el?badge:origin,b:el,color})
  }
  if(!prior?.marks?.some(m=>m.key===key)&&!reduced.matches){
   for(const p of [center(origin),...mark.points]){
    const ring=transient('wave',{x:p.x-44,y:p.y-44},[{transform:'scale(.3)',opacity:1},{transform:'scale(1.8)',opacity:0}],1350)
    ring.style.borderColor=color
   }
  }
 }
 return marks
}
function paths(){
 ink.querySelector('svg')?.remove()
 const box=document.createElementNS('http://www.w3.org/2000/svg','svg')
 for(const {a,b,guard,color:tint} of links){
  if(!a.isConnected||!b.isConnected)continue
  const p=center(a),q=center(b),dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy)||1
  const bend=Math.min(86,len*.26),cx=(p.x+q.x)/2-dy/len*bend,cy=(p.y+q.y)/2+dx/len*bend
  const angle=Math.atan2(q.y-cy,q.x-cx),x=q.x-24*Math.cos(angle),y=q.y-24*Math.sin(angle)
  const color=tint||(guard?'#2477b4':'#cf502f'),d='M'+p.x+' '+p.y+' Q'+cx+' '+cy+' '+x+' '+y
  box.innerHTML+='<path d="'+d+'" fill="none" stroke="#fff6de" stroke-width="12" opacity=".82"/><path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="7" opacity=".88"/><path class="ink-line" d="'+d+'" fill="none" stroke="#ffeec2" stroke-width="3" stroke-linecap="round"/><path transform="translate('+x+' '+y+') rotate('+angle*180/Math.PI+')" d="M7 0L-14 -11L-10 0L-14 11Z" fill="'+color+'"/>'
  if(tint&&!reduced.matches){
   for(const [r,fill] of [[11,tint],[6,'#ffedbf'],[3,'#fff']])box.innerHTML+='<circle r="'+r+'" fill="'+fill+'" opacity="'+(r===11 ? .48 : 1)+'"><animateMotion dur="1.45s" repeatCount="indefinite" path="'+d+'"/></circle>'
  }
 }
 ink.prepend(box)
}
addEventListener('resize',paths)
addEventListener('scroll',paths,true)
function paintBattle(board){
 links=[]
 if(!board){prior=null;ink.replaceChildren();return}
 const units=[],players=new Map()
 board.seats.forEach((u,i)=>{
  const tile=$('grid').children[i],life=tile.querySelector('strong')
  players.set(u.name,life)
  const old=prior?.seats.find(v=>v.name===u.name)
  if(old)delta(center(life),u.life-old.life)
  const pieces=tile.querySelectorAll('.piece')
  u.field.forEach((c,j)=>{
   const el=pieces[j],key=u.name+'|'+(c.id||j)+'|'+c.name
   units.push({c,el,key,owner:u.name,p:center(el)})
   if(old&&!prior.units.some(x=>x.key===key)&&(c.stats||c.token))emerge(c,el)
  })
 })
 const events=board.events||[]
 const find=(group,name,id,owner,flag)=>{
  const matches=group.filter(u=>u.c.name===name&&(!owner||u.owner===owner)&&(!flag||u.c.flags.includes(flag)))
  return matches.find(u=>id&&u.c.id===id)||(matches.length===1?matches[0]:null)
 }
 const seen=new Set()
 for(const e of [...events].reverse()){
  if(e.kind==='damage')continue
  const guard=e.kind==='block'
  const source=find(units,e.source,e.from,e.owner,guard?'blocking':'attacking')
  const target=guard?find(units,e.target,e.to,null,'attacking')?.el:players.get(e.target)||find(units,e.target,e.to)?.el
  if(!source||!target||seen.has(source.key))continue
  seen.add(source.key)
  links.push({a:source.el,b:target,guard})
 }
 const marks=spellEffects(board,units,players)
 paths()
 if(prior){
  const currentDamage=events.filter(e=>e.kind==='damage')
  const previous=prior.turn===board.turn?prior.damage:0
  for(const e of currentDamage.slice(previous)){
   if(players.has(e.target))continue
   const unit=find(prior.units,e.target,e.to)||find(units,e.target,e.to)
   if(unit)delta(unit.p,-e.amount)
  }
 }
 prior={marks,seats:board.seats,turn:board.turn,units,damage:events.filter(e=>e.kind==='damage').length}
}
