import test from "node:test";
import assert from "node:assert/strict";
import { battle as g } from "../public/tables/cat-battle.mjs";
const fresh = () => ({ ...g.init(), draft:false, names:["Blue","Amber"] });
function play(s,i,j) {
  const q=s.round;
  g.act(s,0,{q,i}); g.act(s,1,{q,i:j});
}
test("Cat Battle: charge, block, spend energy and rest",()=>{
  const s=fresh();
  g.act(s,0,{i:2,q:1});
  assert.deepEqual(s.locks,[null,null]);
  play(s,0,0);
  assert.deepEqual(s.hp,[8,8]);
  assert.deepEqual(s.energy,[2,2]);
  play(s,2,1);
  assert.deepEqual(s.hp,[8,8]);
  assert.deepEqual(s.energy,[0,2]);
  g.act(s,1,{i:1,q:3});
  assert.deepEqual(s.locks,[null,null]);
  play(s,0,2);
  assert.deepEqual(s.hp,[4,6]);
  play(s,1,1);
  assert.deepEqual(s.hp,[4,6]);
});
test("Cat Battle: hidden decisions, invalid moves and stale messages",()=>{
  const a=fresh(), b=fresh();
  for(const i of [3,-1,"0",null])g.act(a,0,{i,q:1});
  g.act(a,0,{i:0,q:1});g.act(b,0,{i:1,q:1});
  assert.equal(g.board(a),g.board(b));
  assert.equal(g.phone(a,1),g.phone(b,1));
  g.act(a,0,{i:1,q:1});
  assert.equal(a.locks[0],0);
  g.act(a,1,{i:0,q:1});
  g.act(a,0,{i:1,q:1});
  assert.deepEqual(a.locks,[null,null]);
});
test("Cat Battle: double knockout, nine rounds and a single winner",()=>{
  const a=fresh(),b=fresh(),c=fresh();
  for(let i=0;i<5;i++)play(a,0,0);
  assert.equal(a.over,"Draw!");
  for(let i=0;i<9;i++)play(b,i%2,1-i%2);
  assert.equal(b.over,"Draw!");
  play(c,0,0);play(c,2,0);play(c,0,0);play(c,0,0);
  assert.equal(c.winner,0);
  const end=structuredClone(c); play(c,0,0);assert.deepEqual(c,end);
});

