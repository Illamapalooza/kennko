import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {serve} from './server.mjs'
import {start,act,view} from './rules.mjs'
const client=url=>{
 let cookie=''
 return async data=>{
  const r=await fetch(url,{method:'POST',headers:{connection:'close',origin:new URL(url).origin,'content-type':'application/json',cookie},body:JSON.stringify(data)})
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
  const result=await r.json()
  if(!r.ok)throw Error(result.error)
  return result
 }
}
test('six seats, isolated phones, reconnect, release and save',async()=>{
 const options={port:18992,lanPort:18993,ip:'127.0.0.1',store:mkdtempSync(tmpdir()+'/kennko-table-')+'/table.json'}
 let room=await serve(options)
 try{
 const host=client(room.url)
 let s=await host({op:'poll'})
 assert.equal(s.demo.length,6);assert.equal(s.demo[0].length,7)
 assert.equal(s.join,'')
 s=await host({op:'enable'})
 assert.ok(!s.demo)
 const phones=Array.from({length:6},()=>client(s.join))
 await assert.rejects(phones[0]({op:"forge"}),/Mac host only/)
 await assert.rejects(phones[0]({op:"stopForge"}),/Mac host only/)
 await assert.rejects(phones[0]({op:"rehearse"}),/Mac host only/)
 for(const [p,c] of phones.entries()){
  const a=await c({op:'join',p})
  assert.equal(a.seat,p);assert.ok(!a.demo)
  a.people.forEach((u,i)=>{for(const field of ['deck','hand','list'])assert.equal(field in u,i===p)})
 }
 await assert.rejects(client(s.join)({op:'join',p:0}))
 const outsider=client(s.join)
 assert.ok(!(await outsider({op:'poll'})).people.some(u=>u.hand||u.deck||u.list))
 await assert.rejects(phones[0]({op:'reset',count:2}))
 const initial=await phones[0]({op:'poll'})
 await assert.rejects(phones[0]({op:'act',p:1,move:{action:'draw'},revision:initial.version}))
 await assert.rejects(phones[1]({op:'act',p:1,move:{action:'pass'},revision:initial.version}))
 const message=(p,move,revision)=>phones[p]({op:'act',p,move,revision})
 for(const [p,c] of phones.entries()){
  let data=await c({op:'poll'})
  assert.equal(data.active,p)
  const revision=data.version
  data=await message(p,{action:'draw'},revision)
  assert.equal(data.people[p].hand.length,8)
  await assert.rejects(message(p,{action:'draw'},revision))
  const id=data.people[p].hand[0].id
  data=await message(p,{action:'move',from:'hand',id,to:'field'},data.version)
  assert.equal(data.people[p].field.length,1)
  data=await message(p,{action:'pass'},data.version)
  assert.equal(data.active,(p+1)%6)
  assert.equal((await c({op:'poll'})).seat,p)
 }
 const wall=await host({op:'poll'})
 assert.equal(wall.turn,7)
 assert.ok(!wall.people.some(p=>p.hand||p.deck||p.list))
 await host({op:'release',p:4})
 assert.equal((await phones[4]({op:'poll'})).seat,-1)
 assert.equal((await outsider({op:'join',p:4})).seat,4)
 await host({op:'disable'})
 room.close()
 room=await serve(options)
 const loaded=await client(room.url)({op:'poll'})
 assert.equal(loaded.turn,7)
 assert.equal(loaded.join,'')
 assert.ok(loaded.people.every(u=>u.field.length===1))
 }finally{room.close()}
})
test('private moves do not leak names, multiple sizes and damage',()=>{
 for(let n=2;n<=6;n++){
  const g=start(n)
  const c=g.people[1].hand[0];c.name='PRIVATE CARD'
  act(g,1,{action:'move',from:'hand',id:c.id,to:'bottom'})
  assert.ok(!JSON.stringify(view(g,0)).includes('PRIVATE CARD'))
  act(g,0,{action:'damage',source:n-1,delta:1})
  assert.equal(g.people[0].damage,1)
  act(g,1,{action:'out'});act(g,0,{action:'pass'});assert.equal(g.active,2%n)
 }
 assert.throws(()=>start(7))
})
