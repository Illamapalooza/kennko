// Order matches the six Commander lists, followed by the two starter lists.
export const guides=[
 ['Easy · First Commander pick','Build up mana with small helpers, then cast one big creature at a time.'],
 ['Easy','Send flying creatures over crowded boards. Keep a blocker back.'],
 ['Intermediate','Trade Zombies in combat and bring them back from the graveyard.'],
 ['Advanced','Encourage rivals to attack one another. Check who can hit you back.'],
 ['Intermediate','Save mana for large flying threats. Protect your life while you build.'],
 ['Intermediate','Make a crowd of tokens, then strengthen the group before attacking.'],
 ['Easy · First game pick','Build a team of Rabbits and use counters to make them bigger.'],
 ['Intermediate','Play an Otter first, then cast spells to boost it before damage.']
].map(([level,plan])=>({level,plan}))

// A pass requires positive evidence from the private prompt AND the public board.
export function quietPass(view,seat){
 if(!view.knownTurn||!view.priority||!view.active||view.active===seat||view.modal||view.result||
    view.stackBusy||!view.choices||/attack|block|damage|target|choose|discard|pay|mulligan|respond|resolve|waiting/i.test(view.prompt))return false
 // Forge offers End Turn alongside OK at ordinary priority stops.
 // Ignore that shortcut in the eligibility check. Only OK can ever be sent.
 const live=view.choices.filter(c=>!c.disabled&&!(c.kind==='cancel'&&/^End Turn$/i.test(c.label)))
 if(live.some(c=>!['ok','opponent','hand','field','enemy','extra','mana'].includes(c.kind)||
    c.flags?.some(f=>f==='playable'||f==='selectable')||c.kind==='mana'&&c.amount>0))return false
 const ok=live.filter(c=>c.kind==='ok')
 return ok.length===1&&/^(pass( priority)?|ok)$/i.test(ok[0].label)
}
