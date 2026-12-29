import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tokenId,tokenCard} from './tokens.mjs'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const code=readFileSync(new URL('./public.js',import.meta.url),'utf8')
function snapshot(){
 const lines=['Blue assigned Llanowar Visionary (70) to attack Jade.', 'Jade assigned Zombie Army Token (608) to block Llanowar Visionary (70).','Llanowar Visionary (70) deals 2 damage to Zombie Army Token (608).','Private hand text']
 const element=textContent=>({textContent})
 function card(face,name,id){
  return {getAttribute:()=>face,matches:()=>false,dataset:{key:id},classList:{contains:()=>false},querySelector:q=>element(q==='.pt'?'1/1':name)}
 }
 const seat={querySelector:()=>element('Blue'),querySelectorAll:()=>[card('down','Private name','44'),card('t:w_1_1_spirit_flying|SCD|1','Spirit Token','32')]}
 const document={querySelector:()=>element('Blue'),querySelectorAll:q=>q.startsWith('#match')?[seat,seat]:q.startsWith('#log')?lines.map(element):[]}
 return runInNewContext('('+code+')()',{document})
}
test('Only visible tokens receive paintings, hidden cards and private logs stay concealed',()=>{
 const b=snapshot()
 assert.equal(b.seats[0].field[0].name,'Face down')
 assert.equal(b.seats[0].field[1].token,true)
 assert.equal(b.seats[0].field[1].stats,'1/1')
 assert.ok(!JSON.stringify(b).includes('Private'))
 assert.equal(tokenId('Zombie Army Token'),'zombie_army')
 assert.equal(tokenId('Spirit Token'),'spirit')
 assert.match(tokenCard('spirit'),/data:image\/jpeg/)
 assert.throws(()=>tokenCard('../unknown'))
})
test('Public combat assignments and damage identify the right cards',()=>{
 const {events}=snapshot()
 assert.equal(events.length,3)
 assert.equal(events[0].target,'Jade')
 assert.equal(events[1].to,'70')
 assert.equal(events[2].to,'608')
 assert.equal(events[2].amount,2)
})
test('Both the live table and spectator include the effect renderer',async()=>{
 const {studio}=await import('./studio.mjs')
 const d=studio('/admin')
 let body
 const res={writeHead(){},end(v){body=v}}
 d.get('/admin/studio/state',res)
 for(const path of ['/admin/studio',JSON.parse(body).watch]){
  d.get(path,res)
  assert.match(body,/function paintBattle/)
  assert.match(body,/#ink .sprout/)
  assert.doesNotMatch(body,/\/\*BATTLE_/)
 }
})
test('Spectator replay follows a combat through damage and clears between games',()=>{
 const html=readFileSync(new URL('./studio.html',import.meta.url),'utf8')
 const record=runInNewContext(html.slice(html.indexOf('function combatRecorder'),html.indexOf('const recordCombat'))+'combatRecorder()')
 const frame=(turn,flags=[])=>({turn,seats:[{field:[{flags}]}]})
 const a=frame(1),b=frame(1,['attacking']),c=frame(1,['attacking','blocked']),d=frame(1)
 for(const board of [a,b,c,d])record(board)
 const next=frame(2)
 assert.deepEqual([...record(next)],[a,b,c,d])
 const attack=frame(2,['attacking'])
 assert.deepEqual([...record(attack)],[next,attack])
 assert.equal(record(null).length,0)
})
