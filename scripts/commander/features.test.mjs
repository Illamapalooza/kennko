import {test} from 'node:test'
import assert from 'node:assert/strict'
import {profiles,resultForSeat} from './results.mjs'
import {journal} from './journal.mjs'
import {lobbyView,projectorPath,presence} from './phones.mjs'

test('Profile records follow a name across seats, with distinct artwork per deck',()=>{
 const a={name:'Café',deck:0,cards:['Island']}
 const b={name:'Rae',deck:3,cards:['Forest']}
 const games=[{players:[a,b],result:0},{players:[b,{...a,name:' CAFE\u0301 ',deck:1}],result:0},
  {players:[a,b],result:'draw'},{players:[a,b]}]
 assert.deepEqual(profiles(games)[0],{name:'Café',wins:1,losses:1,draws:1,cards:[{n:'Island',k:0},{n:'Island',k:1}]})
 assert.equal(profiles(games)[1].cards.length,1)
 assert.throws(()=>journal().names(['Café','cafe\u0301']))
})

test('Host correction invalidates profile totals and rejects invalid winners',()=>{
 const book=journal()
 book.data().games.push({start:'saved',end:'done',players:[{name:'Kai',deck:0,cards:[]}]})
 assert.equal(book.archive().profiles[0].wins,0)
 book.correct('saved',0)
 assert.equal(book.archive().profiles[0].wins,1)
 book.correct('saved',null)
 assert.equal(book.archive().profiles[0].wins,0)
 for(const value of [-1,6,'0',false,1.4])assert.throws(()=>resultForSeat(value,6))
})

test('Public lobby omits phone secrets, player names and deck choices',()=>{
 const seats=[{name:'Blue',claim:'secret',path:'/private',selection:{label:'Kai',deck:4}},{name:'Jade',claim:'token'},{name:'Rose'}]
 assert.deepEqual(lobbyView('qr',seats),{qr:'qr',seats:[{name:'Blue',state:'Ready'},{name:'Jade',state:'Choosing'},{name:'Rose',state:'Open'}]})
})

test('Projector permits only its own board and public artwork',()=>{
 const watch='/watch/key'
 for(const suffix of ['','/state','/mana/G','/face/2-111','/token/food'])assert.ok(projectorPath(watch,watch+suffix))
 for(const path of ['/studio','/watch/key2','/watch/key/table','/watch/key/frame/0','/watch/key/face/../frame','/watch/key/history'])assert.equal(projectorPath(watch,path),false)
})

test('A silent controller stays reserved and only the host sees connection health',()=>{
 const slot={name:'Blue',claim:'private',seen:100}
 assert.equal(presence({},100),'Available')
 assert.equal(presence(slot,12099),'Online')
 assert.equal(presence(slot,12100),'Away')
 assert.deepEqual(lobbyView('qr',[slot]).seats,[{name:'Blue',state:'Choosing'}])
 assert.equal(slot.claim,'private')
})

import {studio} from './studio.mjs'
test('Only the host state exposes the controller status list',()=>{
 const desk=studio('/host',{connections:()=>['Online','Away']})
 function state(path){
  let value
  desk.get(path+'/state',{writeHead(){},end(body){value=JSON.parse(body)}})
  return value
 }
 assert.deepEqual(state('/host/studio').connections,['Online','Away'])
 assert.equal('connections' in state(desk.watch),false)
})

import {guides,quietPass} from './guidance.mjs'
import {progress} from './results.mjs'

test('Deck advice covers every deck with a first pick in each format',()=>{
 assert.equal(guides.length,8)
 for(const group of [guides.slice(0,6),guides.slice(6)]){
  assert.equal(group.filter(g=>g.level.includes('First')).length,1)
  assert.ok(group.every(g=>g.plan.length>20))
 }
})

test('Quiet pass requires explicit rival priority and no visible decisions',()=>{
 const yes={kind:'ok',label:'Pass'}
 const plain={knownTurn:true,priority:true,active:'Amber',prompt:'Pass priority',choices:[yes]}
 assert.equal(quietPass(plain,'Blue'),true)
 assert.equal(quietPass({...plain,choices:[yes,{kind:'cancel',label:'End Turn'}]},'Blue'),true)
 assert.equal(quietPass({...plain,choices:[yes,{kind:'cancel',label:'Undo'}]},'Blue'),false)
 assert.equal(quietPass({...plain,choices:[{kind:'cancel',label:'End Turn'}]},'Blue'),false)
 for(const change of [{priority:false},{knownTurn:false},{active:'Blue'},{stackBusy:true},{modal:true},{result:'draw'},
  {prompt:'Choose attackers'},{choices:[{...yes,disabled:true}]},{choices:[{...yes,label:'Confirm'}]},
  ...[{kind:'mana',amount:1},{kind:'target'},{kind:'option'},{kind:'field',flags:['selectable']},
      {kind:'hand',flags:['playable']},{kind:'stack'}].map(c=>({choices:[yes,c]}))]){
  assert.equal(quietPass({...plain,...change},'Blue'),false)
 }
})

test('Mastery and achievements count only scored matches and follow corrections',()=>{
 const p={name:'Kit',deck:3,cards:[]}
 const games=Array.from({length:10},()=>({players:[p],result:0}))
 const get=()=>progress(games,profiles(games)[0])
 assert.equal(get().mastery[0].rank,'Master')
 games[0].result=null
 assert.equal(get().mastery[0].rank,'Regular')
 for(const g of games)g.result='draw'
 assert.deepEqual(get().badges,['First match'])
 assert.equal(get().mastery[0].wins,0)
})
