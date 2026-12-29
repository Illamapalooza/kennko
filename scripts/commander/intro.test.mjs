import {test} from 'node:test'
import assert from 'node:assert/strict'
import {catalog,choose} from './atelier.mjs'
import {tips,borders,face,defaults} from './design.mjs'
import {deckFile} from './forge.mjs'
test('Intro writes 60 cards, no commander and both official Bloomburrow lists',()=>{
 const pair=choose([0,1],'intro')
 for(const {list,deck,format} of pair){
  const dck=deckFile('Test',list,format)
  assert.equal(list.length,60)
  assert.equal(new Set(list).size,deck===6?20:19)
  assert.ok(!dck.includes('[Commander]'))
  assert.ok(dck.includes(deck===6?'11 Forest':'12 Mountain'))
  assert.equal(dck.split('\n').filter(l=>l.startsWith('4 ')).length,1)
  for(const name of list){
   const c=catalog.cards.find(c=>c.name===name)
   assert.ok(tips[name])
   assert.ok(!c.mana.match(deck===6?/[RUB]/:/[GWB]/))
  }
 }
 assert.throws(()=>choose([0,3],'intro'))
 assert.throws(()=>choose([0],'intro'))
 assert.throws(()=>choose([0,1,0,1,0,1,0],'intro'))
 assert.equal(choose([0,1,0,1,0,1],'intro').length,6)
})
test('Kape has a green deck frame and gameplay appears before the joke',()=>{
 const c=catalog.cards[0],d=defaults(0,c.name)
 const svg=face(c,0,d,{cats:[],logo:''})
 assert.match(svg,/#13724b/)
 assert.ok(svg.indexOf('GAMEPLAY')>0&&svg.indexOf('trample')<svg.indexOf('Kape counted'))
 assert.equal(borders.slice(0,6).join(' '),'G WU UB BR RG GW')
 assert.match(face({...c,border:'WU'},0,d,{cats:[],logo:''}),/linearGradient/)
})
test('Every intro card has its own story and a local painting',async()=>{
 const {starters}=await import('./design.mjs')
 const names=choose([0,1],'intro').flatMap(p=>p.list)
 assert.equal(new Set(names).size,39)
 const titles=new Set()
 for(const name of new Set(names)){
  const i=catalog.cards.findIndex(c=>c.name===name)
  assert.ok(catalog.cards[i].painted)
  const d=defaults(i,name)
  assert.ok(d.alias.length<=72&&d.caption.length<=200&&d.caption.length>70)
  titles.add(d.alias)
  const svg=face(catalog.cards[i],i,d,{cats:Array(5).fill('test'),logo:''})
  assert.match(svg,/GAMEPLAY/)
  assert.doesNotMatch(svg,/NaN|undefined/)
 }
 assert.equal(titles.size,39)
})

test('Two legends in each starter, with gold paw and matching frames',async()=>{
 const {legends}=await import('./design.mjs')
 for(const {list,deck} of choose([0,1],'intro')){
  assert.equal(borders[deck],deck===6?'WG':'UR')
  const featured=list.filter(n=>legends.has(n))
  assert.equal(featured.length,2)
  for(const name of featured){
   const card=catalog.cards.find(c=>c.name===name)
   assert.match(card.type,/Legendary/)
   assert.match(face(card,0,defaults(0,name),{cats:[],logo:''}),/id="paw"/)
  }
 }
})
