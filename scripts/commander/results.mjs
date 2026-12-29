export const profileKey=name=>name.normalize('NFC').trim().toLowerCase()
export function profiles(games){
 const people=new Map()
 for(const game of games)for(const [i,player] of game.players.entries()){
  const key=profileKey(player.name)
  if(!people.has(key))people.set(key,{name:player.name,wins:0,losses:0,draws:0,cards:new Map()})
  const p=people.get(key)
  if(game.result==='draw')p.draws++
  else if(Number.isInteger(game.result)&&game.players[game.result]){
   if(game.result===i)p.wins++
   else p.losses++
  }
  for(const n of player.cards)p.cards.set(player.deck+'|'+n,{n,k:player.deck})
 }
 return [...people.values()].map(p=>({...p,cards:[...p.cards.values()]}))
}
export function resultForSeat(value,count){
 if(value==='draw'||value===null)return value
 if(!Number.isInteger(value)||value<0||value>=count)throw Error('Select a winner, a draw or an unfinished game.')
 return value
}

// Calculate from the journal so corrections also roll back milestones.
export function progress(games,profile){
 const decks=new Map()
 for(const game of games){
  const i=game.players.findIndex(p=>profileKey(p.name)===profileKey(profile.name))
  if(i<0||!(game.result==='draw'||Number.isInteger(game.result)&&game.players[game.result]))continue
  const deck=game.players[i].deck
  const row=decks.get(deck)||{deck,played:0,wins:0}
  row.played++
  if(game.result===i)row.wins++
  decks.set(deck,row)
 }
 const badges=[]
 if(decks.size)badges.push('First match')
 if(profile.wins)badges.push('First win')
 if(decks.size>=3)badges.push('Three decks explored')
 for(const count of [10,25,50,100,200])if(profile.cards.length>=count)badges.push(count+' illustrations')
 const mastery=[...decks.values()].map(d=>({...d,rank:d.played>=10?'Master':d.played>=5?'Regular':'Learner'}))
 return {mastery,badges}
}
