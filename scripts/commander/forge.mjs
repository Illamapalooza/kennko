import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {existsSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {names} from './rules.mjs'

export function deckFile(name,list,format='commander'){
 if(format==='constructed'){
  if(list.length!==60||list.some(n=>typeof n!=='string'||!n.trim()||/[\r\n]/.test(n)))throw Error('Expected 60 single-line card names')
  const counts=new Map()
  for(const c of list)counts.set(c,(counts.get(c)||0)+1)
  return ['[metadata]','Name='+name,'[Main]',...[...counts].map(([c,n])=>n+' '+c),''].join('\n')
 }
 if(list.length!==100||list.some(c=>typeof c!=='string'||!c.trim()||/[\r\n]/.test(c)))throw Error('Expected 100 single-line card names')
 const [commander,...main]=list,counts=new Map()
 for(const c of main)counts.set(c,(counts.get(c)||0)+1)
 return ['[metadata]','Name='+name,'[Commander]','1 '+commander,'[Main]',...[...counts].map(([c,n])=>n+' '+c),''].join('\n')
}

export function forgeService(){
 let child,ready,url
 return {
  link(){return url},
  stop(){
   if(!child)return Promise.resolve()
   const target=child
   return new Promise(resolve=>{
    const timer=setTimeout(()=>target.kill('SIGKILL'),8000)
    target.once('close',()=>{clearTimeout(timer);resolve()})
    target.kill()
   })
  },
  start(people){
   if(child)return ready
   const root=process.env.KENNKO_FORGE_DIR||fileURLToPath(new URL('../../wall/data/forge',import.meta.url))
   const cwd=root+'/standalone',home=root+(people[0].format==='constructed'?'/profile-intro':process.env.KENNKO_ART_ROOM?'/profile-art':'/profile'),port=process.env.KENNKO_ART_ROOM?36745:36744
   if(!existsSync(cwd+'/res'))throw Error('Install Forge Web in wall/data/forge/standalone first.')
   const jar=readdirSync(cwd).find(f=>/^forge-gui-web-.*-jar-with-dependencies\.jar$/.test(f))
   if(!jar)throw Error('This build has no Forge Web jar.')
   const folder=home+'/Library/Application Support/Forge/decks/'+(people[0].format==='constructed'?'constructed':'commander')
   mkdirSync(folder,{recursive:true,mode:0o700})
   people.forEach(({list},i)=>{
    const name='Kennko '+names[i]
    writeFileSync(folder+'/'+name+'.dck',deckFile(name,list,people[i].format),{mode:0o600})
   })
   child=spawn('java',['-Xmx4096m','-Dio.netty.tryReflectionSetAccessible=true','-Dfile.encoding=UTF-8','-Duser.home='+home,'-Djava.awt.headless=true','-Dforge.web.noBrowser=true','-Dforge.web.port='+port,'-jar',jar],{cwd,env:{...process.env,HOME:home},stdio:['ignore','pipe','pipe']})
   ready=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child?.kill();reject(Error('Forge startup timed out.'))},90000)
    const log=line=>{
     const match=line.match(/Forge web UI: (http:\/\/localhost:3674[45]\/\?token=[^\s]+)/)
     if(match&&Number(new URL(match[1]).port)===port){clearTimeout(timer);url=match[1];resolve(url)}
    }
    for(const stream of [child.stdout,child.stderr])createInterface({input:stream}).on('line',log)
    child.once('error',()=>reject(Error('Could not launch Java. Check the Forge installation.')))
    child.once('close',()=>{
     clearTimeout(timer);child=null;url=null
     reject(Error('Forge stopped. Check Java and whether port 36744 is in use.'))
    })
   })
   return ready
  }
 }
}

export function rehearse(url,count){
 return new Promise((resolve,reject)=>{
  const script=fileURLToPath(new URL('./rehearse.py',import.meta.url))
  const proc=spawn('python3',[script,...names.slice(0,count)],{stdio:['pipe','pipe','ignore']})
  proc.stdin.on('error',()=>{})
  proc.stdin.end(url+'\n')
  proc.stdout.once('data',chunk=>resolve(chunk.toString().trim()==='ready'))
  const fail=()=>reject(Error('Rehearsal requires Chrome and Python 3 with Playwright.'))
  proc.once('error',fail)
  proc.once('close',fail)
 })
}
