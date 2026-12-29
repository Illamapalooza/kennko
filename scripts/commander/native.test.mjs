import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {phones} from './phones.mjs'
import {validInput,studio} from './studio.mjs'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
test('A native tap must match the same Forge decision at click time',()=>{
 let prompt='Keep this hand?'
 const el={getClientRects:()=>[1],getBoundingClientRect:()=>({x:0,y:0,width:100,height:100}),contains:t=>t===el,classList:{contains:()=>true},querySelector:()=>({textContent:'Keep'})}
 const document={querySelectorAll:q=>q==='#prompt .buttons button'?[el]:[],querySelector:q=>q==='#prompt .message'?{textContent:prompt}:null,elementFromPoint:()=>el}
 const fn=runInNewContext('('+readFileSync(new URL('./controls.js',import.meta.url),'utf8')+')',{document,getComputedStyle:()=>({visibility:'visible'})})
 const state=fn(null)
 assert.equal(fn({index:0,state}).x,50)
 prompt='Pass priority?'
 assert.equal(fn({index:0,state}),null)
 assert.equal(validInput({kind:'native',index:0,rev:1,seat:0},6),true)
 assert.equal(validInput({kind:'native',index:-1,rev:1,seat:0},6),false)
})
test('Mac table is host-only and has no spectator alias',()=>{
 const d=studio('/test')
 let body
 const res={writeHead(){},end(b){body=b}}
 d.get('/test/studio/state',res)
 const watch=JSON.parse(body).watch
 assert.equal(d.get(watch+'/table',res),false)
 d.get('/test/studio/table',res)
 assert.match(body,/Private · All six hands visible/)
})
test('Native phone actions are scoped to the authenticated seat and current revision',async t=>{
 const server=createServer()
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const {port}=server.address()
 await new Promise(r=>server.close(r))
 let m
 const p=phones({seats:()=>['Blue','Amber'],controller:i=>({rev:7,choices:[{kind:'hand',label:'private'+i,file:'hidden-path'},{disabled:true}]}),input:v=>m=v},port,'http://127.0.0.1:8111')
 t.after(p.close)
 const [a]=await p.open(true)
 let cookie=''
 const post=(op,rev,index=0)=>fetch(a.url,{method:'POST',headers:{origin:new URL(a.url).origin,cookie,'content-type':'application/json'},body:JSON.stringify({op,rev,index,kind:'native',seat:1})})
 cookie=(await post('claim')).headers.get('set-cookie').split(';')[0]
 const data=await (await post('poll')).text()
 assert.match(data,/private0/)
 assert.doesNotMatch(data,/hidden-path|private1/)
 assert.equal((await post('input',6)).status,409)
 assert.equal((await post('input',7,1)).status,409)
 assert.equal((await post('input',7)).status,200)
 assert.deepEqual(m,{kind:'native',index:0,rev:7,seat:0})
})
test('Opening modal exposes Keep and Mulligan instead of the regular action bar',()=>{
 const buttons=['Keep','Mulligan'].map((textContent,i)=>({getClientRects:()=>[1],firstChild:{textContent},classList:{contains:()=>!i},querySelector:()=>null}))
 const document={querySelector:q=>q.startsWith('#opening')?{}:null,querySelectorAll:q=>q==='#opening .first-answers button'?buttons:[]}
 const fn=runInNewContext('('+readFileSync(new URL('./controls.js',import.meta.url),'utf8')+')',{document,getComputedStyle:()=>({visibility:'visible'})})
 assert.deepEqual(JSON.parse(fn(null)).controls.map(c=>[c.kind,c.label]),[['ok','Keep'],['cancel','Mulligan']])
})
