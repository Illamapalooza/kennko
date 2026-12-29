import {randomUUID} from 'node:crypto'
export const names=['Blue','Amber','Jade','Violet','Rose','Slate']
const zones={hand:'Hand',field:'Battlefield',grave:'Graveyard',exile:'Exile',command:'Command zone',deck:'Library',stack:'Stack'}
const green=`Llanowar Elves|Elvish Mystic|Fyndhorn Elves|Arbor Elf|Sakura-Tribe Elder|Wood Elves|Farhaven Elf|Cultivate|Kodama's Reach|Rampant Growth|Nature's Lore|Explosive Vegetation|Sol Ring|Arcane Signet|Mind Stone|Harmonize|Garruk's Uprising|Elemental Bond|Colossal Majesty|Beast Whisperer|Shamanic Revelation|Return of the Wildspeaker|Hunter's Insight|Soul of the Harvest|Reclamation Sage|Acidic Slime|Beast Within|Krosan Grip|Return to Nature|Rabid Bite|Prey Upon|Ram Through|Overrun|End-Raze Forerunners|Thunderfoot Baloth|Giant Growth|Snakeskin Veil|Tamiyo's Safekeeping|Rancor|Blanchwood Armor|Leatherback Baloth|Garruk's Companion|Kalonian Tusker|Steel Leaf Champion|Lovestruck Beast|Rhonas's Stalwart|Tireless Provisioner|Llanowar Visionary|Elvish Visionary|Eternal Witness|Timeless Witness|Thragtusk|Ravenous Baloth|Obstinate Baloth|Terastodon|Pelakka Wurm|Colossal Dreadmaw|Gigantosaurus|Carnage Tyrant|Kogla, the Titan Ape|Duskdale Wurm|Brambleweft Behemoth|Ghalta, Primal Hunger|Impervious Greatwurm|Aggressive Mammoth|Thorn Mammoth|Rampaging Baloths|Baloth Woodcrasher`.split('|')
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function starter(){return ['Goreclaw, Terror of Qal Sisma',...green.slice(0,40),...shuffle(green.slice(40)).slice(0,21),...Array(38).fill('Forest')]}
function card(name,id){return {name,id:randomUUID(),tap:false,n:0}}
function player(list,p){
 const cards=list.map((n,i)=>card(n,p+'-'+i)),command=cards.splice(0,1)
 shuffle(cards)
 return {list,command,hand:cards.splice(0,7),deck:cards,grave:[],exile:[],field:[],stack:[],life:40,damage:0,poison:0,mana:0,casts:0}
}
function fresh(lists=Array.from({length:6},starter)){
 if(!Array.isArray(lists)||lists.length<2||lists.length>6)throw Error('Choose 2 to 6 players.')
 return {people:lists.map(player),turn:1,active:0,privacy:lists.length>2,log:['Opening hands dealt · Each player can import a list.']}
}
function decklist(raw){
 const list=[]
 for(const line of raw.split(/\r?\n/)){
  const t=line.trim()
  if(!t||t.startsWith('//')||t.startsWith('#')||/^(deck|commander|mainboard):?$/i.test(t))continue
  const [,qty,title]=t.match(/^(?:(\d+)x?\s+)?(.+)$/i)
  const count=Number(qty||1),name=title.replace(/\s+\([A-Z0-9]+\)\s+\S+.*$/i,'').trim()
  if(count<1||count>100||!name||name.length>120||list.length+count>100)throw Error('Check card quantities and names. Use 100 cards total.')
  list.push(...Array(count).fill(name))
 }
 if(list.length!==100)throw Error('Found '+list.length+' cards. Include one commander followed by 99 cards.')
 return list
}

