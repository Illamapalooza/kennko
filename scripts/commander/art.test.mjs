import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,validate,choose} from './atelier.mjs'
import {defaults,face} from './design.mjs'
import {deckFile} from './forge.mjs'
test('All six decks and repeated choices map to 100 original names',()=>{
 const selections=choose([5,4,3,2,1,0])
 assert.equal(new Set(selections.map(d=>d.list[0])).size,6)
 for(const {list} of selections){assert.equal(list.length,100);deckFile('Example',list)}
 assert.equal(choose([2,2,2,2,2,2])[4].list[0],'Gisa and Geralf')
 assert.throws(()=>choose([0,0,0,0,0,6]))
 assert.throws(()=>choose([0]))
})
test('All designs have a reference and the editor cannot inject SVG markup',()=>{
 assert.equal(catalog.cards.length,430)
 for(const [i,c] of catalog.cards.entries()){
  assert.ok(c.ref)
  const d=validate(i,{...defaults(i),alias:'<title>Hi</title>'})
  const svg=face(c,i,d,{cats:[],logo:''})
  assert.ok(svg.includes('&lt;title&gt;'))
  assert.ok(!svg.includes(c.ref))
 }
 assert.throws(()=>validate(0,{...defaults(0),image:'https://example.org'}))
})
test('Six commanders have distinct editable stories that fit the longer fields',()=>{
 const titles=new Set()
 for(const deck of catalog.decks){
  const name=deck.rows[0][0],i=catalog.cards.findIndex(c=>c.name===name)
  const d=validate(i,defaults(i,name))
  assert.ok(d.alias.length>32 && d.caption.length>80)
  titles.add(d.alias)
  assert.throws(()=>validate(i,{...d,alias:'W'.repeat(73)}))
  assert.throws(()=>validate(i,{...d,caption:'x'.repeat(201)}))
 }
 assert.equal(titles.size,6)
})
test('Commander seats have illustrated cards, one leader, and singleton nonbasics',()=>{
 for(const d of catalog.decks){
  assert.equal(d.rows.reduce((n,r)=>n+r[1],0),100)
  assert.equal(new Set(d.rows.map(r=>r[0])).size,d.rows.length)
  for(const [name,k] of d.rows){
   const c=catalog.cards.find(c=>c.name===name)
   assert.ok(c.painted)
   if(k>1)assert.ok(['Forest','Island','Mountain','Plains','Swamp'].includes(name))
   if(c.fullType&&c.type==='Planeswalker')assert.match(c.stats,/^Loyalty [0-9]+$/)
  }
 }
})
