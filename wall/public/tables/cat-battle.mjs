// The wall owns both collections and secret moves. Only private markup includes a draft.
export const cards = [
  { name:"Kape", face:6, move:"Quick paw", text:"Deal 2 · Gain 1 energy", hit:2, energy:1 },
  { name:"Mochi", face:7, move:"Cozy guard", text:"Block all · Rest next round", block:4 },
  { name:"Biko", face:0, move:"Power pounce", text:"Deal 4 · Spend 2 energy", hit:4, energy:-2 },
  { name:"Ube", face:4, move:"Sweet sip", text:"Deal 1 · Heal 1 health", hit:1, heal:1 },
  { name:"Turon", face:8, move:"Hot rush", text:"Deal 3 · Lose 1 health", hit:3, recoil:1 },
  { name:"Latte", face:5, move:"Foam shield", text:"Block 2 · Gain 1 energy", block:2, energy:1 },
  { name:"Mango", face:2, move:"Sour swipe", text:"Deal 1 · Drain 1 rival energy", hit:1, drain:1 },
  { name:"Puto", face:1, move:"Soft paw", text:"Deal 1 · Block 1", hit:1, block:1 },
];
export const modes = [
  {name:"Classic", hp:10, rounds:9, start:1, info:"10 HP · 9 rounds"},
  {name:"Blitz", hp:6, rounds:5, start:1, info:"6 HP · 5 rounds"},
  {name:"Overdrive", hp:10, rounds:9, start:2, info:"Full energy at start · Recharge 1 extra each round"}
];
export function season(date=new Date()) {
  const day=Math.floor(date.getTime()/86400000);
  return {month:date.toISOString().slice(0,7),week:Math.floor((day+3)/7)};
}
export const level = b => 1+Math.floor(b.xp/50);
export const achievements = b => [
  b.games>=1 && "First shift", b.wins>=1 && "First win", b.played.every(Boolean) && "Full house",
  b.played.some(v=>v>=3) && "Gold club", b.played.every(v=>v>=3) && "Golden eight",
  b.events>0 && "Weekly winner", b.wins>=10 && "House champion"
].filter(Boolean);
export function rewards(b) {
  return [6,2,4,7,3,1,0,5].slice(0,Math.floor(b.games/2));
}
export const modeOf=s=>modes[s.mode]||modes[0];
const starter = [0,1,2];
const valid = i => Number.isInteger(i) && i>=0 && i<cards.length;
const trio = a => Array.isArray(a) && a.length===3 && a.every(valid) && new Set(a).size===3;
const count = v => Number.isSafeInteger(v) && v>=0 ? v : 0;
function profile(data) {
  return { team: trio(data?.team) ? [...data.team] : [...starter], games:count(data?.games), wins:count(data?.wins),
    xp:count(data?.xp ?? (count(data?.games)*10+count(data?.wins)*5)),
    month:data?.month===season().month?data.month:season().month,
    points:data?.month===season().month?count(data.points):0,
    events:count(data?.events),weekly:count(data?.weekly),
    history:Array.isArray(data?.history)?data.history.filter(h=>h && [0,1,2].includes(h.mode)&&["Win","Loss","Draw"].includes(h.result)&&trio(h.team)&&count(h.round)).slice(0,12):[],
    played:cards.map((_,i)=>count(data?.played?.[i])) };
}
function reason(s,p,i) {
  if (cards[i].block===4 && s.last?.[p]===i) return "Resting for one round";
  if (cards[i].energy<0 && s.energy[p]<-cards[i].energy) return s.teams[p].some(n=>cards[n].energy>0) ? "Use a charging card" : "Gain 1 energy after each round";
  return "";
}
function portrait(i) {
  return `<i class="cat" style="--k:var(--face${cards[i].face})"></i>`;
}
const medal = (s,p,i) => s.books[p].played[i]>=3 ? "★ " : "";
const marked = (s,p,i) => (medal(s,p,i) ? " cb-gold" : "")+(rewards(s.books[p]).includes(i)?" cb-foil":"");
function modeBar(s,p) {
  const current=modeOf(s);
  if(p!==s.boss || s.ready.some(Boolean))return `<small>${current.name} · ${current.info}</small>`;
  return `<div class="cb-modes">${modes.map((m,i)=>`<button aria-pressed="${s.mode===i}" data-a='{"h":"mode","v":${i},"q":${s.rev[p]}}'>${m.name}</button>`).join("")}</div><small>${current.info}</small>`;
}
function picker(s,p) {
  const team=s.teams[p], book=s.books[p], ready=s.ready[p];
  const toggle=`<button class="cb-summary" data-a='{"h":"book","q":${s.rev[p]}}'>${s.reading[p]?"Back to team":"Rewards & history"}</button>`;
  if(s.reading[p]&&!ready) return `<div class="cb-game">${toggle}
    <b>Level ${level(book)} · ${book.xp} XP</b>
    <small>10 XP per match, 5 extra for a win. Level up every 50 XP.</small>
    <b>${book.points} pts this month${s.ranks&&book.games?" · Rank "+s.ranks[p]:""}</b>
    <small>Win 3 points, draw 1. Win ${modes[s.calendar.week%3].name} this week for 20 bonus XP. ${book.weekly===s.calendar.week?"Bonus earned!":""}</small>
    <b>${achievements(book).join(" · ")||"Complete a match for your first badge"}</b>
    <small>Earn a foil every two matches. Gold takes three appearances.</small>
    <p>${rewards(book).map(i=>"✦ "+cards[i].name).join(" · ")||"No foils yet"}</p>
    <b>Recent games</b>${book.history.map(h=>`<small>${modes[h.mode].name} · ${h.result} in ${h.round} rounds</small>`).join("")}</div>`;
  const grid=cards.map((c,i)=>{
    const on=team.includes(i);
    return `<button class="cb-choice cb-${i}${marked(s,p,i)}" aria-pressed="${on}" data-a='{"pick":${i},"q":${s.rev[p]}}'>${portrait(i)}<span><b>${on?"✓ ":""}${medal(s,p,i)}${c.name}</b><small>${c.text}</small><small>${book.played[i]>=3?"Gold · "+book.played[i]+" games":book.played[i]+"/3 to gold"}</small></span></button>`;
  }).join("");
  return `<div class="cb-game">${modeBar(s,p)}<b>Level ${level(book)} · ${book.games} matches · ${book.wins} wins</b>
    <small>${s.unsaved[p]?"Storage unavailable · Session only":`${book.xp} XP · ${book.points} pts this month · ${rewards(book).length}/8 foils`}</small>
    <b>${team.map(i=>cards[i].name).join(" · ")||"Choose your cats"}</b>
    ${ready ? "<p>Team locked · Waiting for your rival</p>" :
    `<button class="cb-lock" ${trio(team)?`data-a='{"ok":1,"q":${s.rev[p]}}'`:"disabled"}>Lock team · ${team.length}/3</button>
    <small>Tap a checked cat to remove it. Pick a replacement below.</small>
    <div class="cb-grid">${grid}</div>${toggle}`}</div>`;
}
function status(s,me) {
  return `<div class="cb-pair">${s.names.slice(0,2).map((n,p)=>`<div class="cb-stat"><b>${p===me?"You":n}</b><span>♥ ${s.hp[p]}/${modeOf(s).hp}</span><span>⚡ ${s.energy[p]}/2</span></div>`).join("")}</div>`;
}
function recap(s) {
  if(!s.last) return "";
  return `<div class="cb-pair">${s.last.map((i,p)=>`<div class="cb-result cb-${i}${marked(s,p,i)}">${portrait(i)}<b>${medal(s,p,i)}${cards[i].name}</b><small>${cards[i].move} · ${s.damage[p]>0?"−"+s.damage[p]:s.damage[p]<0?"+"+(-s.damage[p]):"±0"} HP</small></div>`).join("")}</div>`;
}
function resolve(s) {
  s.last=s.locks;
  s.locks=[null,null];
  const moves=s.last.map(i=>cards[i]);
  s.damage=moves.map((c,p)=>{
    const rival=moves[1-p];
    const hit=Math.max(0,(rival.hit||0)-(c.block||0));
    const health=s.hp[p]-hit-(c.recoil||0)+(c.heal||0);
    // Any three cats can play together. Teams without a charger regenerate passively.
    const passive=(s.teams[p].some(i=>cards[i].energy>0)?0:1)+Number(s.mode===2);
    s.energy[p]=Math.max(0,Math.min(2,s.energy[p]+(c.energy||0)+passive)-(rival.drain||0));
    return s.hp[p]-Math.min(modeOf(s).hp,Math.max(0,health));
  });
  s.hp=s.hp.map((v,p)=>v-s.damage[p]);
  if(!s.hp.includes(0) && s.round<modeOf(s).rounds){s.round++;return;}
  if(s.hp[0]===s.hp[1]) s.over="Draw!";
  else {
    s.winner=Number(s.hp[1]>s.hp[0]);
    s.over=s.names[s.winner]+" wins!";
  }
  s.loot=[];
  s.books.forEach((b,p)=>{
    const {month,week}=s.calendar||season();
    if(b.month!==month){ b.month=month;b.points=0; }
    const win=s.winner===p, draw=s.winner===undefined;
    const weekly=win && week%3===s.mode && b.weekly!==week;
    const xp=10+(win?5:0)+(weekly?20:0);
    if(weekly){ b.weekly=week;b.events++; }
    b.xp+=xp;
    b.points+=win?3:draw?1:0;
    b.history.unshift({mode:s.mode,team:[...s.teams[p]],result:win?"Win":draw?"Draw":"Loss",round:s.round});
    b.history.length=Math.min(12,b.history.length);
    b.games++;
    if(p===s.winner)b.wins++;
    for(const i of s.teams[p]) b.played[i]++;
    const foil=b.games%2===0 && b.games<=16?rewards(b).at(-1):null;
    s.loot[p]=`+${xp} XP · Level ${level(b)}`+(weekly?" · Weekly win!":"")+(foil!==null?" · New foil: "+cards[foil].name:"");
  });
}
export const battle = {
  id:"catbattle", title:"Coffee Shift · Cat Battle", n:[2], time:"2 to 4 min",
  how:"Choose three of eight cats. Tap one each round. Win by knockout or lead on health after nine rounds.",
  init:()=>({mode:0,calendar:season(),hp:[10,10],energy:[1,1],round:1,locks:[null,null],draft:true,reading:[false,false],ready:[false,false],rev:[0,0],
    books:[profile(),profile()],teams:[[...starter],[...starter]],unsaved:[false,false]}),
  load(s,p,read) {
    try { s.books[p]=profile(JSON.parse(read()||"null"));s.teams[p]=[...s.books[p].team]; }
    catch { s.unsaved[p]=true; }
  },
  who:s=>s.over?[]:[0,1].filter(p=>s.draft?!s.ready[p]:s.locks[p]===null),
  act(s,p,a) {
    if(s.over || ![0,1].includes(p)) return;
    if(s.draft){
      if(s.ready[p] || a.q!==s.rev[p])return;
      if(a.h==="book"){s.reading[p]=!s.reading[p];s.rev[p]++;return;}
      if(s.reading[p])return;
      if(a.h==="mode"){
        if(p!==s.boss || s.ready.some(Boolean) || ![0,1,2].includes(a.v) || s.mode===a.v)return;
        s.mode=a.v;
        s.hp.fill(modeOf(s).hp);s.energy.fill(modeOf(s).start);
        s.rev=s.rev.map(n=>n+1);
        return;
      }
      const team=s.teams[p];
      if(a.ok && trio(team)){
        s.ready[p]=true;
        s.books[p].team=[...team];
        s.draft=!s.ready.every(Boolean);
      } else if(valid(a.pick)){
        if(team.includes(a.pick))team.splice(team.indexOf(a.pick),1);
        else if(team.length<3)team.push(a.pick);
        else return;
      } else return;
      s.rev[p]++;
      return;
    }
    if(s.locks[p]!==null || a.q!==s.round || !s.teams[p].includes(a.i) || reason(s,p,a.i))return;
    s.locks[p]=a.i;
    if(!s.locks.includes(null))resolve(s);
  },
  bot(s,p) {
    if(s.draft)return {ok:1,q:s.rev[p]};
    const legal=s.teams[p].filter(i=>!reason(s,p,i));
    return {i:legal[Math.floor(Math.random()*legal.length)],q:s.round};
  },
  say:s=>s.draft?modeOf(s).name:modeOf(s).name+" · "+s.round+"/"+modeOf(s).rounds,
  score:(s,p)=>s.draft?(s.ready[p]?"Ready":"Picking"):s.hp[p]+" HP",
  board(s) {
    const ready=s.names.slice(0,2).map((n,p)=>n+((s.draft?s.ready[p]:s.locks[p]!==null)?" ready":" choosing")).join(" · ");
    if(s.draft)return `<div class="cb-game"><b>Choose three cats on your phone</b><div class="cb-roster">${cards.map((c,i)=>`<div class="cb-result cb-${i}">${portrait(i)}${c.name}</div>`).join("")}</div><small>${ready}</small></div>`;
    const teams=s.teams.map((team,p)=>`<div class="cb-team">${team.map(i=>`<div class="cb-result cb-${i}${marked(s,p,i)}">${portrait(i)}${cards[i].name}</div>`).join("")}</div>`).join("");
    return `<div class="cb-game">${status(s,null)}${s.last?`<small>Round ${s.over?s.round:s.round-1} reveal</small>${recap(s)}`:`<div class="cb-pair cb-lineup">${teams}</div>`}<b>${s.over||ready}</b><small>Knockout or most health after ${modeOf(s).rounds} rounds wins.</small></div>`;
  },
  phone(s,p) {
    if(s.draft&&!s.over)return picker(s,p);
    const open=s.locks[p]===null;
    const hand=s.teams[p].map(i=>{
      const c=cards[i],why=reason(s,p,i);
      return `<button class="cb-${i}${marked(s,p,i)}" ${why?"disabled":`data-a='{"i":${i},"q":${s.round}}'`}>${portrait(i)}<span><b>${medal(s,p,i)}${c.name} · ${c.move}</b><small>${c.text}</small>${why?`<small>${why}</small>`:""}</span></button>`;
    }).join("");
    const gold=s.teams[p].filter(i=>s.books[p].played[i]===3).map(i=>cards[i].name);
    const end=s.unsaved[p]?"Could not save this collection":gold.length?"★ New gold cards · "+gold.join(", "):s.books[p].games+" matches · "+s.books[p].wins+" wins";
    return `<div class="cb-game">${status(s,p)}${recap(s)}<b>${s.over||(open?"Round "+s.round+"/"+modeOf(s).rounds+" · Tap one cat":"Locked in · Waiting for your rival")}</b>${!s.over&&open?hand:""}<small>${s.over?[s.loot?.[p],end].filter(Boolean).join(" · "):modeOf(s).name+" · ♥ Health · ⚡ Energy"}</small></div>`;
  },
};