export {zones,fresh,decklist}
const counters=['life','mana','poison','casts']
const check=(valid,text='Invalid action')=>{if(!valid)throw Error(text)}
function advance(g){
 for(let i=0;i<g.people.length;i++){
  g.active=(g.active+1)%g.people.length
  if(!g.people[g.active].out)break
 }
 g.turn++
}
export function start(n=6,lists=[]){
 check(Number.isInteger(n)&&n>=2&&n<=6)
 const g=fresh(Array.from({length:n},(_,i)=>lists[i]||starter()))
 for(const u of g.people)u.sources=Array(n).fill(0)
 g.seq=0
 return g
}
// Always build a new public projection. No deck list, library order or private hand leaves its seat.
export function view(g,seat=-1){
 return {active:g.active,turn:g.turn,log:g.log,people:g.people.map((u,i)=>{
  const {life,mana,poison,casts,damage,sources,field,command,exile,grave,stack,out}=u
  const pub={life,mana,poison,casts,damage,sources,field,command,exile,grave,stack,out,handSize:u.hand.length,librarySize:u.deck.length}
  return i===seat?{...pub,hand:u.hand,deck:u.deck,list:u.list}:pub
 })}
}
export function act(g,seat,m){
 const u=g.people[seat], n=g.people.length
 check(u&&Number.isInteger(seat),'Seat unavailable')
 const {action,id,from,to,delta,key}=m
 const adjust=(v,min=0)=>{check([1,-1].includes(delta));return Math.max(min,Math.min(999,v+delta))}
 let note
 if(action==='effect'){
  const {hit,guard,heal,draw,target}=m
  check(Number.isInteger(target)&&g.people[target]&&!g.people[target].out&&!u.out)
  check([hit,guard,heal,draw].every(v=>Number.isInteger(v)&&v>=0&&v<=99)&&draw<=u.deck.length)
  const source=u.field.find(c=>c.id===m.id)
  check(source&&!source.tap,'Choose an untapped source on your field')
  const amount=Math.max(0,hit-guard),v=g.people[target]
  source.tap=true
  v.life-=amount;u.life+=heal
  u.hand.push(...u.deck.splice(0,draw))
  note=source.name+' → '+names[target]+' −'+amount+' HP · heal '+heal+' · draw '+draw
 }else if(action==='pass'){
  check(g.active===seat,'Only the active seat can pass')
  advance(g);note='Passed to '+names[g.active]
 }else if(action==='out'){
  check(u.out||g.people.filter(x=>!x.out).length>1,'Keep one player active')
  u.out=!u.out
  if(u.out&&g.active===seat)advance(g)
  note=u.out?'Left turn order':'Back in turn order'
 }else if(action==='draw'){
  check(u.deck.length,'Library empty')
  u.hand.push(u.deck.shift());note='Drew one card'
 }else if(action==='redraw'){
  u.deck.push(...u.hand);shuffle(u.deck);u.hand=u.deck.splice(0,7);note='Redrew hand'
 }else if(action==='shuffle'){
  shuffle(u.deck);note='Shuffled library'
 }else if(action==='untap'){
  u.field.forEach(c=>c.tap=false);note='Untapped all'
 }else if(action==='import'){
  check(typeof m.text==='string'&&m.text.length<20000)
  const list=decklist(m.text)
  g.people[seat]={...player(list,seat),sources:Array(n).fill(0),out:u.out}
  note='Loaded '+list[0]
 }else if(action==='token'){
  check(typeof m.text==='string'&&m.text.trim()&&m.text.length<=60)
  check(Object.keys(zones).flatMap(k=>u[k]).length<200,'Too many tokens')
  u.field.push({...card(m.text.trim()),token:true});note='Created '+m.text.trim()
 }else if(action==='counter'){
  check(counters.includes(key))
  u[key]=adjust(u[key],key==='life'?-999:0)
  note=key+' → '+u[key]
 }else if(action==='damage'){
  check(Number.isInteger(m.source)&&m.source>=0&&m.source<n&&m.source!==seat)
  u.sources[m.source]=adjust(u.sources[m.source]);u.damage=u.sources.reduce((a,b)=>a+b)
  note='Commander damage from '+names[m.source]+' → '+u.sources[m.source]
 }else if(['marker','tap'].includes(action)){
  const c=u.field.find(c=>c.id===id);check(c,'Choose a card on your battlefield')
  if(action==='tap'){c.tap=!c.tap;note=(c.tap?'Tapped ':'Untapped ')+c.name}
  else{c.n=adjust(c.n);note=c.name+' · '+c.n+' counters'}
 }else if(action==='move'){
  check(Object.hasOwn(zones,from)&&(Object.hasOwn(zones,to)||['remove','bottom'].includes(to)))
  const pos=u[from].findIndex(c=>c.id===id);check(pos>=0,'Card no longer in this zone')
  const c=u[from][pos];check(to!=='remove'||c.token)
  u[from].splice(pos,1);c.tap=false;c.n=0
  if(to==='deck')u.deck.unshift(c)
  else if(to==='bottom')u.deck.push(c)
  else if(to!=='remove'){if(to==='stack')c.seq=++g.seq;u[to].push(c)}
  const hidden=['deck','hand'].includes(from)&&['deck','hand','bottom'].includes(to)
  note=hidden?'Moved a private card':c.name+' → '+(zones[to]|| (to==='bottom'?'Library bottom':'Removed'))
 }else throw Error('Unknown action')
 g.log.unshift(names[seat]+' · '+note);g.log.length=Math.min(30,g.log.length)
}

export const references=['Goreclaw, Terror of Qal Sisma','Forest',...green]
