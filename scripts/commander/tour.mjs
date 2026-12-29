import {atelier,catalog} from './atelier.mjs'
import {tips,landMana,borders,manaIcons} from './design.mjs'
import {tokenCard} from './tokens.mjs'
import {readFileSync} from 'node:fs'
const asset=f=>readFileSync(new URL(f,import.meta.url),'utf8')
export function tour(){
 const art={},leaders=catalog.decks.map(d=>d.rows[0][0]),client=atelier('/demo')
 const uri=s=>'data:image/svg+xml;base64,'+Buffer.from(s).toString('base64')
 const lists=[
 ['Forest','Llanowar Visionary','Giant Growth'],
 ['Plains','Island','Hanged Executioner'],
 ['Swamp','Island','Mire Triton'],
 ['Mountain','Swamp','Abrade'],
 ['Forest','Mountain','Beast Within'],
 ['Forest','Plains','Sol Ring']]
 for(const [i,list] of lists.entries())for(const name of [leaders[i],...list]){
  const id=catalog.cards.findIndex(c=>c.name===name),card=catalog.cards[id]
  client.get('/demo/create/face/'+id+'-'+i,{writeHead(){},end(s){art[i+name]={face:uri(s),guide:tips[name]?.join(' ')||card.guide}}})
  if(card.type==='Land')art[i+name].symbol=uri(manaIcons(landMana(name,borders[i])))
 }
 for(const [key,id] of [['1Spirit','spirit'],['5Beast','beast'],['5Soldier','soldier']])art[key]={face:uri(tokenCard(id))}
 const assets=JSON.stringify({art,leaders}).replaceAll('<','\\u003c')
 return asset('studio.html').split('async function poll()')[0]
  .replace('/*BATTLE_CSS*/',()=>asset('battle.css')+asset('tour.css'))
  .replace('/*BATTLE_JS*/',()=>asset('battle.js'))
  +asset('tour.js').replace('DEMO_ASSETS',()=>assets)+'</script>'
}
