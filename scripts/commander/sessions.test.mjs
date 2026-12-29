import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:net'
import {runInNewContext} from 'node:vm'
import {journal} from './journal.mjs'
import {phones} from './phones.mjs'
import {studio} from './studio.mjs'

test('Only revealed cards persist, deduplicated by profile and game',t=>{
 const dir=mkdtempSync(join(tmpdir(),'kennko-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const path=join(dir,'games.json'),store=journal(path)
 assert.throws(()=>store.names(['Blue','blue ']))
 store.begin([{deck:2}],['Kai'])
 const b={turn:'T1',seats:[{name:'Blue',life:40,field:[{name:'Swamp',face:'a'},{name:'Face down'},{name:'Zombie',face:'b',token:true}]}],spells:[{owner:'Blue',name:'Murder',face:'c'}]}
 store.observe(b);store.observe(b);store.finish()
 const next=journal(path)
 const [g]=next.data().games
 assert.ok(g.end)
 assert.deepEqual(g.players,[{deck:2,name:'Kai',life:40,cards:['Swamp','Murder']}])
 assert.equal(next.data().games.length,1)
})
test('Public Forge stack reads only committed names, targets and ability captions',()=>{
 const code=readFileSync(new URL('./public.js',import.meta.url),'utf8')
 const node=textContent=>({textContent})
 const seat={querySelector:()=>node('Blue'),querySelectorAll:()=>[]}
 const stack={dataset:{key:'7',ability:'1'},querySelector:q=>node(({'.who':'Jade','.frame':'Test','.targets':'→ Blue','.desc':'Draw a card'})[q])}
 const document={querySelector:()=>node('Blue'),querySelectorAll:q=>q.startsWith('#match')?[seat,seat]:q==='.pile .stack-item:not(.awaiting)'?[stack]:[]}
 const state=runInNewContext('('+code+')()',{document})
 assert.deepEqual(JSON.parse(JSON.stringify(state.spells)),[{name:'Test',id:'7',ability:true,owner:'Jade',detail:'Draw a card',targets:'Blue'}])
})
test('Separate private controllers enforce seat, refuse duplicate claims and revoke old codes',async t=>{
 const probe=createServer()
 await new Promise(r=>probe.listen(0,'127.0.0.1',r))
 const {port}=probe.address()
 await new Promise(r=>probe.close(r))
 let action
 const remote=phones({seats:()=>['Blue','Amber'],controller:i=>({frame:Buffer.from('seat'+i),prompt:'prompt'+i,serial:1}),input:m=>action=m},port)
 t.after(remote.close)
 const [a,b]=await remote.open(true)
 const post=(seat,op,cookie='')=>fetch(seat.url,{method:'POST',headers:{origin:new URL(a.url).origin,'content-type':'application/json',cookie},body:JSON.stringify({op,seat:1,kind:'left',x:0,y:0})})
 const response=await post(a,'claim'),cookie=response.headers.get('set-cookie').split(';')[0]
 assert.equal((await post(a,'claim')).status,403)
 assert.equal((await post(b,'poll',cookie)).status,403)
 assert.equal((await post(a,'poll',cookie)).status,200)
 await post(a,'input',cookie)
 assert.equal(action.seat,0)
 assert.equal((await fetch(b.url+'?frame=1',{headers:{cookie}})).status,403)
 await remote.release(0)
 assert.equal((await post(a,'poll',cookie)).status,404)
})
test('Host has a tour without private controller snapshots',()=>{
 const d=studio('/local')
 let body
 d.get('/local/studio/tour',{writeHead(){},end(v){body=v}})
 assert.match(body,/Scripted rehearsal/)
 assert.doesNotMatch(body,/async function poll\(/)
 assert.equal(d.get('/local/studio/tour/frame/0',{}),false)
})
