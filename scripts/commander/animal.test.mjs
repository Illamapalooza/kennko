import test from 'node:test'
import assert from 'node:assert/strict'
import {atelier,catalog} from './atelier.mjs'
import {createHash} from 'node:crypto'
const studio=atelier('/room')
function read(path){
 let result
 assert.ok(studio.get('/room/create/'+path,{writeHead(){},end(s){result=s}}))
 return result
}
const index=n=>catalog.cards.findIndex(c=>c.name===n)
const hash=s=>createHash('sha256').update(s).digest('hex')
test('All Commander cards use their own deck art, including shared names',()=>{
 const sets=catalog.decks.map((deck,k)=>{
  const paintings=new Set()
  for(const [name] of deck.rows){
   const i=index(name)
   const d=JSON.parse(read('design/'+i+'-'+k))
   const svg=read('face/'+i+'-'+k)
   assert.ok(d.image&&svg.includes(d.image))
   assert.ok(svg.includes('Forge · '+name.replaceAll('&','&amp;')))
   assert.notEqual(hash(d.image),hash(JSON.parse(read('design/'+i)).image))
   paintings.add(hash(d.image))
  }
  return paintings
 })
 for(const [k,set] of sets.entries()){
  assert.equal(set.size,catalog.decks[k].rows.length,catalog.decks[k].title+' needs distinct art per card')
  for(const other of sets.slice(k+1))for(const image of set)assert.ok(!other.has(image))
 }
})
test('Both intro decks retain original images, and bad deck writes are rejected',()=>{
 for(const [j,deck] of catalog.intro.entries())for(const [name] of deck.rows){
  const i=index(name)
  assert.equal(hash(read('design/'+i)),hash(read('design/'+i+'-'+(j+6))))
 }
 for(const deck of [6,-1,1.5,'0',99])assert.throws(()=>studio.save(index('Forest'),{},deck),/matching Commander/)
})

test('Every deck entry has a distinct title and every innate Commander flyer has flight art',async()=>{
 const {default:flyers}=await import('./flyers.json',{with:{type:'json'}})
 const {animalArt}=await import('./animals.mjs')
 const titles=new Set(),seen=new Set()
 let count=0
 for(const [k,deck] of [...catalog.decks,...catalog.intro].entries()){
  for(const [name] of deck.rows){
   const i=index(name),d=JSON.parse(read('design/'+i+'-'+k))
   const title=d.alias.toLowerCase().trim()
   assert.ok(title&&title.length<=72&&!titles.has(title),name+' / '+title)
   titles.add(title)
   const who=title.match(/^([a-z]+)(?:,|’s| and the | vs\.)/)
   if(who&&!['the','a','an'].includes(who[1])){
    assert.ok(!seen.has(who[1]),title)
    seen.add(who[1])
   }
   if(k<6&&flyers[name]!==undefined){
    count++
    assert.ok(animalArt(catalog.cards[i],k)>=72)
   }
  }
 }
 assert.equal(titles.size,463)
 assert.equal(count,56)
})
