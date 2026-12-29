import {test} from 'node:test'
import assert from 'node:assert/strict'
import {studio,validInput} from './studio.mjs'
test('spectator URL cannot fetch controllers or private state',()=>{
 const desk=studio('/private')
 function get(path){
  let data
  desk.get(path,{writeHead(){},end(body){data=JSON.parse(body)}})
  return data
 }
 const {watch}=get('/private/studio/state')
 assert.deepEqual(Object.keys(get(watch+'/state')).sort(),['board','failed','status'])
 assert.equal(get(watch+'/frame/0'),undefined)
 assert.equal(get(watch+'/../studio/state'),undefined)
 desk.stop()
})
test('only bounded player input reaches the browser',()=>{
 const send=(seat,kind,extra={})=>validInput({seat,kind,...extra},6)
 assert.ok(send(5,'left',{x:1279,y:799}))
 assert.ok(send(-1,'focus'))
 assert.ok(send(0,'key',{key:'Space'}))
 assert.ok(!send(-1,'left',{x:10,y:10}))
 assert.ok(!send(6,'focus'))
 assert.ok(!send(3,'key',{key:'Meta+L'}))
 assert.ok(!send(0,'drag',{x:60,y:12,ex:-1,ey:20}))
})

test('Commander lands show mana symbols for the printing in each deck',async()=>{
 const {catalog,atelier}=await import('./atelier.mjs')
 const {landMana}=await import('./design.mjs')
 const studio=atelier('/test')
 assert.equal(landMana('Forest','RG'),'G')
 assert.equal(landMana('Mountain','BR'),'R')
 assert.equal(landMana('Myriad Landscape','BR'),'C')
 assert.equal(landMana('Command Tower','WU'),'WU')
 assert.equal(landMana('Command Tower','GW'),'GW')
 for(const [k,deck] of catalog.decks.entries()){
  for(const [name] of deck.rows){
   const i=catalog.cards.findIndex(c=>c.name===name)
   if(catalog.cards[i].type!=='Land')continue
   let svg
   studio.get('/test/create/face/'+i+'-'+k,{writeHead(){},end(v){svg=v}})
   assert.match(svg,/<title>(White|Blue|Black|Red|Green|Colorless)<\/title>/,name)
  }
 }
})
