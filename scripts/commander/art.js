const palettes=[
 ['#102549','#ffac78','#644875','#132c45','#ffdf91'],
 ['#4e939d','#ffefad','#56947a','#133f36','#fff7d7'],
 ['#332651','#da81ad','#7a568e','#302547','#fff2d1'],
 ['#134370','#8cd7eb','#33729a','#123254','#f8faea'],
 ['#b45132','#ffdf91','#ba6634','#532c35','#fff6c3'],
 ['#161f4f','#51b7ac','#2c6085','#142642','#ffffda']
]
const prints=new Map()
function landscape(name){
 if(prints.has(name))return prints.get(name)
 let seed=17431
 for(const letter of name)seed=(Math.imul(seed,31)+letter.codePointAt(0))>>>0
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 const [sky,horizon,mid,near,sun]=palettes[seed%6],canvas=document.createElement('canvas')
 canvas.width=300;canvas.height=180
 const c=canvas.getContext('2d'),fade=c.createLinearGradient(0,0,0,135)
 fade.addColorStop(0,sky);fade.addColorStop(1,horizon);c.fillStyle=fade;c.fillRect(0,0,300,180)
 const dot=(x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
 const sx=45+random()*210,sy=33+random()*47
 for(let i=0;i<50;i++)dot(random()*300,random()*88,random()*1.1,sun+'99')
 dot(sx,sy,36,sun+'25');dot(sx,sy,27,sun+'50');dot(sx,sy,21,sun)
 const poly=(color,...pts)=>{c.fillStyle=color;c.beginPath();for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);c.closePath();c.fill()}
 const tree=(x,y,h,ink)=>{c.fillStyle=ink;c.fillRect(x-h*.025,y-h,h*.05,h);for(let i=0;i<4;i++){const w=h*(.08+i*.039),t=y-h+h*i*.17;poly(ink,x,t,x-w,t+h*.37,x+w,t+h*.37)}}
 for(let layer=0;layer<3;layer++){
  for(let x=-50;x<350;x+=30+random()*40){
   const y=48+layer*21+random()*34
   poly([mid+'88',mid,near][layer],x-75,145,x,y,x+95,145)
   poly(horizon+'42',x,y,x+95,145,x+27,y+50)
  }
 }
 c.fillStyle=mid;c.fillRect(0,133,300,50)
 for(let i=0;i<95;i++){c.fillStyle=i%2?near+'55':sun+'88';c.fillRect(i%3?random()*300:sx+random()*40-20,135+random()*44,random()*19,1)}
 for(const side of [0,1]){
  c.save();if(side){c.translate(300,0);c.scale(-1,1)}
  poly(near,0,112,100,161,135,180,0,180)
  for(let x=0;x<108;x+=7+random()*10)tree(x,135+x*.37,(1-x/125)*(55+100*random()),near)
  c.restore()
 }
 for(let i=0;i<22;i++)dot(random()*300,110+random()*70,.5+1.3*random(),sun)
 const url=canvas.toDataURL();prints.set(name,url);return url
}
function pic(name,i){
 const face=[6,7,0,4,8,5,2,1,3,9,4,6][i]
 return '<span class="painting" style="background-image:url('+landscape(name)+')">'+(face===undefined?'':'<i style="background-image:var(--face'+face+')"></i>')+'</span>'
}
function printCard(c){
 const r=roster[c.index]
 return '<div class="printcard"><div class=row><b>'+esc(c.name)+'</b><small>'+(r?r.cost+' ⚡':'Kennko')+'</small></div>'+pic(c.name,c.index)+
 (r?'<b>'+r.move+'</b><div class=stat>Attack '+r.hit+' · Guard '+r.block+' · Heal '+r.heal+'</div><div>'+r.text+'</div>':'<small>Table reference · Original landscape</small>')+'</div>'
}
function gallery(type){
 const cats=type==='cats',items=cats?roster:references.map(name=>({name}))
 show('Card gallery','<nav>'+btn('Kennko · '+roster.length,'gallery',-1,'cats',cats?'primary':'')+btn('Reference art · '+references.length,'gallery',-1,'lands',cats?'':'primary')+btn('Print sheets','print',-1,type)+'</nav><p>Original Kennko illustrations. Select a card for a closer look.</p><div class=album>'+items.map((c,i)=>btn(pic(c.name,c.index)+'<b>'+esc(c.name)+'</b>','enlarge',i,type)).join('')+'</div>')
}
function tile(c,p,locked){
 const r=roster[c.index]
 return btn(pic(r.name,r.index)+'<span>'+r.name+' · '+r.cost+'⚡</span>','choose',p,c.id,'tile'+(locked?' dim':''))
}
function arenaPad(u,p){
 const cards=g.demo?.[p]
 return '<div class="pad auto" style="--c:'+colors[p]+'"><div class=row><h3>'+names[p]+' · '+u.life+' ♥</h3><b>'+u.mana+'⚡</b></div>'+
 (g.end||u.out||u.ready?'<p class=note>'+(g.end||(u.out?'Out of battle':'Choice locked'))+'</p>':
 (cards?'<div class=tiles>'+cards.map(c=>tile(c,p,costly(c,u))).join('')+'</div>':'<p class=note>'+g.connected[p]+'</p>')+
 (own(p)?'<div class=row>'+btn('Hand','control',p)+btn('Rest','rest',p)+'</div>':''))+'</div>'
}
const costly=(c,u)=>roster[c.index].cost>u.mana
function arenaZone(u,p){
 const r=u.last
 return '<div class="zone duel '+(u.out?'out':u.ready?'active':'')+'"><div class=row><h3>'+named(p)+' · '+u.life+' ♥</h3><b>'+u.mana+' ⚡</b></div>'+
 '<div class=meta>'+(g.end?'Final':u.out?'Out':u.ready?'Locked':'Choosing')+(u.target!==null?' · Attacks '+names[u.target]:'')+'</div>'+
 (r?'<div class=reveal>'+pic(r.name,r.index)+'<div><b>'+r.name+' → '+names[r.target]+'</b><br>'+r.hit+' dealt · '+r.guard+' blocked<br>Health '+(r.delta>0?'+':'')+r.delta+'</div></div>':'<div class=reveal>'+pic(names[p], [6,7,0,4,8,5][p]===undefined?0:p)+'<div>Pick one card<br>to begin</div></div>')+'</div>'
}
function arenaHand(p){
 const u=g.people[p]
 return '<h2>'+named(p)+' · '+u.life+' ♥ · '+u.mana+' ⚡</h2><p>'+(g.end|| (u.out?'Eliminated':u.ready?'Locked · Waiting for the other seats':'Round '+g.turn+' / 9 · Attacking '+names[u.target]))+'</p>'+
 (!g.end&&!u.out&&!u.ready?'<div class=tiles>'+u.hand.map(c=>tile(c,p,costly(c,u))).join('')+'</div>'+btn('Rest · Block 1, gain 1 extra charge','rest',p,'','line'):'')+
 '<div class=suite>'+btn('Battle log','log')+btn('Rules','guide')+'</div>'
}
function guide(){
 show('Kennko · Night Market','<p>Each seat starts with 12 health, one charge and four cards. Choose a card you can afford. Everyone attacks the next surviving seat in color order.</p><p>All cards reveal together. Guard absorbs hits, healing and recoil apply in the same round. Gain one charge plus card bonuses, then apply drains. Charge caps at three.</p><p>Rest keeps your hand, blocks one and adds one extra charge. Played cards refill automatically. Eliminated seats are skipped.</p><p>The last survivor wins. After nine rounds, the most health wins. Tied leaders draw.</p>'+btn('View all 12 cards','gallery',-1,'cats'))
}

