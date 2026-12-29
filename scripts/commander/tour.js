const {art,leaders}=DEMO_ASSETS
for(const entry of Object.values(art))for(const k of ['face','symbol'])if(entry[k])entry[k]=URL.createObjectURL(new Blob([Uint8Array.from(atob(entry[k].split(',')[1]),c=>c.charCodeAt(0))],{type:'image/svg+xml'}))
const players=['Blue','Amber','Jade','Violet','Rose','Slate']
function examples(){
 const seats=players.map((name,i)=>({name,life:40,command:i!==5,leader:art[i+leaders[i]].face,commander:{name:leaders[i],...art[i+leaders[i]]},field:[],grave:0,library:89,hand:6,exile:0}))
 const board={format:'Commander',seats,turn:'T15',active:'Jade',phase:'Main 1',events:[],stack:[],spells:[]}
 const steps=[]
 let id=0
 function add(i,name,stats='',token=false){
  const c={name,id:String(++id),flags:[],stats,token,...art[i+name]}
  seats[i].field.push(c)
  return c
 }
 const lands=[['Forest','Forest','Forest'],['Plains','Island','Plains'],['Swamp','Island'],['Mountain','Swamp'],['Forest','Mountain','Forest'],['Forest','Plains']]
 lands.forEach((list,i)=>list.forEach(n=>add(i,n)))
 const mage=add(0,'Llanowar Visionary','2/2')
 add(5,'Sol Ring')
 const em=add(5,leaders[5],'2/2')
 function beat(label,story){
  steps.push({label,story,board:structuredClone(board)})
  board.spells=[]
 }
 function cast(i,name,targets='',detail=''){
  board.spells=[{...art[i+name],owner:players[i],name,targets,detail,ability:!!detail,id:++id}]
  if(!detail)seats[i].hand--
 }
 function turn(n,i){
  board.active=players[i];board.turn='T'+n
  seats[i].field.forEach(c=>c.flags=[])
 }
 const tap=(i,n)=>seats[i].field.slice(0,n).forEach(c=>c.flags=['tapped'])
 tap(2,2);cast(2,'Mire Triton')
 beat('Creature spell','Jade taps two lands to cast Mire Triton. Click the spell or any card to read it.')
 add(2,'Mire Triton','2/1')
 cast(2,'Mire Triton','','Mill two cards and gain 2 life.')
 beat('Triggered ability','Mire Triton enters. Its ability goes on the stack automatically.')
 seats[2].grave+=2;seats[2].library-=2;seats[2].life+=2
 beat('Life gain','Jade moves two cards to the graveyard and goes from 40 to 42 life.')
 turn(16,3);tap(3,2);cast(3,'Abrade','Mire Triton')
 beat('Targeted spell','Violet chooses the damage mode of Abrade and aims at Mire Triton.')
 board.events=[{kind:'damage',source:'Abrade',target:'Mire Triton',amount:3}]
 seats[2].field.pop();seats[2].grave++;seats[3].grave++
 beat('Damage','Abrade deals 3 damage. The 2/1 creature dies. Jade keeps the life gained earlier.')
 turn(17,4);tap(4,3);cast(4,'Beast Within','Sol Ring')
 beat('Removal','Rose targets Slate’s Sol Ring. Its controller will get a creature in return.')
 seats[5].field.splice(2,1);seats[5].grave++;seats[4].grave++;add(5,'Beast','3/3',true)
 beat('Token','Slate loses Sol Ring and gains a 3/3 Beast.')
 turn(18,5);board.phase='Attackers';em.flags=['tapped','attacking']
 board.events=[{kind:'attack',owner:'Slate',source:em.name,target:'Blue'}]
 cast(5,em.name,'','Create a 1/1 white Soldier creature token with lifelink.')
 beat('Tap trigger','Slate attacks Blue. Tapping Emmara triggers her Soldier ability.')
 add(5,'Soldier','1/1',true)
 beat('Reinforcement','The new Soldier stays back. Only Emmara is attacking.')
 board.phase='Blockers';mage.flags=['blocking'];board.events.push({kind:'block',owner:'Blue',source:mage.name,target:em.name})
 beat('Block','Blue blocks Emmara with Llanowar Visionary. Both creatures are 2/2.')
 tap(0,1);cast(0,'Giant Growth','Llanowar Visionary')
 beat('Combat trick','Before damage, Blue casts Giant Growth on the blocker.')
 mage.stats='5/5'
 beat('Power boost','The Visionary gets +3/+3 until the end of the turn.')
 board.phase='Damage';board.events.push({kind:'damage',source:mage.name,target:em.name,amount:5},{kind:'damage',source:em.name,target:mage.name,amount:2})
 seats[5].field.splice(2,1);seats[5].command=true;mage.damage=2;mage.flags=[]
 beat('Combat damage','Emmara returns to the command zone. The 5/5 Visionary survives with 2 damage.')
 turn(20,1);board.phase='Main 1';board.events=[];mage.stats='2/2';mage.damage=0
 tap(1,3);cast(1,'Hanged Executioner')
 beat('Flying','On a later turn, Amber casts Hanged Executioner.')
 add(1,'Hanged Executioner','1/1');cast(1,'Hanged Executioner','','Create a 1/1 white Spirit creature token with flying.')
 beat('Triggered ability','The flyer enters and brings a friend.')
 add(1,'Spirit','1/1',true)
 beat('Spirit token','Amber now has two 1/1 flyers. Select either one for a closer look.')
 return steps
}
const steps=examples()
let cursor=0,playing=!reduced.matches
$('title').textContent='Six seats · Scripted rehearsal'
$('phase').insertAdjacentHTML('beforebegin','<section id="story"><b></b><span></span><small></small></section>')
function jump(i,auto=false){
 clearTimeout(timer)
 if(!auto)playing=false
 cursor=(i+steps.length)%steps.length
 if(!auto||!cursor)paintBattle(null)
 const {label,story,board}=steps[cursor]
 data={board};renderKey='';render()
 $('title').textContent='Six seats · Scripted rehearsal'
 $('actions').innerHTML='<button id="again">Restart</button><button id="back">←</button><button id="pause">'+(playing?'Pause':'Play')+'</button><button id="forward">→</button>'
 $('story').innerHTML='<b>'+esc(label)+'</b><span>'+esc(story)+'</span><small>'+(cursor+1)+' / '+steps.length+'</small>'
 $('again').onclick=()=>{playing=true;jump(0,true)}
 $('back').onclick=()=>jump(cursor-1)
 $('forward').onclick=()=>jump(cursor+1)
 $('pause').onclick=()=>{playing=!playing;clearTimeout(timer);$('pause').textContent=playing?'Pause':'Play';if(playing)jump(cursor+1,true)}
 if(playing)timer=setTimeout(()=>jump(cursor+1,true),3300)
}
$('details').addEventListener('close',()=>{if(playing)jump(cursor+1,true)})
document.addEventListener('click',()=>{if($('details').open)clearTimeout(timer)})
jump(0,true)