import {createTables} from "../public/tables/tables.mjs";
test("Cat Battle: every trio can play and only three distinct cards can lock",()=>{
  let n=0;
  for(let a=0;a<6;a++)for(let b=a+1;b<7;b++)for(let c=b+1;c<8;c++){
    const s={...g.init(),names:["A","B"]};
    for(const p of [0,1]){
      const tap=pick=>g.act(s,p,{pick,q:s.rev[p]});
      tap(0);g.act(s,p,{ok:1,q:s.rev[p]});assert.equal(s.ready[p],false);
      for(const id of [1,2,a,b,c,99])tap(id);
      assert.deepEqual(s.teams[p],[a,b,c]);
      g.act(s,p,{ok:1,q:s.rev[p]});
    }
    assert.equal(s.draft,false);
    for(let round=1;!s.over;round++){
      assert.ok(round<=9);
      for(const p of [0,1])g.act(s,p,g.bot(s,p));
      assert.ok(s.over||s.round===round+1);
      assert.ok(s.energy.every(x=>x>=0&&x<=2));
    }
    n++;
  }
  assert.equal(n,56);
});
test("Cat Battle: healing, recoil, shields, drains and passive energy",()=>{
  const s=fresh();s.teams=[[3,5,7],[4,6,2]];s.hp=[8,10];
  play(s,3,4);assert.deepEqual(s.hp,[6,8]);assert.deepEqual(s.energy,[1,2]);
  play(s,5,2);assert.deepEqual(s.hp,[4,8]);assert.deepEqual(s.energy,[2,1]);
  play(s,7,6);assert.deepEqual(s.hp,[4,7]);assert.deepEqual(s.energy,[1,2]);
  g.act(s,0,{q:s.round,i:0});assert.equal(s.locks[0],null);
});
test("Cat Battle: collections survive new wall instances, seats and rematches",()=>{
  const data=new Map(), collections={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const people=["alpha","beta"].map(id=>({id,name:"Same name"}));
  for(let visit=0;visit<4;visit++){
    const t=createTables({collections});
    const msg=(i,m)=>t.message(people[i],m);
    const act=(i,a)=>msg(i,{t:"act",a});
    const host=visit%2;
    msg(host,{t:"open",game:"catbattle",plays:true});
    msg(1-host,{t:"join",table:t.list()[0].id});
    msg(host,{t:"start"});act(host,{g:"skip"});
    const room=t.members()[0][1], p=room.players.findIndex(x=>x.id==="alpha");
    assert.equal(room.s.books[p].games,visit);
    if(!visit){
      act(0,{pick:1,q:0});act(0,{pick:7,q:1});
    }
    assert.deepEqual(room.s.teams[p],[0,2,7]);
    assert.deepEqual(room.s.teams[1-p],[0,1,2]);
    if(visit===3){assert.match(t.view(room,"alpha").html,/★ Puto/);break;}
    act(0,{ok:1,q:room.s.rev[p]});act(1,{ok:1,q:0});
    for(let q=1;q<=5;q++){act(0,{i:0,q});act(1,{i:0,q});}
    t.tick(100);msg(host,{t:"again"});act(host,{g:"skip"});
    assert.equal(room.s.draft,true);
    assert.equal(room.s.books[0].games,visit+1);
  }
});

import {season,level,rewards,achievements} from "../public/tables/cat-battle.mjs";
test("Cat Battle: host selects rules before the first lock and old actions expire",()=>{
 const s={...g.init(),names:["Blue","Amber"],boss:1};
 g.act(s,0,{h:"mode",v:1,q:0}); assert.equal(s.mode,0);
 g.act(s,1,{h:"mode",v:1,q:0}); assert.deepEqual(s.hp,[6,6]);
 g.act(s,0,{ok:1,q:0}); assert.equal(s.ready[0],false);
 g.act(s,0,{ok:1,q:1});g.act(s,1,{h:"mode",v:2,q:1});assert.equal(s.mode,1);
 g.act(s,1,{ok:1,q:1});assert.equal(s.draft,false);
 for(let n=0;n<5;n++)play(s,n%2,1-n%2);
 assert.equal(s.round,5); assert.equal(s.over,"Draw!");
 assert.equal(s.books[0].history[0].mode,1);
});
test("Cat Battle: Overdrive recharges after simultaneous spends",()=>{
 const s={...g.init(),names:["A","B"],boss:0};
 g.act(s,0,{h:"mode",v:2,q:0});
 for(let p=0;p<2;p++)g.act(s,p,{ok:1,q:1});
 play(s,2,2);assert.deepEqual(s.hp,[6,6]);assert.deepEqual(s.energy,[1,1]);
});
test("Cat Battle: saved progression, weekly reward once and season change",()=>{
 let data=null;
 for(let n=0;n<18;n++){
  const s=fresh();s.calendar={week:3000,month:season().month};
  g.load(s,0,()=>data);
  play(s,0,0);play(s,2,0);play(s,0,0);play(s,0,0);
  const b=s.books[0];assert.equal(b.xp,(n+1)*15+20);
  assert.equal(b.events,1);assert.equal(b.points,(n+1)*3);
  assert.equal(b.history.length,Math.min(n+1,12));
  assert.equal(rewards(b).length,Math.min(8,Math.floor((n+1)/2)));
  data=JSON.stringify(b);
 }
 const s=fresh();g.load(s,0,()=>JSON.stringify({...JSON.parse(data),month:"2020-01"}));
 assert.equal(s.books[0].points,0);assert.ok(level(s.books[0])>1);
 assert.ok(achievements(s.books[0]).includes("House champion"));
});
