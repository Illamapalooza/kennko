import {serve} from './server.mjs'
import {spawn} from 'node:child_process'
process.env.KENNKO_ART_ROOM='1'
const room=await serve({port:8802,lanPort:8803})
console.log(room.url+'/create')
if(process.argv.includes('--open'))spawn('open',['-a','Google Chrome',room.url+'/create'])
