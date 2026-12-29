// Forge questions that are not a .dialog. The markup is copied from Forge Web 2.0.17.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const {JSDOM}=createRequire(import.meta.url)('jsdom')
const source=readFileSync(new URL('./controls.js',import.meta.url),'utf8')
function forge(layer){
 const {window}=new JSDOM('<div id="prompt"><p class="message">Waiting for Amber...</p></div><div id="dialog-layer">'+layer+'</div>',{runScripts:'outside-only'})
 // jsdom has no layout: give every element its own row, so a tap can be traced back to it.
 const rows=[...window.document.querySelectorAll('*')]
 window.Element.prototype.getClientRects=()=>[1]
 window.Element.prototype.scrollIntoView=()=>{}
 window.Element.prototype.getBoundingClientRect=function(){return {x:0,y:rows.indexOf(this)*10,width:100,height:10}}
 window.document.elementFromPoint=(x,y)=>rows[Math.floor(y/10)]
 const run=window.eval('('+source+')')
 return {read:()=>JSON.parse(run(null)),tap:index=>{const point=run({index,state:run(null)});return point&&window.document.elementFromPoint(point.x,point.y)}}
}
test('Revealed cards can be acknowledged, and are named, but not picked',()=>{
 const f=forge('<div class="reveal-back on-board"><section class="zone-panel reveal-panel bare" role="dialog"><header><b class="zone-who">Blue reveals</b><span class="zone-count">2 cards</span></header><div class="cards"><div class="card" tabindex="0" data-face="c:Hop to It|BLB"></div><div class="card" tabindex="0" data-face="c:Forest|BLB"></div></div><footer><button class="zone-fold">Show board</button><button class="zone-answer ok primary"><span class="label">OK</span><kbd>Space</kbd></button></footer></section></div>')
 const s=f.read()
 assert.equal(s.modal,true)
 assert.equal(s.prompt,'Blue reveals · Hop to It, Forest')
 assert.deepEqual(s.controls.map(c=>[c.kind,c.label,c.primary]),[['option','OK',true]])
 assert.ok(f.tap(0).matches('.zone-answer.ok'))
})
test('Revealed cards that were folded away can be opened again',()=>{
 const f=forge('<div class="reveal-back minimised"><section class="zone-bar"><b>Blue reveals</b><button class="zone-unfold primary">Show cards</button></section></div>')
 assert.deepEqual(f.read().controls.map(c=>c.label),['Show cards'])
 assert.equal(f.read().prompt,'Blue reveals')
})
test('A card with several abilities offers each one',()=>{
 const f=forge('<div class="backdrop anchored"><div class="card-menu" role="menu"><p class="card-menu-title">Abilities</p><button class="card-menu-item"><kbd>1</kbd><span>Add G</span></button><button class="card-menu-item"><kbd>2</kbd><span>Add W</span></button></div></div>')
 const s=f.read()
 assert.equal(s.prompt,'Abilities')
 assert.deepEqual(s.controls.map(c=>c.label),['Add G','Add W'])
 assert.equal(f.tap(1).textContent,'2Add W')
})
test('Optional costs can be ticked before casting',()=>{
 const f=forge('<div class="backdrop anchored"><div class="card-menu" role="menu"><label class="card-menu-item"><input type="checkbox" checked><span>Offspring</span></label><label class="card-menu-item"><input type="checkbox"><span>Kicker</span></label><div class="card-menu-actions"><button class="primary">Cast</button></div></div></div>')
 assert.deepEqual(f.read().controls.map(c=>[c.label,c.picked,c.primary]),[['Offspring',true,false],['Kicker',false,false],['Cast',false,true]])
})
test('An ordinary dialog still works as before',()=>{
 const f=forge('<div class="backdrop"><div class="dialog"><div class="dialog-head"><h3>Choose one</h3><button class="zone-fold">Show board</button></div><button class="text-option">Draw</button><button class="primary">Done</button></div></div>')
 const s=f.read()
 assert.equal(s.prompt,'Choose one')
 assert.deepEqual(s.controls.map(c=>c.label),['Draw','Done'])
})
