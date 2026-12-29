// Kennko's simultaneous table format. Numbers apply to this original roster only.
import {randomUUID,randomInt} from 'node:crypto'
export const roster=[
 ['Kape','Quick paw',0,2,0,0,1,'Gain an extra charge.'],
 ['Mochi','Cozy guard',0,0,5,0,0,'Reflect up to 2 blocked damage.',{reflect:2}],
 ['Biko','Power pounce',2,5,0,0,0,'A heavy hit.'],
 ['Ube','Sweet sip',1,1,0,3,0,'Recover 3 health.'],
 ['Turon','Hot rush',0,4,0,0,0,'Take 1 recoil damage.',{recoil:1}],
 ['Latte','Foam shield',0,0,3,0,1,'Gain an extra charge.'],
 ['Mango','Sour swipe',0,1,0,0,0,'Drain 1 charge after refill.',{drain:1}],
 ['Puto','Soft paw',0,2,2,0,0,'Attack and guard together.'],
 ['Midnight','Moonbeam',1,2,0,0,0,'Ignore the rival’s guard.',{pierce:true}],
 ['Cinnamon','Warm whiskers',1,0,2,2,0,'Recover 2 health.'],
 ['Caramel','Sticky paws',1,3,1,0,0,'Add 1 damage if below 6 health.',{rage:true}],
 ['Coconut','Island breeze',0,1,1,1,0,'Recover 1 health.']
].map(([name,move,cost,hit,block,heal,boost,text,extra],index)=>({name,move,cost,hit,block,heal,boost,text,index,...extra}))
const deck=()=>{const a=Array.from({length:36},(_,i)=>({id:randomUUID(),name:roster[i%12].name,index:i%12}))
 for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}
 return a}
export function arena(n){
 if(!Number.isInteger(n)||n<2||n>6)throw Error('Choose 2 to 6 players')
 return {arena:true,turn:1,log:['Pick one card per seat. Attacks travel to the next active seat.'],people:Array.from({length:n},()=>{
  const d=deck()
  return {life:12,mana:1,deck:d,hand:d.splice(0,4),out:false,lock:null,last:null}
 })}
}
const seats=g=>g.people.flatMap((u,p)=>u.out?[]:[p])
export function arenaView(g,seat){
 const alive=seats(g)
 return {arena:true,turn:g.turn,log:g.log,end:g.end,people:g.people.map((u,i)=>({
  life:u.life,mana:u.mana,out:u.out,last:u.last,ready:u.lock!==null,
  target:u.out||g.end?null:alive[(alive.indexOf(i)+1)%alive.length],handSize:u.hand.length,librarySize:u.deck.length,
  ...(i===seat?{hand:u.hand}:{})
 }))}
}
export function play(g,p,m,names){
 const u=g.people[p]
 if(!u||g.end||u.out||u.lock!==null||m.round!==g.turn)throw Error('This seat cannot play now')
 if(m.action==='rest')u.lock='rest'
 else {
  const card=u.hand.find(c=>c.id===m.id)
  if(m.action!=='pick'||!card||roster[card.index].cost>u.mana)throw Error('Choose an affordable card in your hand')
  u.lock=card.id
 }
 const alive=seats(g)
 if(alive.some(i=>g.people[i].lock===null))return
 const moves=alive.map(i=>{
  const v=g.people[i]
  if(v.lock==='rest')return {name:'Rest',hit:0,heal:0,boost:1,block:1,cost:0}
  const card=v.hand.splice(v.hand.findIndex(c=>c.id===v.lock),1)[0]
  v.hand.push(v.deck.shift())
  return roster[card.index]
 })
 // Calculate against a snapshot so earlier seats cannot affect later attacks.
 const results=alive.map((i,k)=>{
  const striker=moves[k],j=(k+1)%alive.length,defender=moves[j]
  const attack=striker.hit+Number(Boolean(striker.rage&&g.people[i].life<6))
  const blocked=striker.pierce?0:Math.min(attack,defender.block)
  return {hit:attack-blocked,blocked,reflected:Math.min(blocked,defender.reflect||0),target:alive[j]}
 })
 const notes=[]
 alive.forEach((i,k)=>{
  const v=g.people[i],prev=(k+alive.length-1)%alive.length,c=moves[k],incoming=results[prev],own=results[k]
  const before=v.life
  v.life=Math.min(12,Math.max(0,before+c.heal-incoming.hit-own.reflected-(c.recoil||0)))
  v.mana=Math.max(0,Math.min(3,v.mana-c.cost+1+c.boost)-(moves[prev].drain||0))
  v.last={name:c.name,index:c.index,round:g.turn,delta:v.life-before,guard:incoming.blocked,...own}
  v.out=!v.life;v.lock=null
  notes.push(names[i]+' · '+c.name+' → '+names[own.target]+' '+own.hit+' damage · blocked '+incoming.blocked+(own.reflected?' · reflected back '+own.reflected:'')+' · '+v.life+' HP')
 })
 g.log.unshift('Round '+g.turn,...notes)
 const standing=seats(g)
 if(standing.length<=1||g.turn===9){
  const best=Math.max(...g.people.map(x=>x.life))
  const leaders=standing.filter(i=>g.people[i].life===best)
  g.end=leaders.length===1?names[leaders[0]]+' wins!':'Draw'
  g.log.unshift(g.end)
 }else g.turn++
}