function printSheets(type){
 const w=window.open('','_blank')
 if(!w)throw Error('Allow the print window to open.')
 const items=type==='cats'?roster:references.map(name=>({name}))
 const art=items.map(c=>'<article><h2>'+esc(c.name)+'</h2>'+pic(c.name,c.index)+(c.move?'<h3>'+c.move+' · '+c.cost+' ⚡</h3><b>Attack '+c.hit+' · Guard '+c.block+' · Heal '+c.heal+'</b><p>'+c.text+'</p>':'<h3>Table reference</h3><p>_________________________<br><br>_________________________</p>')+'<footer>KENNKO &nbsp; / &nbsp; '+(c.move?'NIGHT MARKET':'LANDSCAPES')+'</footer></article>').join('')
 const vars=Array.from({length:10},(_,i)=>'--face'+i+':'+getComputedStyle(document.documentElement).getPropertyValue('--face'+i)).join(';')
 w.document.write('<!doctype html><meta charset=utf-8><title>Kennko cards</title><style>:root{'+vars+'}@page{size:A4;margin:9mm}*{box-sizing:border-box;print-color-adjust:exact}body{margin:0;color:#173936;font:12px system-ui;display:grid;grid-template-columns:repeat(3,63mm)}article{width:63mm;height:88mm;border:1px dashed #879496;break-inside:avoid;display:flex;flex-direction:column;justify-content:space-between;text-align:center;padding:3mm}h2{font:700 17px Georgia;margin:0}h3,p{margin:0}footer{letter-spacing:1.4px;font-size:9px;font-weight:bold}.painting{position:relative;display:block;height:33mm;background-size:cover;background-position:center;border-radius:8px}.painting i{position:absolute;inset:8% 0;background-position:center;background-size:contain;background-repeat:no-repeat;image-rendering:pixelated}</style>'+art)
 w.document.close()
 w.setTimeout(()=>w.print(),600)
}
