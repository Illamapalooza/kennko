import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {phones} from './phones.mjs'
import {validInput} from './studio.mjs'
import {fileURLToPath} from 'node:url'

test('Private deck choice survives launch, readiness and hand access stay seat scoped',async t=>{
 const probe=createServer()
 await new Promise(r=>probe.listen(0,'127.0.0.1',r))
 const {port}=probe.address()
 await new Promise(r=>probe.close(r))
 let action,live=false
 const file=fileURLToPath(new URL('./tokens/spirit.jpg',import.meta.url))
 const room=phones({active:()=>true,input:m=>action=m,controller:i=>live?{hand:[{key:String(i+1),name:'Card '+i,file}]}:null},port)
 t.after(room.close)
 const [a,b]=await room.open(true,{mode:'commander',options:['A','B'],picks:[0,1],seats:['Blue','Amber']})
 const post=(s,op,cookie='',extra={})=>fetch(s.url,{method:'POST',headers:{origin:new URL(a.url).origin,'content-type':'application/json',cookie},body:JSON.stringify({op,...extra})})
 const claim=async s=>(await post(s,'claim')).headers.get('set-cookie').split(';')[0]
 const ca=await claim(a)
 assert.throws(()=>room.lock('commander',[0,1],['A','B']),/choosing/)
 assert.equal((await post(a,'ready',ca,{label:'Sam',deck:8})).status,400)
 assert.equal((await post(a,'ready',ca,{label:'Sam',deck:1})).status,200)
 assert.equal((await post(a,'input',ca,{kind:'pick',key:'1'})).status,409)
 const picks=[0,1],labels=['Blue','Amber']
 room.lock('commander',picks,labels)
 assert.equal((await post(b,'claim')).status,409)
 assert.deepEqual(picks,[1,1])
 assert.deepEqual(labels,['Sam','Amber'])
 room.unlock(false)
 const cb=await claim(b)
 assert.equal((await post(b,'ready',cb,{label:'sam',deck:0})).status,409)
 assert.equal((await post(b,'ready',cb,{label:'Lee',deck:0})).status,200)
 room.lock('commander',picks,labels)
 room.unlock(true)
 assert.ok((await (await post(a,'poll',ca)).json()).starting)
 live=true
 const d=await (await post(a,'poll',ca)).json()
 assert.deepEqual(d.hand,[{key:'1',name:'Card 0'}])
 assert.equal((await fetch(a.url+'?card=2',{headers:{cookie:ca}})).status,404)
 assert.equal((await fetch(b.url+'?card=2',{headers:{cookie:ca}})).status,403)
 assert.equal((await post(a,'input',ca,{kind:'pick',key:'2'})).status,400)
 await post(a,'input',ca,{kind:'pick',seat:1,key:'1'})
 assert.deepEqual(action,{seat:0,kind:'pick',key:'1'})
 assert.ok(validInput(action,2))
 assert.ok(!validInput({...action,key:'x'},2))
})
