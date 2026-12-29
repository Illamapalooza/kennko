import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// The artwork uses the token's identity. Forge owns the live stats and abilities.
const labels=['Spirit','Bird','Faerie','Thopter','Cat Bird','Pegasus','Owl','Dragon','Demon','Beast','Elephant','Food','Treasure','Timeless Witness','Zombie','Zombie Army','Zombie Knight','Ogre','Soldier','Cat','Saproling','Cat Beast','Insect','Eldrazi','Human Warrior','Elf Warrior','Token']
const slug=n=>n.toLowerCase().replaceAll(' ','_')
const ids=new Map(labels.map(n=>[slug(n),n]))
export function tokenId(text){
 const value='_'+String(text).toLowerCase().replace(/[^a-z0-9]+/g,'_')+'_'
 return [...ids.keys()].sort((a,b)=>b.length-a.length).find(id=>value.includes('_'+id+'_')&&id!=='token')||'token'
}
export function tokenCard(id){
 const name=ids.get(id)
 if(!name)throw Error('Unknown token')
 const art=readFileSync(new URL('./tokens/'+id+'.jpg',import.meta.url)).toString('base64')
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
 <rect width="600" height="840" rx="38" fill="#456b77"/><rect x="14" y="14" width="572" height="812" rx="28" fill="#fff6df"/>
 <image href="data:image/jpeg;base64,${art}" x="24" y="113" width="552" height="514" preserveAspectRatio="xMidYMid slice"/>
 <g font-family="Arial" fill="#263d55" text-anchor="middle" font-weight="bold"><text x="300" y="82" font-size="48">${name}</text>
 <text x="300" y="694" font-size="29" letter-spacing="6">TOKEN</text><text x="300" y="758" font-size="21" letter-spacing="3">KENNKO</text></g></svg>`
}
export function writeTokens(dir){
 const keys=[...ids.keys()].sort((a,b)=>b.length-a.length)
 for(const id of keys)writeFileSync(join(dir,'token-'+id+'.svg'),tokenCard(id))
 writeFileSync(join(dir,'tokens.json'),JSON.stringify(keys))
}
