import {tour} from './tour.mjs'
import {catalog} from './atelier.mjs'
import {tokenId} from './tokens.mjs'
import {tips,landMana,manaIcons,borders} from './design.mjs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {names} from './rules.mjs'
const asset=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const page=asset('./studio.html').replace('/*HAS_TOUR*/false','true').replace('/*BATTLE_CSS*/',()=>asset('./battle.css')).replace('/*BATTLE_JS*/',()=>asset('./battle.js'))
export function validInput(m,n){
 if(!Number.isInteger(m.seat)||m.seat>=n||m.seat<(m.kind==='focus'?-1:0))return false
 const point=(x,y)=>Number.isFinite(x)&&x>=0&&x<1280&&Number.isFinite(y)&&y>=0&&y<800
 switch(m.kind){
  case 'native':return Number.isSafeInteger(m.rev)&&m.rev>0&&Number.isInteger(m.index)&&m.index>=0&&m.index<2048
  case 'pick':return typeof m.key==='string'&&/^\d{1,12}$/.test(m.key)
  case 'focus':return true
  case 'key':return ['Space','Escape','Enter','Backspace','ArrowUp','ArrowDown','Tab'].includes(m.key)
  case 'text':return typeof m.text==='string'&&m.text.length<=100
  case 'wheel':return point(m.x,m.y)&&Number.isFinite(m.dy)&&Math.abs(m.dy)<=1500
  case 'drag':return point(m.x,m.y)&&point(m.ex,m.ey)
  case 'left':case 'right':case 'hover':return point(m.x,m.y)
  default:return false
 }
}
export function studio(root,hooks={}){
 const desk=root+'/studio'
 let watch='/watch/'+randomUUID()
 const art=new Map()
 let round=0
 let outcome=null,panels=[],hands=[],labels=[],proc,board=null,status='Ready',frames=[],prompts=[],serial=[],failed=false
 const stop=(keepSeats=false)=>{
  hooks.end?.(keepSeats)
  const old=proc
  proc=null
  if(old){
   old.stdin.end()
   const timeout=setTimeout(()=>old.kill(),6000)
   timeout.unref()
   old.once('close',()=>clearTimeout(timeout))
  }
  art.clear();outcome=null;panels=[];hands=[];labels=[];frames=[];prompts=[];serial=[];board=null;status='Ready';failed=false
 }
 return {stop,get watch(){return watch},rotateWatch(){if(!proc)watch='/watch/'+randomUUID()},seats:()=>board?.seats.map(s=>s.name)||[],
  controller:i=>board?.seats[i]?{knownTurn:board.seats.some(s=>s.name===board.active),stackBusy:!!(board.stack?.length||board.spells?.length),result:outcome,stats:hooks.stats?.(i),hand:hands[i]||[],...panels[i],life:board.seats[i].life,active:board.active,turn:board.turn,phase:board.phase,
   avatars:board.seats.map(s=>({name:s.name,face:art.get(s.leader)})),frame:frames[i],label:labels[i],serial:serial[i],prompt:prompts[i]}:null,
  active:()=>!!proc||!!hooks.launching?.(),finished:()=>!!outcome,
  start(url,count,snapshot,players,profiles=[],human=-1){
   if(proc)stop()
   else {failed=false;status='Ready'}
   round++
  labels=profiles
   const ids=new Map(JSON.parse(readFileSync(join(snapshot,'names.json'))).map((n,i)=>[n,i]))
   const lands=new Set(JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url))).cards.filter(c=>c.type==='Land').map(c=>c.name))
   const intro=players[0].format==="constructed"
   const expose=(name,deck)=>{
    const i=ids.get(name)
    if(i===undefined||!players.some(p=>p.list.includes(name)))return null
    const uri=watch+'/face/'+deck+'-'+i
    if(!art.has(uri))art.set(uri,readFileSync(join(snapshot,deck+'-'+i+'.svg')))
    return uri
   }
   status='Opening isolated player windows'
   const child=proc=spawn('python3',['-B',fileURLToPath(new URL('./studio.py',import.meta.url)),...names.slice(0,count)],{stdio:['pipe','pipe','inherit'],env:{...process.env,KENNKO_FACES:snapshot,KENNKO_HUMAN:String(human),KENNKO_MODE:intro?"intro":"commander"}})
   child.stdin.on('error',()=>{})
   child.stdin.write(url+'\n')
   createInterface({input:child.stdout}).on('line',line=>{
    if(child!==proc)return
    let m
    try{m=JSON.parse(line)}catch{return}
    if(m.status&&!outcome)status=m.status
    if(m.result&&!outcome&&(m.result==='draw'||names.slice(0,count).includes(m.result))){
     outcome=m.result
     hooks.complete?.(outcome)
     if(board){board.result=outcome;board.pending=[]}
     status='Finished'
    }
    if('board' in m){
     const pending=board?.pending
     if(outcome&&board)return
     board=m.board
     if(board&&pending)board.pending=pending
     const describe=(c,i)=>{
      const card=catalog.cards[ids.get(c.name)]
      if(!card)return
      const deck=(players[i]?.list.includes(c.name)?players[i]:players.find(p=>p.list.includes(c.name)))?.deck
      if(deck===undefined)return
      c.face=expose(c.name,deck)
      c.guide=tips[c.name]?.join(' ')||card.guide||card.fullType||card.type
     }
     for(const s of board?.spells||[])describe(s,names.indexOf(s.owner))
     for(const [i,seat] of (board?.seats||[]).entries()){
      if(human>=0)seat.computer=i!==human
      board.format=intro?'Intro':'Commander'
      seat.leader=intro?null:expose(players[i].list[0],players[i].deck)
      if(seat.leader){
       seat.commander={name:players[i].list[0]}
       describe(seat.commander,i)
      }
      for(const c of seat.field){
       const deck=(players[i].list.includes(c.name)?players[i]:players.find(p=>p.list.includes(c.name)))?.deck??players[i].deck
       if(c.token){
        const id=tokenId(c.name)
        c.face=watch+'/token/'+id
        if(!art.has(c.face))art.set(c.face,readFileSync(join(snapshot,'token-'+id+'.svg')))
       }else describe(c,i)
       if(lands.has(c.name)&&c.face){
        const code=landMana(c.name,borders[deck])
        c.symbol=watch+'/mana/'+code
        if(!art.has(c.symbol))art.set(c.symbol,Buffer.from(manaIcons(code)))
       }
      }
     }
    }
    if(m.board)hooks.observe?.(board)
    if(m.controls){
     // Private faces never enter the public artwork map or journal.
     const player=players[m.seat]
     const choices=m.controls.map(c=>{
      if(!c.key)return c
      if(c.token)return {...c,file:join(snapshot,'token-'+tokenId(c.label)+'.svg')}
      const id=ids.get(c.label)
      const owner=players[names.indexOf(c.owner)]||player
      const deck=(owner.list.includes(c.label)?owner:players.find(p=>p.list.includes(c.label)))?.deck
      if(id===undefined||deck===undefined)return c
      const card=catalog.cards[id]
      return {...c,guide:tips[c.label]?.join(' ')||card.guide||card.fullType||card.type,type:card.type,mana:card.mana,file:join(snapshot,deck+'-'+id+'.svg')}
     })
     panels[m.seat]={round,rev:m.rev,priority:m.priority,modal:m.modal,choices}
     const pending=panels.flatMap((p,i)=>p?.choices.some(c=>['first','ok','cancel','target','option','zone'].includes(c.kind)&&!c.disabled)&&!/^Waiting for/i.test(i===m.seat?m.prompt:prompts[i]||'')?[names[i]]:[])
     if(board)board.pending=outcome?[]:pending
     hands[m.seat]=(m.hand||[]).map(({key,name})=>{
      const id=ids.get(name)
      const deck=(player.list.includes(name)?player:players.find(p=>p.list.includes(name)))?.deck
      if(id===undefined||deck===undefined)return null
      return {key,name,guide:tips[name]?.join(' ')||catalog.cards[id]?.guide||'',file:join(snapshot,deck+'-'+id+'.svg')}
     }).filter(Boolean)
     prompts[m.seat]=m.prompt
    }
    if(m.frame){
     frames[m.seat]=Buffer.from(m.frame,'base64')
     serial[m.seat]=(serial[m.seat]||0)+1
    }
   })
   const ended=()=>{if(proc===child){stop();failed=true;status='Forge disconnected. Stop and retry.'}}
   child.on('error',ended);child.on('close',ended)
  },
  input(m){
   if(outcome||!proc||!board||!validInput(m,board.seats.length)||proc.stdin.writableNeedDrain)throw Error('Controller unavailable')
   proc.stdin.write(JSON.stringify(m)+'\n')
  },
  get(path,res){
   const privateView=path===desk
   let type='text/html; charset=utf-8',data
   if(art.has(path)){type='image/svg+xml';data=art.get(path)}
   else if(path===desk+'/table')data=asset('./dashboard.html')
   else if(path===desk+'/tour')data=tour()
   else if(privateView||path===watch)data=page.replace('/*PRIVATE*/false',String(privateView))
   else if(path===desk+'/state'||path===watch+'/state'){
    type='application/json'
    data=JSON.stringify({board,status,failed,roomOpen:hooks.roomOpen?.(),...(hooks.publicLobby?.()?{lobby:hooks.publicLobby()}:{}),...(path===desk+'/state'?{serial,prompts,watch,labels,wallPair:hooks.wallPair?.(),active:!!proc,connections:hooks.connections?.()}:{})})
   }else if(path.startsWith(desk+'/frame/')){
    const i=path.slice((desk+'/frame/').length)
    if(!/^[0-5]$/.test(i)||!frames[i])return false
    type='image/jpeg';data=frames[i]
   }else return false
   res.writeHead(200,{'Content-Type':type});res.end(data);return true
  }}
}
