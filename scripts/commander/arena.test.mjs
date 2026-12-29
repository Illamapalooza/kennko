import test from 'node:test'
import assert from 'node:assert/strict'
import {arena,arenaView,play,roster} from './arena.mjs'
import {names,act,start} from './rules.mjs'
function round(g,choices){
 const round=g.turn
 for(const [p,i] of choices.entries()){
  const c=g.people[p].hand[0]
  c.index=i
  play(g,p,{action:'pick',round,id:c.id},names)
 }
}
test('a shield reflects; the full table resolves simultaneously',()=>{
 const g=arena(3)
 round(g,[0,1,4])
 assert.deepEqual(g.people.map(u=>u.life),[6,12,11])
 assert.equal(g.turn,2)
 assert.equal(g.people[0].mana,3)
})
test('damage, drain, heals, recoil, piercing and knockout',()=>{
 const g=arena(2)
 round(g,[8,1]);assert.equal(g.people[1].life,10)
 round(g,[6,3]);assert.equal(g.people[1].life,12);assert.equal(g.people[1].mana,1)
 g.people[1].life=2;round(g,[2,0]);assert.equal(g.end,'Blue wins!')
})
test('private picks, stale moves, and all cards across six seats',()=>{
 for(let n=2;n<=6;n++){
 const g=arena(n)
 for(const u of g.people)assert.equal(new Set([...u.hand,...u.deck].map(c=>c.index)).size,roster.length)
 const c=g.people[0].hand[0];c.index=2
 assert.throws(()=>play(g,0,{round:1,action:'pick',id:c.id},names))
 play(g,0,{round:1,action:'rest'},names)
 const pub=arenaView(g,1)
 assert.ok(!pub.people[0].hand&&!pub.people[0].lock)
 assert.throws(()=>play(g,0,{round:1,action:'rest'},names))
 for(let r=1;r<=9;r++)for(let p=(r===1?1:0);p<n;p++)play(g,p,{round:r,action:'rest'},names)
 assert.equal(g.end,'Draw')
 }
})
test('resolve applies a single costed action and rejects duplicates',()=>{
 const g=start(6),u=g.people[2],c=u.hand.pop()
 u.field.push(c)
 const m={action:'effect',id:c.id,target:5,hit:6,guard:2,heal:1,draw:2}
 act(g,2,m)
 assert.equal(g.people[5].life,36);assert.equal(u.life,41);assert.equal(u.hand.length,8);assert.ok(c.tap)
 assert.throws(()=>act(g,2,m))
})
test('all seats and all moves keep their bounds through a completed match',()=>{
 for(let n=2;n<=6;n++)for(let trial=0;trial<24;trial++){
  const g=arena(n)
  for(let r=1;r<=9&&!g.end;r++){
   const order=g.people.map((_,i)=>i).reverse()
   for(const p of order){
    const u=g.people[p]
    if(u.out)continue
    const cards=u.hand.filter(c=>roster[c.index].cost<=u.mana)
    const pick=cards[(trial+p+r)%cards.length]
    play(g,p,{action:pick?'pick':'rest',id:pick?.id,round:r},names)
   }
   for(const u of g.people){
    assert.ok(u.life>=0&&u.life<=12&&u.mana>=0&&u.mana<=3)
    assert.equal(u.hand.length,4)
   }
  }
  assert.ok(g.end)
 }
})
