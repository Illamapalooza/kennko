import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import {syncBuiltinESMExports} from 'node:module'
import {Readable} from 'node:stream'
import {phones,seatSummary,computerLineup} from './phones.mjs'
import {macOrigin} from '../../wall/public/app/commander.mjs'

test('projector accepts only private IPv4 addresses with an optional port',()=>{
 assert.equal(macOrigin('192.168.1.248'),'http://192.168.1.248:8793')
 assert.equal(macOrigin('10.1.1.2:9100'),'http://10.1.1.2:9100')
 for(const address of ['localhost','127.0.0.1','172.32.1.2','192.168.1.2/seat','10.1.1.1:65536','010.0.0.1','10.1.1.1@x','10.1.1.256'])
  assert.equal(macOrigin(address),null)
})

test('only the shared LAN room pairs the wall and only the watch page can be embedded',async t=>{
 const host='192.168.1.7:8793',watch='/watch/12345678-1234-1234-1234-123456789012'
 let handle
 t.mock.method(os,'networkInterfaces',()=>({en0:[{family:'IPv4',address:'192.168.1.7'}]}))
 syncBuiltinESMExports()
 t.mock.method(http,'createServer',fn=>{
  handle=fn
  return {once(){},listen(port,address,ready){ready()},close(){},closeAllConnections(){}}
 })
 let started,finishLaunch
 const room=phones({watch,rotateWatch(){},get(path,res){res.end(path);return true}},8793,null,{
  computer(plan){started=plan;return new Promise(resolve=>{finishLaunch=resolve})}
 })
 t.after(()=>{room.close();t.mock.restoreAll();syncBuiltinESMExports()})
 async function request(url,body,origin='http://localhost',cookie=''){
  const req=Object.assign(Readable.from(body?[body]:[]),{url,method:body?'POST':'GET',headers:{host,origin,cookie,'content-type':'application/json'}})
  const res=new http.ServerResponse(req)
  res.end=value=>{res.value=value}
  await handle(req,res)
  return res
 }
 const setup={mode:'commander',seats:['One','Two'],shared:true}
 await room.open(false,setup)
 const {pin}=room.wallPair()
 assert.match(pin,/^\d{6}$/)
 assert.equal('pin' in room.publicLobby(),false)
 assert.equal((await request('/pair-wall',pin,'https://other.example')).statusCode,403)
 assert.equal((await request('/commander')).statusCode,404)
 const result=await request('/pair-wall',pin)
 assert.equal(result.getHeader('Access-Control-Allow-Origin'),'http://localhost')
 assert.deepEqual(JSON.parse(result.value),{watch})
 const entry=await request('/commander')
 assert.equal(entry.statusCode,302)
 const join=entry.getHeader('Location')
 assert.match(join,/^\/join\/[0-9a-f-]+#table$/)
 const ready=async()=>JSON.parse((await request(watch+'/ready')).value)
 const {table}=await ready()
 assert.deepEqual(await ready(),{open:true,request:0,table:{id:table.id,online:0,free:2,markers:[]}})
 const seats=await request(join.split('#')[0],JSON.stringify({startTable:true}),'http://'+host)
 assert.equal(seats.statusCode,200)
 assert.ok((await ready()).request>0)
 assert.equal(room.info().some(s=>s.taken),false)
 const marker='11223344-1234-1234-1234-112233445566'
 const url=join.split('#')[0]
 assert.equal((await request('/commander?marker='+marker)).getHeader('Location'),join+'-'+marker)
 const claim=await request(url,JSON.stringify({seat:0,marker}),'http://'+host)
 const cookie=claim.getHeader('Set-Cookie')[1].split(';')[0]
 assert.deepEqual((await ready()).table,{id:table.id,online:1,free:1,markers:[marker]})
 const visit=JSON.stringify({marker,startTable:true})
 assert.equal(JSON.parse((await request(url,visit,'http://'+host)).value).path,undefined)
 assert.equal(JSON.parse((await request(url,visit,'http://'+host,cookie)).value).path,JSON.parse(claim.value).path)
 await room.release(0)
 assert.deepEqual((await ready()).table,{id:table.id,online:0,free:2,markers:[]})
 assert.equal((await request(watch+'/ready',null,'https://other.example')).statusCode,404)
 assert.equal((await request(watch+'?cafe-wall')).getHeader('Content-Security-Policy'),'frame-ancestors http://localhost')
 assert.equal((await request(watch+'/state?cafe-wall')).getHeader('X-Frame-Options'),'SAMEORIGIN')
 assert.equal((await request('/pair-wall','000000')).statusCode,403)
 assert.equal((await request('/pair-wall',pin)).statusCode,429)
 room.close()
 await room.open(false,{...setup,seats:['Blue','Amber','Jade','Violet','Rose','Slate'],picks:[0,1,2,3,4,5],options:[0,1,2,3,4,5]})
 await request('/pair-wall',room.wallPair().pin)
 const solo=(await request('/commander?computer=1')).getHeader('Location')
 assert.ok(solo.endsWith('#computer'))
 const route=solo.split('#')[0]
 const post=(path,data,cookie)=>request(path,JSON.stringify(data),'http://'+host,cookie)
 const player=await post(route,{seat:3})
 const auth=player.getHeader('Set-Cookie')[0].split(';')[0]
 const path=JSON.parse(player.value).path
 const attempt=()=>post(path,{op:'computer',label:'Alex',deck:1},auth)
 const poll=async()=>JSON.parse((await post(path,{op:'poll'},auth)).value)
 assert.equal((await poll()).solo,true)
 await post(route,{seat:2})
 assert.equal((await poll()).solo,false)
 assert.equal((await attempt()).statusCode,409)
 assert.equal(started,undefined)
 await room.release(2)
 assert.equal((await attempt()).statusCode,200)
 assert.equal((await attempt()).statusCode,409)
 assert.equal((await post(route,{seat:0})).statusCode,409)
 assert.equal(started.human,3)
 assert.equal(started.labels[3],'Alex')
 assert.deepEqual(started.picks,[0,3,2,1,4,5])
 assert.equal((await poll()).preparingComputer,true)
 finishLaunch()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(room.soloActive(),true)
 assert.equal(room.connections().filter(x=>x==='Computer').length,5)
 assert.equal((await post(new URL(room.info()[0].url).pathname,{op:'claim'})).statusCode,403)
 room.close()
 await room.open(false,{...setup,shared:false})
 assert.equal(room.wallPair(),null)
 assert.notEqual((await request('/pair-wall',pin)).statusCode,200)
})

test('an away seat affects capacity and resume, never the online count',()=>{
 const slots=[{claim:'private',marker:'public',seen:100},{}]
 assert.deepEqual(seatSummary(slots,12099),{online:1,free:1,markers:['public']})
 assert.deepEqual(seatSummary(slots,12100),{online:0,free:1,markers:['public']})
})

test('computer games keep the chosen seat and use all six decks once',()=>{
 for(let seat=0;seat<6;seat++)for(let deck=0;deck<6;deck++){
  const picks=computerLineup(seat,deck)
  assert.equal(picks[seat],deck)
  assert.equal(new Set(picks).size,6)
 }
 assert.throws(()=>computerLineup(6,0))
 assert.throws(()=>computerLineup(0,-1))
})
