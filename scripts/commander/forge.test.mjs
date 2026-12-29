import test from 'node:test'
import assert from 'node:assert/strict'
import {deckFile} from './forge.mjs'
import {start,names} from './rules.mjs'

test('Forge exports each original deck, independent of private draws',()=>{
 for(const [i,player] of start(6).people.entries()){
  const dck=deckFile(names[i],player.list)
  assert.ok(dck.includes('[Commander]\n1 '+player.list[0]+'\n[Main]\n'))
  const rows=dck.trim().split('[Main]\n')[1].split('\n')
  assert.equal(rows.reduce((n,row)=>n+parseInt(row),0),99)
  assert.ok(rows.includes('38 Forest'))
  assert.throws(()=>deckFile(names[i],player.list.slice(1)))
 }
})
