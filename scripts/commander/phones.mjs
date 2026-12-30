import {quietPass} from './guidance.mjs'
import {profileKey} from './results.mjs'
import http from 'node:http'
import {randomUUID,randomInt} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const QR=createRequire(import.meta.url)('qrcode')
const joinPage=readFileSync(new URL('join.html',import.meta.url))
const page=readFileSync(new URL('phone.html',import.meta.url))
export function projectorPath(watch,path){
 if(!watch||!path.startsWith(watch))return false
 const suffix=path.slice(watch.length)
 return suffix===''||suffix==='/state'||/^\/(face|token|mana)\/[a-zA-Z0-9_-]+$/.test(suffix)
}
// A missed heartbeat never frees the seat or changes its credentials.
export function presence(slot,now=Date.now()){
 if(!slot.claim)return 'Available'
 return now-slot.seen<12000?'Online':'Away'
}
export function lobbyView(qr,slots){
 return {qr,seats:slots.map(s=>({name:s.name,state:s.selection?'Ready':s.claim?'Choosing':'Open'}))}
}
// Display markers are public and never authorize a controller. Only the HTTP-only
// returnSeat cookie can reconnect a browser to a reserved seat.
const markerPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export function seatSummary(slots,now=Date.now()){
 return {
  online:slots.filter(s=>presence(s,now)==='Online').length,
  free:slots.filter(s=>!s.claim).length,
  markers:slots.filter(s=>s.claim&&s.marker).map(s=>s.marker)
 }
}
export function computerLineup(human,deck){
 if(!Number.isInteger(human)||human<0||human>=6||!Number.isInteger(deck)||deck<0||deck>=6)throw Error('Choose a Commander seat and deck.')
 const picks=[0,1,2,3,4,5]
 picks[human]=deck
 picks[deck]=human
 return picks
}
export function phones(desk,port,host,library){
 let shared=null,server,slots=[],origin,lobby,locked=false
 let computerSeat=-1,computerError=''
 const canSolo=i=>!!library?.computer&&shared?.commander&&!!lobby&&!locked&&slots.length===6&&!!slots[i]?.claim&&slots.every((s,j)=>j===i||!s.claim)
 const info=()=>slots.map(s=>({url:s.url,qr:s.qr,taken:!!s.claim,name:s.name,connection:presence(s),selection:lobby?s.selection:undefined}))
 const close=()=>{server?.close();server?.closeAllConnections();server=null;computerSeat=-1;computerError='';shared=null;slots=[];lobby=null;locked=false}
 async function invitation(name){
  const path='/seat/'+randomUUID(),url=origin+path
  return {path,url,name,qr:await QR.toDataURL(url,{margin:2,width:300})}
 }
 async function handle(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  if(host&&origin?.startsWith('http://127.0.0.1:'))res.setHeader('Content-Security-Policy','frame-ancestors '+host)
  else res.setHeader('X-Frame-Options','SAMEORIGIN')
  const out=(body,status=200,type='application/json')=>{res.writeHead(status,{'Content-Type':type});res.end(Buffer.isBuffer(body)?body:JSON.stringify(body))}
  try{
   const path=req.url.split('?')[0],i=slots.findIndex(s=>s.path===path),s=slots[i]
   if(req.headers.host!==origin.slice(7))return out({},404)
   if(shared&&req.url==='/pair-wall'){
    if(req.method!=='POST'||req.headers.origin!=='http://localhost')return out({},403)
    res.setHeader('Access-Control-Allow-Origin','http://localhost')
    const room=shared
    let pin=''
    for await(const part of req){pin+=part;if(pin.length>6)return out({},413)}
    if(room!==shared)return out({},404)
    if(Date.now()<room.retryAt)return out({},429)
    if(room.pin!==pin){room.retryAt=Date.now()+2000;return out({},403)}
    shared.paired=true
    return out({watch:desk.watch})
   }
   // Only the paired wall can report availability. No controller or host URLs leave the LAN.
   if(shared?.paired&&req.method==='GET'&&req.url===desk.watch+'/ready'&&req.headers.origin==='http://localhost'){
    res.setHeader('Access-Control-Allow-Origin','http://localhost')
    return out({open:lobby?.mode==='commander'&&!locked,request:shared.request||0,
     ...(shared.commander?{table:{id:shared.id,...seatSummary(slots)}}:{})})
   }
   if(shared?.paired&&req.method==='GET'&&path==='/commander'){
    if(!shared.commander)return out({},404)
    const query=new URL(req.url,origin).searchParams
    const marker=query.get('marker')
    const mode=query.get('computer')==='1'?'#computer':'#table'
    res.writeHead(302,{Location:shared.path+mode+(markerPattern.test(marker)?'-'+marker:'')})
    return res.end()
   }
   if(shared&&req.method==='GET'&&req.url===desk.watch+'?cafe-wall'){
    res.removeHeader('X-Frame-Options')
    res.setHeader('Content-Security-Policy','frame-ancestors http://localhost')
   }
   if(shared&&req.method==='GET'&&projectorPath(desk.watch,path)&&desk.get(path,res))return
   if(shared&&path===shared.path){
    if(req.method==='GET')return out(joinPage,200,'text/html; charset=utf-8')
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return out({},403)
    let body=''
    for await(const part of req){body+=part;if(body.length>128)return out({},413)}
    if(!shared||path!==shared.path)return out({},404)
    const returning=slots.find(slot=>slot.claim&&req.headers.cookie?.split('; ').includes('returnSeat='+slot.claim))
    const {seat,startTable,marker}=JSON.parse(body)
    const badge=typeof marker==='string'&&markerPattern.test(marker)?marker:null
    if(startTable===true&&shared.paired&&shared.commander&&(returning||lobby&&!locked))shared.request=Date.now()
    if(returning){
     if(badge)returning.marker=badge
     return out({path:returning.path})
    }
    if(!lobby||locked)return out({error:'The game has started. Ask the host for an invitation.'},409)
    if(seat===undefined)return out({seats:slots.map(s=>({name:s.name,taken:!!s.claim}))})
    const slot=slots[seat]
    if(!Number.isInteger(seat)||!slot||slot.claim)return out({error:'Seat unavailable. Choose another color.'},409)
    slot.marker=badge
    slot.claim=randomUUID()
    slot.seen=Date.now()
    const attrs='; HttpOnly; SameSite=Strict'
    res.setHeader('Set-Cookie',['seat='+slot.claim+'; Path='+slot.path+attrs,'returnSeat='+slot.claim+'; Path='+shared.path+attrs])
    return out({path:slot.path})
   }
   if(!s)return out({},404)
   if(req.method==='GET'&&req.url===path)return out(page,200,'text/html; charset=utf-8')
   if(computerSeat>=0&&i!==computerSeat)return out({error:'Computer seat'},403)
   const valid=()=>slots[i]===s&&!!s.claim&&req.headers.cookie?.split('; ').includes('seat='+s.claim)
   if(req.method==='GET'&&req.url.startsWith(path+'?collection=')){
    if(!valid()||lobby||!library)return out({},403)
    const card=library.list(i)?.cards.find(c=>c.id===req.url.slice(path.length+12))
    if(!card||!library.face(card.id,res))return out({},404)
    return
   }
   if(req.method==='GET'&&req.url.startsWith(path+'?deck=')){
    if(!valid()||!lobby)return out({},403)
    const k=Number(req.url.slice(path.length+6))
    if(!Number.isInteger(k)||!lobby.options[k])return out({},400)
    return lobby.face(k,res)
   }
   if(req.method==='GET'&&req.url.startsWith(path+'?portrait=')){
    if(!valid()||lobby)return out({},403)
    const face=desk.controller(i)?.avatars?.find(a=>a.name===req.url.slice(path.length+10))?.face
    return face?out(face,200,'image/svg+xml'):out({},404)
   }
   if(req.method==='GET'&&req.url.startsWith(path+'?card=')){
    if(!valid()||lobby)return out({},403)
    const view=desk.controller(i)
    const card=(view?.choices||view?.hand)?.find(c=>c.file&&c.key===req.url.slice(path.length+6))
    if(!card)return out({},404)
    return out(readFileSync(card.file),200,'image/svg+xml')
   }
   if(req.method==='GET'&&req.url.startsWith(path+'?frame=')){
    if(!valid())return out({},403)
    const frame=desk.controller(i)?.frame
    return frame?out(frame,200,'image/jpeg'):out({},404)
   }
   if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return out({},403)
   let raw=''
   for await(const part of req){raw+=part;if(raw.length>1500)return out({},413)}
   const m=JSON.parse(raw)
   if(slots[i]!==s)return out({},403)
   if(m.op==='claim'&&!s.claim){
    if(locked||computerSeat>=0&&i!==computerSeat)return out({error:'Match is starting. Try again shortly.'},409)
    s.claim=randomUUID()
    s.seen=Date.now()
    res.setHeader('Set-Cookie','seat='+s.claim+'; Path='+path+'; HttpOnly; SameSite=Strict')
    return out({ok:true})
   }
   if(!valid())return out({error:'Seat unavailable. Ask the host for a new code.'},403)
   s.seen=Date.now()
   if(m.op==='claim')return out({ok:true})
   if(lobby){
    if(m.op==='poll')return out({name:s.name,waiting:true,solo:!!canSolo(i),computerError,preparingComputer:computerSeat===i,locked,mode:lobby.mode,options:lobby.options,guides:lobby.guides,pick:lobby.picks[i],selection:s.selection})
    if(!['ready','computer'].includes(m.op)||locked)return out({error:'The host is preparing the match.'},409)
    if(m.op==='ready'&&m.cancel){delete s.selection;return out({ok:true})}
    const label=typeof m.label==='string'?m.label.trim():''
    if(!label||label.length>32||!Number.isInteger(m.deck)||!lobby.options[m.deck])return out({error:'Choose a deck and enter your name.'},400)
    if(slots.some(other=>other!==s&&other.selection&&profileKey(other.selection.label)===profileKey(label)))return out({error:'That player name is already in use.'},409)
    if(m.op==='computer'){
     if(!canSolo(i))return out({error:'Computer play requires five unreserved seats.'},409)
     const picks=computerLineup(i,m.deck)
     const labels=slots.map((slot,j)=>j===i?label:'CPU · '+slot.name)
     const previous=s.selection
     s.selection={label,deck:m.deck}
     computerSeat=i
     computerError=''
     // Take the launch lock synchronously before any Java or artwork work.
     locked=true
     if(shared.paired)shared.request=Date.now()
     Promise.resolve().then(()=>library.computer({picks,labels,human:i})).then(()=>{
      if(slots[i]===s){lobby=null;locked=false}
     },err=>{
      if(slots[i]!==s)return
      s.selection=previous
      locked=false
      computerSeat=-1
      computerError=err.message||'Could not start Forge. Try again.'
     })
     return out({ok:true})
    }
    computerError=''
    s.selection={label,deck:m.deck}
    return out({ok:true})
   }
   if(m.op==='collection'&&library)return out(library.list(i)||{cards:[],mastery:[],badges:[]})
   const view=desk.controller(i)
   if(!view&&desk.active?.()&&m.op==='poll')return out({name:s.name,starting:true})
   if(!view)return out({error:'Match ended'},410)
   if(m.op==='input'&&m.kind==='native'){
    const choice=view.choices?.[m.index]
    if(view.round!==m.round||!Number.isInteger(m.index)||m.rev!==view.rev||!choice||choice.disabled)return out({error:'The decision changed. Choose again.'},409)
    if(m.automatic&&(!quietPass(view,s.name)||choice.kind!=='ok'))return out({error:'Please check the decision.'},409)
    desk.input({kind:'native',index:m.index,rev:m.rev,seat:i})
    return out({ok:true})
   }
   if(m.op==='poll')return out({name:s.name,label:view.label,round:view.round,quiet:quietPass(view,s.name),priority:view.priority,stackBusy:view.stackBusy,stats:view.stats,result:view.result,rev:view.rev,modal:view.modal,life:view.life,turn:view.turn,phase:view.phase,active:view.active,
    portraits:view.avatars?.filter(a=>a.face).map(a=>a.name),
    choices:view.choices?.map(({file,...c})=>({...c,art:!!file})),hand:view.hand?.map(({key,name,guide})=>({key,name,guide})),serial:view.serial,prompt:view.prompt})
   if(m.op==='input'&&m.kind==='pick'&&view.hand?.some(c=>c.key===m.key)){
    desk.input({kind:'pick',key:m.key,seat:i});return out({ok:true})
   }
   if(m.op==='input'&&['left','right','drag','key','wheel','text','hover'].includes(m.kind)){
    desk.input({...m,seat:i});return out({ok:true})
   }
   return out({},400)
  }catch{return out({error:'Controller unavailable'},400)}
 }
 const publicLobby=()=>lobby&&shared&&computerSeat<0?lobbyView(shared.qr,slots):null
 return {close,info,wallPair:()=>shared?{host:origin.slice(7),pin:shared.pin}:null,connections:()=>slots.map((s,i)=>computerSeat>=0&&computerSeat!==i?'Computer':presence(s)),publicLobby,preparing:()=>!!lobby,
  soloActive:()=>computerSeat>=0&&!lobby,
  status:()=>lobby?{shared:shared?{qr:shared.qr,pin:shared.pin,projector:origin+desk.watch}:null,mode:lobby.mode,picks:lobby.picks,slots:info(),local:origin.startsWith('http://127.0.0.1:')}:null,
  lock(mode,picks,labels){
   if(!lobby)return
   if(locked||mode!==lobby.mode||picks.length!==slots.length)throw Error('Check the current phone lobby.')
   for(const [i,s] of slots.entries()){
    if(!s.claim)continue
    if(!s.selection)throw Error(s.name+' is still choosing a deck.')
    picks[i]=s.selection.deck
    labels[i]=s.selection.label
   }
   locked=true
  },
  unlock(started){locked=false;if(started)lobby=null},
  async release(i){
  if(locked)throw Error('Wait for the match to start.')
  if(computerSeat>=0&&i!==computerSeat)throw Error('This seat belongs to Forge.')
  const slot=slots[i]
  if(!Number.isInteger(i)||!slot)throw Error('Unknown seat')
  const next=await invitation(slot.name)
  if(slot===slots[i])slots[i]=next
  return info()
 },async open(local,setup){
  if(server)throw Error('Close the current invitations first.')
  const seats=setup?.seats||desk.seats()
  if(!seats.length)throw Error('Start a match first.')
  const address=local?'127.0.0.1':networkInterfaces().en0?.find(x=>x.family==='IPv4'&&!x.internal)?.address
  if(!address)throw Error('Connect the Mac to Wi-Fi first.')
  origin='http://'+address+':'+port
  lobby=setup
  const active=server=http.createServer(handle)
  try{
   const next=await Promise.all(seats.map(invitation))
   if(setup?.shared&&!local){
    const path='/join/'+randomUUID()
    const qr=await QR.toDataURL(origin+path,{margin:3,width:380})
    if(server!==active)throw Error('Room closed')
    desk.rotateWatch()
    shared={path,qr,commander:setup.mode==='commander',id:randomUUID(),pin:String(randomInt(100000,1000000)),retryAt:0}
   }
   if(server!==active)throw Error('Room closed')
   slots=next
   await new Promise((resolve,reject)=>{active.once('error',reject);active.listen(port,address,resolve)})
   return info()
  }catch(e){if(server===active)close();throw e}
 }}
}
