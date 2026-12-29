import {writeTokens} from './tokens.mjs'
import {animals,animalArt,animalStory} from './animals.mjs'
import {execFileSync} from 'node:child_process'
import {readFileSync,existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {defaults,face,mascots,borders,starters,tips} from './design.mjs'
const file=name=>new URL(name,import.meta.url)
export const catalog=JSON.parse(readFileSync(file('catalog.json')))
const brand=name=>readFileSync(file('../../wall/public/brand/'+name)).toString('base64')
const assets={cats:mascots.map(c=>'data:image/svg+xml;base64,'+brand('cats/'+c+'.svg')),logo:'data:image/png;base64,'+brand('wordmark-blue.png')}
const intro=JSON.parse(readFileSync(file('intro.json')))
catalog.cards.push(...intro.cards)
catalog.intro=intro.decks
const decks=[...catalog.decks,...catalog.intro]
const paintings = new Map([...starters.keys()].map((name,index)=>[name,'data:image/jpeg;base64,'+readFileSync(file('paintings/'+index+'.jpg')).toString('base64')]))
let guides={}
if(existsSync(file('../../wall/data/forge/standalone/res/cardsfolder/cardsfolder.zip'))){
 try{guides=JSON.parse(execFileSync('python3',[fileURLToPath(file('guides.py'))],{encoding:'utf8'}))}
 catch(err){console.warn('Unable to read local Forge rules',err.message)}
}
// Share small watercolor scenes within each Commander theme. Saved art always wins.
const scenes=Array.from({length:72},(_,i)=>'data:image/jpeg;base64,'+readFileSync(file('storybook/'+i+'.jpg')).toString('base64'))
const counters=Array(6).fill(0)
const lands={Forest:54,Plains:55,Island:56,Swamp:57,Mountain:58}
function scene(c,deck){
 const n=counters[deck]++
 if(c.type==='Commander')return [0,9,19,27,36,45][deck]
 if(c.type==='Land')return lands[c.name]??[60,59,57,62,58,61][deck]
 if(c.type==='Artifact')return c.name==='Sol Ring'?63:64+n%8
 if(deck===2)return [18,20,21,22,23,24,25,26][n%8]
 return deck*9+1+n%8
}
for(const c of catalog.cards){
 const details=guides[c.name]
 if(details){
  c.fullType=details.type
  if(details.loyalty)c.stats='Loyalty '+details.loyalty
  if(details.pt)c.stats=details.pt
 }
 if(!tips[c.name]&&details?.text)c.guide=details.text.replaceAll('{T}','Tap').replaceAll(' •  • ',' • ')
 c.painted=paintings.has(c.name)
 const idx=decks.findIndex(d=>d.rows.some(([name])=>name===c.name))
 c.border=borders[idx]||'G'
 if(idx>=0&&idx<6){
  c.inCommander=true
  if(!paintings.has(c.name)){
   c.book=true
   paintings.set(c.name,scenes[scene(c,idx)])
   c.painted=true
  }
 }
}
const editions=catalog.decks.map(({rows},k)=>{
 const cards=new Map()
 for(const [name] of rows){
  const i=catalog.cards.findIndex(c=>c.name===name),c=catalog.cards[i]
  if(!c)throw Error('Missing card: '+name)
  const index=animalArt(c,k)
  const image='data:image/jpeg;base64,'+readFileSync(file('wildlife/'+index+'.jpg')).toString('base64')
  cards.set(i,{...animalStory(c,defaults(i,name),k),image})
 }
 return cards
})
export function choose(picks,mode='commander'){
 if(mode==='intro'){
  if(!Array.isArray(picks)||picks.length<2||picks.length>6||picks.some(i=>![0,1].includes(i)))throw Error('Choose a starter for each of 2–6 players.')
  return picks.map(i=>({list:intro.decks[i].rows.flatMap(([n,k])=>Array(k).fill(n)),format:'constructed',deck:i+6}))
 }
 if(mode!=='commander')throw Error('Unknown format')
 if(!Array.isArray(picks)||picks.length!==6||picks.some(n=>!Number.isInteger(n)||n<0||n>5))throw Error('Choose a deck for each seat.')
 return picks.map(i=>({deck:i,list:catalog.decks[i].rows.flatMap(([name,count])=>Array(count).fill(name))}))
}
export function validate(i,d){
 if(!Number.isInteger(i)||!catalog.cards[i]||!d||typeof d.alias!=='string'||d.alias.length>72||typeof d.caption!=='string'||d.caption.length>200||!Number.isInteger(d.color)||d.color<0||d.color>5||!Number.isInteger(d.cat)||d.cat<0||d.cat>4||typeof d.image!=='string'||(d.image!==''&&!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(d.image)))throw Error('Check the card name, caption and image.')
 return {alias:d.alias,caption:d.caption,color:d.color,cat:d.cat,image:d.image}
}
export function atelier(root){
 const dir=fileURLToPath(file('../../wall/data/atelier/'))
 const themed=(i,k)=>Number.isInteger(k)&&!!editions[k]?.has(i)
 const card=(i,k)=>join(dir,(themed(i,k)?'animal-'+k+'-':'')+i+'.json')
 const get=(i,k)=>{
  const path=card(i,k)
  if(existsSync(path)){
   const d=validate(i,JSON.parse(readFileSync(path)))
   // Only upgrade the two original seed captions. Keep personal edits and crops.
   if(!themed(i,k)){
    if(catalog.cards[i].name==='Giant Growth'&&d.alias==='Kape’s Extremely Local Shade Initiative'){
     d.alias='Sunspot’s Extremely Local Shade Initiative'
     if(d.caption.startsWith('Kape asked for a little shade'))d.caption=d.caption.replace('Kape','Sunspot')
    }
    if(catalog.cards[i].name==='Rabid Bite'){
     if(d.alias==='The Case of the Unreasonably Long Sandwich')d.alias='Crouton vs. the Unreasonably Long Sandwich'
     if(d.caption.startsWith('The baker offered Latte a bite'))d.caption=d.caption.replace('Latte','Crouton')
    }
   }
   return d
  }
  return editions[k]?.get(i)??{...defaults(i,catalog.cards[i].name),image:paintings.get(catalog.cards[i].name)||''}
 }
 const listing=()=>catalog.cards.map((c,i)=>existsSync(card(i))?get(i).alias||c.name:'')
 const animalListing=()=>editions.map((deck,k)=>Object.fromEntries([...deck.keys()].map(i=>{
  const saved=existsSync(card(i,k))
  return [i,{saved,title:get(i,k).alias||catalog.cards[i].name}]
 })))
 const svg=(i,k)=>face({...catalog.cards[i],border:borders[k]||catalog.cards[i].border,commanderView:k<6,book:themed(i,k)||catalog.cards[i].book},i,get(i,k),assets)
 const ok=(res,type,data)=>{res.writeHead(200,{'Content-Type':type});res.end(data);return true}
 return {
 save(i,d,k){
  if(k!=null&&!themed(i,k))throw Error('Select the matching Commander deck.')
  mkdirSync(dir,{recursive:true,mode:0o700})
  writeFileSync(card(i,k)+'.tmp',JSON.stringify(validate(i,d)),{mode:0o600})
  renameSync(card(i,k)+'.tmp',card(i,k))
 },
 snapshot(players){
  mkdirSync(dir,{recursive:true,mode:0o700})
  for(const [i,c] of catalog.cards.entries())writeFileSync(join(dir,i+'.svg'),svg(i))
  writeTokens(dir)
  const plan={}
  for(const {deck,list} of players){
   for(const n of new Set(list)){
    const i=catalog.cards.findIndex(c=>c.name===n)
    if(i<0)throw Error('Unknown card')
    if(plan[i]===undefined)plan[i]=deck
    writeFileSync(join(dir,deck+'-'+i+'.svg'),svg(i,deck))
   }
  }
  writeFileSync(join(dir,'frames.json'),JSON.stringify({plan,seats:players.map(u=>u.deck),lists:players.map(u=>u.list)}))
  writeFileSync(join(dir,'names.json'),JSON.stringify(catalog.cards.map(c=>c.name)))
  writeFileSync(join(dir,'back.svg'),`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840"><rect width="600" height="840" rx="34" fill="#0055ff"/><rect x="16" y="16" width="568" height="808" rx="26" stroke="white" stroke-width="5" fill="none"/><circle cx="300" cy="420" r="216" fill="#fff8eb"/><image href="${assets.logo}" x="110" y="335" width="380" height="170"/></svg>`)
  return dir
 },
 get(path,res){
  if(!path.startsWith(root+'/create'))return false
  const route=path.slice(root.length+7)
  if(!route)return ok(res,'text/html; charset=utf-8',readFileSync(file('create.html')))
  if(route==='/design.mjs')return ok(res,'text/javascript',readFileSync(file('design.mjs')))
  if(route==='/tokens')return ok(res,'text/css',readFileSync(file('../../packages/tokens/tokens.css')))
  if(route==='/library')return ok(res,'application/json',JSON.stringify({...catalog,assets,saved:listing(),animals,animalCards:animalListing()}))
  const m=route.match(/^\/(design|ref|face)\/(\d+)(?:-([0-7]))?$/)
  if(!m||!catalog.cards[+m[2]])return false
  const i=+m[2]
  if(m[1]==='design')return ok(res,'application/json',JSON.stringify(get(i,Number(m[3]))))
  if(m[1]==='face')return ok(res,'image/svg+xml',svg(i,Number(m[3])))
  const ref=catalog.cards[i].ref
  if(ref.startsWith('https:'))return false
  const src=fileURLToPath(file('../../wall/data/forge/profile/Library/Caches/Forge/pics/cards/'+ref))
  return existsSync(src)&&ok(res,'image/jpeg',readFileSync(src))
 }}
}
