import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {progress,profiles,profileKey,resultForSeat} from './results.mjs'
import {dirname} from 'node:path'

// Only retain public cards. A profile can change seat or deck next game.
export function journal(file){
 const db=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{games:[]}
 let game,last,summary
 const list=()=>summary??=profiles(db.games).map(p=>({...p,...progress(db.games,p)}))
 function profile(i){
  const name=game?.players[i]?.name
  return name&&list().find(p=>profileKey(name)===profileKey(p.name))
 }
 function save(){
  summary=undefined
  if(!file)return
  mkdirSync(dirname(file),{recursive:true,mode:0o700})
  writeFileSync(file+'.tmp',JSON.stringify(db),{mode:0o600})
  renameSync(file+'.tmp',file)
 }
 function names(values){
  const clean=values.map(n=>String(n).trim().slice(0,32))
  if(clean.some(n=>!n)||new Set(clean.map(profileKey)).size!==clean.length)throw Error('Choose a different name for each player.')
  return clean
 }
 return {
  data:()=>db,names,profile,
  archive:()=>({games:db.games,profiles:list()}),
  stats(i){
   const p=profile(i)
   return p?{wins:p.wins,losses:p.losses,draws:p.draws,collection:p.cards.length,badges:p.badges,mastery:p.mastery.find(m=>m.deck===game.players[i].deck),revealed:game.players[i].cards.length}:undefined
  },
  correct(start,value){
   const g=db.games.find(g=>g.start===start)
   if(!g||g===game&&!g.end)throw Error('Only completed or stopped matches can be updated.')
   g.result=resultForSeat(value,g.players.length)
   g.source='host'
   save()
  },
  complete(outcome,colors){
   if(!game||game.end||!game.turn)return
   const result=outcome==='draw'?'draw':colors.indexOf(outcome)
   if(result!==-1){
    game.result=resultForSeat(result,game.players.length)
    game.source='Forge'
    game.end=new Date().toISOString()
    save()
   }
  },
  begin(players,labels){
   const people=names(labels)
   if(players.length!==people.length)throw Error('Missing players')
   game={start:new Date().toISOString(),players:players.map(({deck},i)=>({name:people[i],deck,cards:[]}))}
   last=''
  },
  observe(b){
   if(!game||game.end||b?.seats.length!==game.players.length)return
   if(!game.turn)db.games.unshift(game)
   game.turn=b.turn||'Opening'
   game.players.forEach((p,i)=>{
    const seat=b.seats[i]
    p.life=seat.life
    for(const c of [...seat.field,...(b.spells||[]).filter(s=>s.owner===seat.name)]){
     if(c.face&&!c.token&&!p.cards.includes(c.name))p.cards.push(c.name)
    }
   })
   const key=JSON.stringify(game)
   if(key!==last){save();last=key}
  },
  finish(){
   if(game?.turn&&!game.end){game.end=new Date().toISOString();save()}
   game=null
  }
 }
}
