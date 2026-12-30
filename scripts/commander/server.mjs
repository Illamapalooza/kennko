import {guides} from './guidance.mjs'
import {journal} from './journal.mjs'
import {phones} from './phones.mjs'
import {animals} from './animals.mjs'
import {atelier,catalog,choose} from './atelier.mjs'
import {studio} from './studio.mjs'
import {forgeService,rehearse} from './forge.mjs'
import {arena,arenaView,play,roster} from './arena.mjs'
import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {start,view,act,names,references} from './rules.mjs'
const QRCode=createRequire(import.meta.url)('qrcode')
const cats=readFileSync(new URL('../../wall/public/scene/cats.mjs',import.meta.url),'utf8').replace(/^export /gm,'')
const faces=readFileSync(new URL('../../wall/public/tables/faces.mjs',import.meta.url),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')
const art=readFileSync(new URL('art.js',import.meta.url),'utf8')
const html=readFileSync(new URL('index.html',import.meta.url),'utf8').replace('/*ART*/',()=>`const roster=${JSON.stringify(roster)},references=${JSON.stringify(references)};(()=>{${cats}
${faces}
setFaces(document.documentElement,[])})();
${art}`)
export async function serve({port=8792,lanPort=8793,ip,store,history=fileURLToPath(new URL('../../wall/data/commander/history-'+port+'.json',import.meta.url))}={}){
 const forge=forgeService()
 let launching=false,lastTable
 const base='http://127.0.0.1:'+port
 const hostKey=process.env.KENNKO_ROOM_KEY||randomUUID(),root='/'+hostKey
 const book=journal(history)
 const desk=studio(root,{wallPair:()=>remote.wallPair(),roomOpen:()=>launching||remote.preparing()||desk.active(),launching:()=>launching,connections:()=>remote.connections(),publicLobby:()=>remote.publicLobby(),stats:i=>book.stats(i),complete:result=>book.complete(result,names),observe:b=>book.observe(b),end:keep=>{if(!keep)remote.close();book.finish()}}),designer=atelier(root)
 const ids=new Map(catalog.cards.map((c,i)=>[c.name,i]))
 const titles=[...catalog.decks,...catalog.intro].map(d=>d.title)
 async function launchTable(picks,mode,roster,human=-1){
  const players=choose(picks,mode)
  const labels=book.names(roster)
  if(labels.length!==players.length)throw Error('Check player names')
  const snapshot=designer.snapshot(players)
  desk.start(await forge.start(players),players.length,snapshot,players,labels,human)
  book.begin(players,labels)
  lastTable={players,labels,snapshot,human}
 }
 const remote=phones(desk,lanPort,base,{
  async computer({picks,labels,human}){
   if(![8792,8802].includes(port)||launching||lan||desk.active()||forge.link())throw Error('The host is busy.')
   launching=true
   try{await launchTable(picks,'commander',labels,human)}
   catch(e){await forge.stop();throw e}
   finally{launching=false}
  },
  list(i){
   const p=book.profile(i)
   if(!p)return
   return {badges:p.badges,mastery:p.mastery.map(m=>({...m,title:titles[m.deck]})),
    cards:p.cards.filter(c=>ids.has(c.n)&&Number.isInteger(c.k)&&titles[c.k]).map(c=>({id:ids.get(c.n)+'-'+c.k,name:c.n,title:titles[c.k]}))}
  },
  face:(id,res)=>designer.get(root+'/create/face/'+id,res)
 })
 let lan=null,join='',qr='',version=1,undo=[],claims=new Map(),pending=false
 let game=process.env.KENNKO_PORT?arena(6):start()
 if(store){
  try{game=JSON.parse(readFileSync(store,'utf8'))}
  catch(e){if(e.code!=='ENOENT')throw e}
 }
 const save=g=>{if(store){writeFileSync(store+'.tmp',JSON.stringify(g),{mode:0o600});renameSync(store+'.tmp',store)}game=g;version++}
 const clients=()=>game.people.map((_,p)=>[...claims.values()].find(c=>c.p===p))
 const state=(admin,seat)=>{
  const data=game.arena?arenaView(game,seat):view(game,seat)
  if(admin&&!lan)data.demo=game.people.map(u=>u.hand)
  const now=Date.now()
  return {...data,forgeActive:!!forge.link(),forgeHost:port===8792,version,seat,admin,connected:clients().map(c=>!c?'open':now-c.last<12000?'online':'away'),
   ...(admin?{join,qr,canUndo:undo.length>0}:{})}
 }
 const listen=(s,port,ip)=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(port,ip,resolve)})
 async function enable(){
  if(lan||pending)return
  pending=true
  try{
   const address=ip||[networkInterfaces().en0,...Object.values(networkInterfaces())].flat().find(x=>x?.family==='IPv4'&&!x.internal)?.address
   if(!address)throw Error('Connect the Mac to Wi-Fi first')
   const url='http://'+address+':'+lanPort,route='/'+randomUUID()
   const code=await QRCode.toDataURL(url+route,{width:360,margin:3})
   const server=http.createServer(handler(false,url,route))
   await listen(server,lanPort,address)
   lan=server;join=url+route;qr=code;version++
  }finally{pending=false}
 }
 function disable(){if(lan){lan.close();lan.closeAllConnections();lan=null}join='';qr='';claims.clear();version++}
 function handler(admin,origin,path){return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','SAMEORIGIN')
  const send=(obj,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))}
  try{
   if(admin&&port===8792&&req.headers.host===origin.slice(7)&&req.method==='GET'&&req.url===desk.watch+'?wall'){
    res.removeHeader('X-Frame-Options')
    res.setHeader('Content-Security-Policy',"frame-ancestors 'self' http://localhost:4455")
   }
   if(admin&&req.headers.host===origin.slice(7)&&req.method==='GET'&&designer.get(req.url.split('?')[0],res))return
   if(admin&&req.headers.host===origin.slice(7)&&req.method==='GET'&&desk.get(req.url.split('?')[0],res))return
   if(req.headers.host!==origin.slice(7)||req.url!==path)return send({error:'Room not found'},404)
   if(req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}
   if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send({error:'Invalid request'},403)
   let raw='';req.setEncoding('utf8');for await(const chunk of req){raw+=chunk;if(raw.length>(admin?1700000:30000))return send({error:'Deck file too large'},413)}
   const m=JSON.parse(raw),p=m.p
   if(!admin&&!["join","leave","act","poll","forgeSeat"].includes(m.op))return send({error:"Mac host only"},403)
   if(admin&&m.op==='history')return send(book.archive())
   if(admin&&m.op==='correctResult'){book.correct(m.start,m.result);return send({ok:true})}
   if(admin&&m.op==='phoneLobby'){
    if(m.action==='open'){
     if(launching||lan||desk.active()||forge.link())throw Error('Close the active match or room before inviting players.')
     const players=choose(m.picks,m.mode)
     const intro=m.mode==='intro',pool=intro?catalog.intro:catalog.decks
     const options=pool.map((d,i)=>d.title+(intro?'':' · '+animals[i]))
     const face=(k,res)=>{
      const id=catalog.cards.findIndex(c=>c.name===pool[k].rows[0][0])
      designer.get(root+'/create/face/'+id+'-'+(intro?k+6:k),res)
     }
     await remote.open(m.local!==false,{mode:m.mode||'commander',seats:names.slice(0,players.length),picks:m.picks,guides:intro?guides.slice(6):guides.slice(0,6),shared:m.shared===true,options,face})
    }
    return send({lobby:remote.status(),computer:remote.soloActive(),watch:desk.watch,guides})
   }
   if(admin&&m.op==='phones'){
    if(m.action==='open'&&lan)throw Error('Close the other Wi-Fi room first.')
    if(launching&&m.action)throw Error('Forge is starting.')
    if(m.action==='close')remote.close()
    if(m.action==='open')return send(await remote.open(m.local!==false))
    if(m.action==='release')return send(await remote.release(m.seat))
    return send(remote.info())
   }
   if(m.op==='saveDesign'&&admin){designer.save(m.id,m.design,m.deck);return send({ok:true})}
   if(m.op==='studioInput'&&admin){desk.input(m);return send({ok:true})}
   if(admin&&m.op==='rematch'){
    if(launching||!lastTable||!desk.finished())throw Error('Finish the current match first.')
    launching=true
    try{
     const {players,labels,snapshot,human}=lastTable
     desk.stop(true)
     await forge.stop()
     const url=await forge.start(players)
     desk.start(url,players.length,snapshot,players,labels,human)
     book.begin(players,labels)
     return send({ok:true})
    }catch(e){
     desk.stop();await forge.stop()
     throw e
    }finally{launching=false}
   }
   if(m.op==='startStudio'&&admin){
    if(launching||lan||forge.link()||desk.active())throw Error('Stop the current Forge session and disable phones first.')
    if(![8792,8802].includes(port)&&!process.env.KENNKO_ART_ROOM)throw Error('Choose six players and green lists in the main Commander room.')
    launching=true
    try{
     const picks=m.picks??[0,1,2,3,4,5]
     const roster=m.labels??names.slice(0,picks.length)
     remote.lock(m.mode||'commander',picks,roster)
     await launchTable(picks,m.mode,roster)
     remote.unlock(true)
     return send({ok:true})
    }
    finally{remote.unlock(false);launching=false}
   }
   if((launching||remote.preparing())&&['enable','reset','forge','rehearse'].includes(m.op))throw Error('Close the phone lobby first.')
   if(desk.active()&&['enable','reset','forge','rehearse'].includes(m.op))throw Error('Stop the Mac rehearsal first.')
   if((m.op==='forge'||m.op==='rehearse')&&admin){
    if(launching)throw Error('Forge is starting.')
    if(m.op==='rehearse'&&(lan||forge.link()))throw Error('Close the active Forge session and disable phone controls first.')
    if(game.arena||port!==8792)throw Error('Open the main Commander table first.')
    launching=true
    try{
     const local=await forge.start(game.people)
     if(m.op==='rehearse')return send({ready:await rehearse(local,game.people.length)})
     return send({local})
    }finally{launching=false}
   }
   if(m.op==='stopForge'&&admin){if(launching)throw Error('Forge is starting.');launching=true;try{desk.stop();await forge.stop();return send({ok:true})}finally{launching=false}}
   const valid=Number.isInteger(p)&&p>=0&&p<game.people.length
   const cookie=req.headers.cookie?.split('; ').find(x=>x.startsWith('kennko_commander='))?.split('=')[1]
   let client=admin?null:claims.get(cookie)
   if(client)client.last=Date.now()
   if(m.op==='forgeSeat'&&client&&forge.link())return send({url:forge.link().replace('localhost',new URL(join).hostname)})
   if(m.op==='join'&&!admin&&!client){
    if(!valid||clients()[p])throw Error('Seat is taken. Pick another.')
    const token=randomUUID();client={p,last:Date.now()};claims.set(token,client);version++
    res.setHeader('Set-Cookie','kennko_commander='+token+'; Path='+path+'; HttpOnly; SameSite=Lax; Max-Age=86400')
   }else if(m.op==='leave'&&client){claims.delete(cookie);client=null;version++}
   else if(m.op==='release'&&admin&&valid){for(const [id,c] of claims)if(c.p===p)claims.delete(id);version++}
   else if(m.op==='enable'&&admin)await enable()
   else if(m.op==='disable'&&admin)disable()
   else if(m.op==='reset'&&admin){
    if(claims.size)throw Error('Disconnect phones before starting a new table.')
    save(m.format==="arena"?arena(m.count):start(m.count,m.keep&&!game.arena?game.people.map(u=>u.list):[]));undo=[]
   }else if(m.op==='auto'&&admin){
    if(!game.arena||game.end||m.revision!==version)throw Error('Start an automatic battle first')
    const next=structuredClone(game)
    const round=next.turn
    for(const [i,u] of next.people.entries()){
     if(u.out||u.lock!==null||clients()[i])continue
     const options=u.hand.filter(c=>roster[c.index].cost<=u.mana)
     const c=options[Math.floor(Math.random()*options.length)]
     play(next,i,{action:c?'pick':'rest',id:c?.id,round},names)
    }
    const previous=game;save(next);undo.push(previous);if(undo.length>40)undo.shift()
   }else if(m.op==='undo'&&admin){
    if(undo.length){save(undo.at(-1));undo.pop()}
   }else if(m.op==='act'){
    if(!valid||(!admin&&client?.p!==p)||(admin&&clients()[p]))throw Error('Use the controller assigned to this seat.')
    if(!game.arena&&m.revision!==version)throw Error('The table changed. Please try that move again.')
    const next=structuredClone(game);if(game.arena)play(next,p,m.move,names);else act(next,p,m.move);const previous=game
    save(next);undo.push(previous);if(undo.length>40)undo.shift()
   }
   const seat=admin?(valid&&!clients()[p]?p:-1):client?.p??-1
   if(m.op==='poll'&&m.revision===version&&m.seat===seat&&m.forgeActive===!!forge.link())return send({version,connected:state(admin,-1).connected})
   return send(state(admin,seat))
  }catch(e){return send({error:e.message},400)}
 }}
 const server=http.createServer(handler(true,base,root))
 await listen(server,port,'127.0.0.1')
 return {url:base+root,close(){desk.stop();forge.stop();disable();server.close();server.closeAllConnections()}}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const dir=new URL('../../wall/data/commander/',import.meta.url)
 mkdirSync(dir,{recursive:true,mode:0o700})
 const room=await serve({port:Number(process.env.KENNKO_PORT||8792),lanPort:Number(process.env.KENNKO_LAN_PORT||8793),store:fileURLToPath(new URL(process.env.KENNKO_PORT?'practice.json':'game.json',dir))})
 console.log(room.url)
 if(process.argv.includes('--open'))(await import('node:child_process')).spawn('open',['-a','Google Chrome',room.url])
}
