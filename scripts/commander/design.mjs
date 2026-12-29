export const borders=['G','WU','UB','BR','RG','GW','WG','UR']
const pigments={G:'#13724b',W:'#efdfa4',U:'#136dd5',B:'#332643',R:'#bd3928'}
export const colors={G:'Green',W:'White',U:'Blue',B:'Black',R:'Red'}
export function frame(code){
 const [a,b]=code.split('').map(k=>pigments[k])
 return b?`<defs><linearGradient id="pair"><stop offset=".42" stop-color="${a}"/><stop offset=".58" stop-color="${b}"/></linearGradient></defs>`:''
}
export const tips={
 'Goreclaw, Terror of Qal Sisma':[
 'While in play  •  Your creature spells with power 4 or more cost 2 less generic mana. You still pay every colored mana symbol.',
 'When this attacks  •  Each creature you control with power 4 or more gets +1/+1 and trample until end of turn.',
 'Trample lets extra damage go past blockers to the defender.'],
 'Gigantosaurus':['No special ability. This creature starts with 10 power and 10 toughness.'],
 'Lovestruck Beast':['This 5/5 can attack only if you control a 1/1 creature. You can first cast Heart’s Desire for one green mana to make a 1/1 white Human token, then cast the Beast from exile later.'],
 'Plains':['Tap this land for one white mana.'],
 'Swamp':['Tap this land for one black mana.'],
 'Island':['Tap this land for one blue mana.'],
 'Forest':['Tap this land to make one green mana. Spend it to play a spell or use an ability.'],
 'Mountain':['Tap this land to make one red mana. Spend it to play a spell or use an ability.'],
 'Colossal Dreadmaw':['Trample  •  After assigning enough damage to defeat its blockers, this attacker can send the rest through to the defender.'],
 'Llanowar Elves':['Tap this creature for one green mana. Usually you must wait until your next turn to do this.'],
 'Elvish Visionary':['When this creature enters the battlefield, draw a card.'],
 'Llanowar Visionary':['Draw a card when this creature enters. You can also tap it for one green mana, usually starting next turn.'],
 'Kalonian Tusker':['No special ability. It deals 3 damage in combat and takes 3 damage in a turn to defeat.'],
 "Garruk's Companion":['Trample  •  After assigning enough damage to defeat its blockers, this attacker can send the rest through to the defender.'],
 'Leatherback Baloth':['No special ability. It deals 4 damage in combat and takes 5 damage in a turn to defeat.'],
 'Giant Growth':['Choose a creature. It gets 3 more power and 3 more toughness until the turn ends. Try this after blockers are chosen.'],
 'Rabid Bite':['Choose one of your creatures and one you don’t control. Yours deals damage equal to its power to the other. The other creature does not hit back.'],
 'Volcanic Dragon':['Flying  •  Only creatures with flying or reach can block it. Haste  •  It can attack the turn it enters.'],
 'Raging Goblin':['Haste  •  This creature can attack the turn it enters.'],
 'Nest Robber':['Haste  •  This creature can attack the turn it enters.'],
 'Goblin Piker':['No special ability. It deals 2 damage in combat. Just 1 damage can defeat it.'],
 'Hill Giant':['No special ability. It deals 3 damage in combat and takes 3 damage in a turn to defeat.'],
 'Goblin Shortcutter':['When this enters, choose a target creature. It can’t block this turn. Play it before you attack.'],
 'Furnace Whelp':['Flying  •  Only creatures with flying or reach can block it. Spend one red mana for +1 power until end of turn. You can repeat this.'],
 'Shock':['Deal 2 damage to any target, such as an opponent or a creature. You can use this during combat.'],
 'Lightning Strike':['Deal 3 damage to any target, such as an opponent or a creature. You can use this during combat.']
}
export const palettes=['#0055ff','#167962','#8945ac','#bc4168','#b3491d','#174967']
export const mascots=['wave-tuxedo','sit-cream','nap-calico','peek-ginger','peek-tabby']
export const starters=new Map([
 [
  "Forest",
  [
   "The Branch Office, Open From Dawn Until Nap",
   "The café finally opened a second branch. You can see the first one from the window if you lean out and look down."
  ]
 ],
 [
  "Llanowar Elves",
  [
   "Kape, Licensed Operator of the Watering Can",
   "One drop for the seedling. One for the soil. Kape poured the rest into his shoe to find out why humans take them off at the door."
  ]
 ],
 [
  "Elvish Visionary",
  [
   "Mochi, Reader of Fortunes and Small Print",
   "Mochi sees a long journey, a mysterious stranger and a change of address. The fish would like a second opinion."
  ]
 ],
 [
  "Llanowar Visionary",
  [
   "Biko, Librarian of the Lending Garden",
   "The manual said to press a leaf between two pages. By Tuesday the book needed pruning and the library had a lawn."
  ]
 ],
 [
  "Colossal Dreadmaw",
  [
   "Turon, Last Surviving Witness to the Picnic",
   "At noon Turon opened his mouth to warn everyone about the ants. By the time he finished yawning, the ants had packed up and left."
  ]
 ],
 [
  "Kalonian Tusker",
  [
   "Latte, Tusked Terror of the Vegetable Patch",
   "Latte was sent outside to eat her greens. She came back wearing them. The distinction matters enormously to Latte."
  ]
 ],
 [
  "Garruk's Companion",
  [
   "Pepper, Senior Tester of Garden Gates",
   "Pepper has tested every entrance to the garden. The gate came in third, behind the hedge and a promising stretch of solid fence."
  ]
 ],
 [
  "Leatherback Baloth",
  [
   "Bun, Fortified Head of Household Linen",
   "The basket was empty when it left the laundry room. It now weighs twelve pounds and growls if you reach for a sock."
  ]
 ],
 [
  "Giant Growth",
  [
   "Sunspot’s Extremely Local Shade Initiative",
   "Sunspot asked for a little shade over his chair. The neighbors now have to check the clock to see if it’s still afternoon."
  ]
 ],
 [
  "Rabid Bite",
  [
   "Crouton vs. the Unreasonably Long Sandwich",
   "The baker offered Crouton a bite from either end. She chose the middle. Both ends have since retained separate counsel."
  ]
 ],
 [
  "Mountain",
  [
   "The Summit Café and Its Downstairs Neighbors",
   "The espresso machine rattles the windows three villages away. The volcano has lodged a formal noise complaint."
  ]
 ],
 [
  "Volcanic Dragon",
  [
   "Mango, Captain of the One-Way Menu",
   "Mango folded the specials into an airplane and caught a warm current. Tonight’s soup is somewhere over the next village."
  ]
 ],
 [
  "Raging Goblin",
  [
   "Pepper, Express Courier for Missing Pastries",
   "The croissant arrived six minutes early and two bites short. Pepper insists that both figures are personal bests."
  ]
 ],
 [
  "Goblin Piker",
  [
   "Latte, Keeper of the Three Sacred Marshmallows",
   "Each camper was allowed one marshmallow. Latte counted herself, her reflection in the kettle and a very convincing shadow."
  ]
 ],
 [
  "Nest Robber",
  [
   "Biko, Visiting Lecturer in Applied Breakfast",
   "Biko promised to return the egg as soon as it hatched. The sparrows have asked for that in writing."
  ]
 ],
 [
  "Goblin Shortcutter",
  [
   "Turon, Installer of Unscheduled Cat Doors",
   "The carpenter quoted three days and a deposit. Turon did the job in half a second and left a stencil of himself."
  ]
 ],
 [
  "Hill Giant",
  [
   "Bun, The Hill That Comes When Called",
   "The village has a lovely view of the sunset, provided nobody opens a tin of sardines on the other side of town."
  ]
 ],
 [
  "Furnace Whelp",
  [
   "Pepper, Apprentice to the Whistling Kettle",
   "The wings are cardboard. The fire is real. The kettle has been trying to tell someone for the last five minutes."
  ]
 ],
 [
  "Shock",
  [
   "Mango and the Unforgivable Spoon",
   "Mango crossed the rug in wool socks and touched a spoon. There are now two forks at her place and an empty seat between them."
  ]
 ],
 [
  "Lightning Strike",
  [
   "Kape, Volunteer Inspector of Tall Roofs",
   "Kape counted three seconds between the flash and the thunder. It took him two to resign and one to get downstairs."
  ]
 ]
])
// Keep the first 20 painting IDs stable for earlier saved cards.
const bloom=[
 [
  "Byrke, Long Ear of the Law",
  "Kape, Chief Inspector of Unauthorized Snacks",
  "Kape seized a dozen scones as evidence. The hearing lasted six minutes. The evidence lasted four.",
  "Attacks without tapping. When this enters, put a +1/+1 counter on each of up to two creatures. Whenever one of your creatures with those counters attacks, double its +1/+1 counters."
 ],
 [
  "Finneas, Ace Archer",
  "Mochi, Director of Coordinated Mischief",
  "The arrow was meant to signal the start of breakfast. Three tables surrendered before it landed.",
  "Attacks without tapping. Can block flyers. When this attacks, give each other Rabbit or token creature you control a +1/+1 counter. Then draw a card if your creatures have 10 or more total power."
 ],
 [
  "Bria, Riptide Rogue",
  "Turon, Architect of the Great Coffee Spill",
  "The cup was clearly marked for one. Turon assumed that meant one passenger and climbed aboard.",
  "Your creatures have prowess. Each noncreature spell you cast gives them +1/+1 until turn ends. It also makes one creature you control unblockable this turn."
 ],
 [
  "Alania, Divergent Storm",
  "Biko, Senior Barista of Questionable Experiments",
  "The first pot tells you the future. The second lets you forget it. Biko has misplaced the labels.",
  "Each turn, for your first instant, first sorcery and first Otter spell other than Alania, you may let an opponent draw a card. If you do, copy that spell. You may choose new targets."
 ],
 [
  "Serra Redeemer",
  "Latte, Patron Saint of Late Breakfasts",
  "The kittens prayed for a sign. A plate of toast came sailing out of the clouds, butter side up.",
  "Flying. Whenever another creature with power 2 or less enters under your control, give it two +1/+1 counters."
 ],
 [
  "Fecund Greenshell",
  "The Tea Room That Missed Its Own Opening",
  "The café was on time. The hill beneath it spotted a particularly nice lettuce and took a detour.",
  "Can block flyers. With 10+ lands, your creatures get +2/+2. When this or another creature with toughness above its power enters under your control, look at your top card. You may put a land into play tapped. Otherwise take the card into hand."
 ],
 [
  "Pileated Provisioner",
  "Pepper, First Class Delivery Only",
  "The baskets arrived at the right address. The pilot is having a wonderful time in the next county.",
  "Flying. When this enters, give one creature you control without flying a +1/+1 counter."
 ],
 [
  "Warren Elder",
  "Bun, Keeper of the Unnecessary Dinner Bell",
  "Everyone was already at the table. Bun rang it anyway. It was the only part of dinner he had rehearsed.",
  "Pay 3 plus one white mana to give all your creatures +1/+1 until the turn ends."
 ],
 [
  "Druid of the Spade",
  "Mango, Acting Minister of Radishes",
  "Mango planted a single seed and appointed a full cabinet. The harvest is expected to feed the cabinet.",
  "While you control a token, this gets +2 power and trample. Extra attack damage can go past blockers."
 ],
 [
  "Treeguard Duo",
  "The Entire Night Shift, Both of Them",
  "One guards the tree from the left. The other guards it from the right. Nobody has checked upstairs.",
  "When this enters, choose one of your creatures. This turn it attacks without tapping and gets +1/+1 for every creature you control."
 ],
 [
  "Clifftop Lookout",
  "Pico, Lookout for Approaching Lunch",
  "Across three valleys and a winding river, Pico spotted a waiter carrying what might be her order.",
  "Can block flyers. When this enters, reveal cards from your deck until you find a land. Put it into play tapped. Put the rest on the bottom in random order."
 ],
 [
  "Burrowguard Mentor",
  "Trotter, Dean of the Single File Academy",
  "The class crossed the log in perfect order. Trotter has decided to end the lesson before anyone turns around.",
  "Power and toughness each equal your creature count, including this one. Trample lets excess attack damage go past blockers."
 ],
 [
  "Colossification",
  "Meringue and the Slightly Oversized Afternoon Nap",
  "Meringue asked for a sunny corner. By the time she got comfortable, the town had amended its zoning laws.",
  "Attach to a creature and tap it when this enters. That creature gets +20/+20 while enchanted."
 ],
 [
  "Rabbit Response",
  "The Emergency Breakfast Rehearsal",
  "At the first sound of the bell, every apron reported for duty. Nobody remembered to bring the cook.",
  "Your creatures get +2/+1 this turn. If you control a Rabbit, look at your top two cards. Put any on the bottom, then reorder the rest on top."
 ],
 [
  "Carrot Cake",
  "Miso’s Highly Defensible Slice of Cake",
  "Miso cut the cake into two equal portions. One for himself and one for whoever was inside the cake.",
  "When this enters and when you sacrifice it, make a white 1/1 Rabbit token and look at your top card. You may put it on the bottom. Pay 2, tap and sacrifice this to gain 3 life."
 ],
 [
  "Repel Calamity",
  "Pogo, Head of Falling Objects",
  "The umbrella came with a lifetime guarantee. Pogo has just noticed the fine print specifies the umbrella’s life.",
  "Destroy one creature with power 4 or more or toughness 4 or more."
 ],
 [
  "Hop to It",
  "Three Compelling Reasons to Pack a Larger Basket",
  "The picnic checklist said to bring three small rolls. By the time the lid opened, they had learned to jump.",
  "Create three white 1/1 Rabbit creature tokens."
 ],
 [
  "Blossoming Sands",
  "The Oasis With a Strict No Shoes Policy",
  "Guests must leave their shoes at the door. Finding the door has become a popular afternoon excursion.",
  "Enters tapped. Gain 1 life when it enters. Tap for one green or one white mana."
 ],
 [
  "Plains",
  "The Windmill at the End of the Tablecloth",
  "The mill turns flour into bread and bread into crumbs. The field mice handle the final stage.",
  "Tap this land for one white mana."
 ],
 [
  "Island",
  "Castaway Cashew’s Extremely Private Island",
  "The brochure promised absolute solitude. The lighthouse keeper would like his rowing boat back.",
  "Tap this land for one blue mana."
 ],
 [
  "Mockingbird",
  "Echo, the Understudy Who Learned to Meow",
  "The bird had the voice down perfectly. The cat became suspicious when his reflection asked for crackers.",
  "Flying. As this enters, you may copy a creature whose mana value is at most the mana you spent on this spell. The copy also counts as a Bird and has flying."
 ],
 [
  "Thieving Otter",
  "Anchovy, Curator of Unattended Seafood",
  "Anchovy rescued a fish from a dangerously hot skillet. The rescue boat is due back without passengers.",
  "Whenever this deals damage to an opponent, draw a card."
 ],
 [
  "Bellowing Crier",
  "Decibel, Official Voice of the Quiet Zone",
  "The harbor voted unanimously for a minute of silence. Decibel spent the next ten minutes explaining the rules.",
  "When this enters, draw a card, then discard a card from your hand."
 ],
 [
  "Waterspout Warden",
  "Spigot, Temporary Manager of the Tide",
  "Spigot turned the tap a quarter turn to the left. The harbor is still trying to put it back.",
  "When this attacks, if another creature entered under your control this turn, this gains flying for the turn."
 ],
 [
  "Alania's Pathmaker",
  "Beacon, Guide to the Scenic Route Home",
  "The lantern is for customers who lose their way. Beacon has been following one of them since Tuesday.",
  "When this enters, set your top card aside in exile. You may play it until the end of your next turn. Normal costs and timing apply."
 ],
 [
  "Coruscation Mage",
  "Fizz, Certified Espresso Technician",
  "The repair manual mentioned a short burst of steam. It failed to mention a short burst of Fizz.",
  "Pay 2 extra as you cast this to create a 1/1 token copy when it enters. Whenever you cast a noncreature spell, this deals 1 damage to each opponent."
 ],
 [
  "Quaketusk Boar",
  "Rocket and the Express Breakfast Service",
  "The café promised delivery before the toast cooled. Nobody specified which wall to come through.",
  "Can attack right away and block flyers. Trample lets extra damage go past blockers when attacking."
 ],
 [
  "Stormcatch Mentor",
  "Static, Collector of Particularly Lively Weather",
  "The forecast called for scattered showers. Static caught something that keeps trying to leave the jar.",
  "Can attack right away. Each noncreature spell you cast gives this +1/+1 this turn. Your instants and sorceries cost 1 less generic mana."
 ],
 [
  "Mind Spring",
  "Earl Grey’s Fountain of Unsolicited Advice",
  "Earl Grey threw in a coin and wished for answers. The fountain sent him the entire reference section.",
  "Choose X as you cast this. Pay X mana plus two blue mana, then draw X cards."
 ],
 [
  "Sword of Vengeance",
  "The Butter Knife of Ancient Grievances",
  "The blade has waited a thousand years for a worthy paw. The toast has been waiting since eight.",
  "Pay 3 during your main phase with an empty stack to equip your creature. It gets +2 power, deals first strike damage, attacks immediately without tapping and can trample over blockers."
 ],
 [
  "Pearl of Wisdom",
  "Lumen and the Very Expensive Reading Lamp",
  "The oyster offered one pearl of wisdom. Lumen asked it to hold still until she finished the chapter.",
  "Draw two cards. Pay 1 less generic mana if you control an Otter."
 ],
 [
  "Charmed Sleep",
  "Siesta’s Appointment With Absolutely Nobody",
  "Siesta booked the hammock for fifteen minutes. The moon has come round twice to ask about overtime.",
  "Enchant a creature. Tap it when this enters. It stays tapped during its controller’s normal untap step."
 ],
 [
  "Flame Lash",
  "Tango, Choreographer of Small Kitchen Fires",
  "Tango described the flames as a flourish. The fire brigade gave the performance a standing evacuation.",
  "Deal 4 damage to any target, such as a creature or an opponent."
 ],
 [
  "Rabid Gnaw",
  "Nori and the Structural Integrity Test",
  "The pier passed every inspection except the one conducted by Nori, who found it pleasantly chewy.",
  "Choose one of your creatures and one you don’t control. Yours gets +1 power this turn, then deals damage equal to its power to the other."
 ],
 [
  "Swiftwater Cliffs",
  "The Terrace With Complimentary White Noise",
  "The view costs extra. The thunder of falling water is included at every table, even the ones inside.",
  "Enters tapped. Gain 1 life when it enters. Tap for one blue or one red mana."
 ]
]
for(const [name,title,caption,guide] of bloom){
 starters.set(name,[title,caption])
 tips[name]=[guide]
}
export const widescreen=new Set([...bloom.map(([name])=>name),'Forest','Mountain','Rabid Bite','Giant Growth'])
export const legends=new Set(bloom.slice(0,4).map(([n])=>n))
const stories=new Map([
 ...starters,
 ['Goreclaw, Terror of Qal Sisma',['Kape, Chief Inspector of Fisheries and Prime Suspect','Kape counted six fish before lunch and five after. He immediately opened an investigation. So far, he’s ruled himself out.']],
 ['Isperia, Supreme Judge',['Mochi, Air Traffic Controller of the Kitchen Window','Three sparrows have been cleared for landing. A fourth has been circling for an hour. Mochi would like to see its boarding pass.']],
 ['Gisa and Geralf',['Biko and Ube, Proprietors of the Nine Lives Lost & Found','They found a life under the sofa, two behind the fridge and one in a box marked “Do not open.” Naturally, they started with the box.']],
 ['Kardur, Doomscourge',['Turon, Impartial Judge of the Great Cushion Dispute','Both parties made excellent points. Turon awarded each cat half the cushion and took the middle for himself.']],
 ['Atarka, World Render',['Latte, First of Her Name and Last to Leave the Toaster','The village hired a dragon to light the ovens. Latte came with the dragon. The dragon went home in April.']],
 ['Emmara, Soul of the Accord',['Mango, Founder of the Secret Society of Second Breakfast','Membership was meant to be exclusive. Then somebody shook the bag. The society now meets in every room at once.']]
])
export function defaults(i,name){
 const [alias,caption]=stories.get(name)||['','']
 return {alias,caption,color:i%6,cat:i%5,image:''}}
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
// Estimate Arial advances so the browser and the headless Forge renderer wrap identically.
function width(s){
 return Array.from(s).reduce((n,x)=>n+(' il.,!‘’|'.includes(x)?.28:'MWmw@'.includes(x)?.9:/[A-Z]/.test(x)?.73:.56),0)
}
export function lines(value,limit){
 const result=[]
 let line=''
 for(const word of value.trim().split(/\s+/u)){
  if(line&&width(line+' '+word)>limit){result.push(line);line=''}
  for(const ch of (line?' ':'')+word){
   if(width(line+ch)>limit){result.push(line);line=''}
   line+=ch
  }
 }
 if(line)result.push(line)
 // Move a few words onto a short final line without splitting a phrase mid-word.
 const last=result.length-1
 if(last>0){
  const words=result[last-1].split(' ')
  while(words.length>1 && width(result[last])<limit*.46){
   const candidate=words.at(-1)+' '+result[last]
   if(width(candidate)>limit||width(words.slice(0,-1).join(' '))<limit*.42)break
   result[last]=candidate
   words.pop()
   result[last-1]=words.join(' ')
  }
 }
 return result
}
function typeset(value,top,height,maxSize,bold,sans=false){
 let size=maxSize,rows
 for(;size>=10;size--){
  rows=lines(value,510/size)
  if(rows.length*size*1.14<=height)break
 }
 return rows.map((row,i)=>{
  const y=top+height/2+(i-(rows.length-1)/2)*size*1.14+size*.33
  const fit=width(row)*size>460?' textLength="508" lengthAdjust="spacingAndGlyphs"':''
  return `<text x="36" y="${y}" font-family="${bold||sans?'Arial':'Georgia,serif'}" font-weight="${bold?'bold':'normal'}" font-size="${size}"${fit}>${xml(row)}</text>`
 }).join('')
}
export function face(c,i,d,assets,only=false){
 const fill=palettes[d.color],title=d.alias||c.name,code=String(i+1).padStart(3,'0')
 const cats=assets.cats[d.cat],x=90+(i*79)%295

 const position={'Volcanic Dragon':0.04,'Goblin Piker':0.1,'Furnace Whelp':0.29,'Giant Growth':0.49,'Forest':0.42,'Mountain':0.5,'Colossal Dreadmaw':0.24,'Llanowar Elves':0.54,'Lightning Strike':0.44}[c.name]??0.5
 const legendary=legends.has(c.name)
 const wide=c.book||widescreen.has(c.name)
 const shift=wide?83:starters.has(c.name) && !only ? (position-.5)*-147 : 0
 const art=d.image?'<image y="'+shift+'" width="560" height="'+(wide?304:470)+'" preserveAspectRatio="xMidYMid slice" href="'+d.image+'"/>':
 `<rect width="560" height="470" fill="${fill}"/>
 <circle cx="${x}" cy="123" r="92" fill="#ffda75"/>
 <path d="M0 273 Q120 ${i%2?135:220} 290 230 T560 185V470H0" fill="#fff" opacity=".28"/>
 <path d="M0 290 Q150 355 310 270 T560 295V470H0" fill="#ffe7ca"/>
 <path d="M0 385 Q130 320 270 369 T560 370V470H0" fill="#ffd4ad"/>
 ${Array.from({length:9},(_,j)=>'<path transform="translate('+((i*17+j*147)%535+10)+' '+(20+((i+j*59)%224))+')" fill="white" d="M0 -11 Q1 0 10 0 Q1 1 0 11 Q-1 1 -10 0 Q-1 0 0 -11"/>').join('')}
 <ellipse cx="280" cy="408" rx="152" ry="20" fill="#0d1b3d" opacity=".12"/>
 <image href="${cats}" x="104" y="73" width="352" height="340" preserveAspectRatio="xMidYMax meet"/>`
 if(only)return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+(wide&&d.image?'0 83 560 304':'0 0 560 470')+'">'+art+'</svg>'
 const codeColor=c.border||'G',accent=pigments[codeColor.at(-1)],rules=tips[c.name] || (c.guide ? [c.guide] : null)
 if(c.inCommander && (c.book || c.commanderView) && rules && c.fullType){
  return commanderCard(c,d,title,code,codeColor,art,assets,rules)
 }
 const extra=wide?62:rules?.length===1 && rules[0].length<=160 ? 82 : 0
 const titleBand=rules?88:99
 const border=codeColor.length===2?'url(#pair)':accent
 const content=rules?rules.map((v,n)=>{
  const spans=rules.length===3?[[422,80],[505,80],[589,54]]:[[418+extra,221-extra]]
  const [y,h]=spans[n]
  return typeset(v,y,h,23,false,true)
 }).join(''):''
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
 ${frame(codeColor)}
 <rect width="600" height="840" rx="35" fill="${border}"/><rect x="14" y="14" width="572" height="812" fill="#fff8eb" rx="24"/>
 <g font-family="Arial,sans-serif" font-weight="bold" fill="#0d1b3d">
 ${typeset(title,16,titleBand-18,32,true)}
 <svg x="21" y="${titleBand}" width="558" height="${rules?240+extra:470}" viewBox="0 0 560 470" preserveAspectRatio="xMidYMid slice">${art}</svg>
 ${legendary?`<g id="paw" fill="#b88735" transform="translate(51 416) rotate(-12)">
 <ellipse cx="-12" cy="-3" rx="3.3" ry="4.6"/><ellipse cx="-5" cy="-10" rx="3.6" ry="5"/>
 <ellipse cx="4" cy="-10" rx="3.6" ry="5"/><ellipse cx="12" cy="-4" rx="3.3" ry="4.6"/>
 <path d="M-10 7Q-3 -9 4 0C14 10 10 13 2 11Q0 10 -4 12Q-13 14 -10 7"/></g>`:''}
 <text x="${legendary?78:36}" y="${rules?362+extra:604}" fill="#193e36" font-size="${legendary?21:24}">${xml(c.type.toUpperCase())}</text>
 <text x="561" y="${rules?362+extra:604}" text-anchor="end" fill="#0d1b3d" font-size="24">${xml(c.mana.replaceAll('}{',' · ').replace(/[{}]/g,''))}</text>
 ${rules?`<rect x="24" y="${376+extra}" width="552" height="${271-extra}" rx="15" fill="white"/>
 <text x="36" y="${407+extra}" font-size="19" letter-spacing="2" fill="${accent}">GAMEPLAY</text>
 ${content}
 <path d="M36 653H564" stroke="${accent}" stroke-width="2"/>`:'<path d="M34 618H566" stroke="#a7bbae" stroke-width="2"/>'}
 <g font-style="italic">${typeset(d.caption||'Kennko Coffee Club',rules?656:621,rules?87:112,22,false)}</g>
 <text x="34" y="762" fill="#55628a" font-size="16" font-weight="normal">Forge · ${xml(c.name)}</text>
 <image href="${assets.logo}" x="32" y="769" width="119" height="49"/>
 <text x="298" y="800" font-size="19" text-anchor="middle">K / ${code}</text>
 <text x="560" y="802" font-size="34" text-anchor="end">${xml(c.stats)}</text></g></svg>`
}

// Printed mana options, not a count of mana available. Forge handles costs and restrictions.
const basicMana={Plains:'W',Island:'U',Swamp:'B',Mountain:'R',Forest:'G'}
const neutralLands=new Set(['Moorland Haunt','Myriad Landscape','Stensia Bloodhall','Vitu-Ghazi, the City-Tree'])
export function landMana(name,border){
 if(Object.hasOwn(basicMana,name))return basicMana[name]
 if(neutralLands.has(name))return 'C'
 if(['Molten Slagheap','Haven of the Spirit Dragon','Holdout Settlement'].includes(name))return 'C'+border
 return border
}
const marks={
 W:['#fff1ad','#854805','M16 2 19 9 26 6 23 13 30 16 23 19 26 26 19 23 16 30 13 23 6 26 9 19 2 16 9 13 6 6 13 9Z'],
 U:['#badeff','#0754a1','M16 3Q7 15 7 19a9 9 0 0 0 18 0Q25 15 16 3M11 18Q12 23 17 24Q10 25 11 18'],
 B:['#e1cfed','#392747','M23 6A12 12 0 1 0 27 23A12 12 0 0 1 23 6M22 8l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z'],
 R:['#ffd2b4','#ae311c','M17 2Q17 9 9 15L8 10Q0 26 15 29Q10 23 17 17Q22 22 19 28Q32 23 23 10L22 15Q22 7 17 2'],
 G:['#c7efce','#14623f','M5 22Q2 6 27 5Q28 30 10 25L22 10 7 27 4 27Z'],
 C:['#e2e7eb','#38485d','M16 2 28 16 16 30 4 16ZM16 9 10 16 16 23 22 16Z']
}
export function manaIcons(code){
 const width=code.length*36
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="36" viewBox="0 0 '+width+' 36">'+[...code].map((m,i)=>{
  const [paper,ink,shape]=marks[m]
  return '<g transform="translate('+(36*i+2)+' 2)"><title>'+(colors[m]||'Colorless')+'</title><circle cx="16" cy="16" r="15.4" fill="'+paper+'" stroke="'+ink+'"/><path fill-rule="evenodd" fill="'+ink+'" d="'+shape+'"/></g>'
 }).join('')+'</svg>'
}

// Commander print and studio views share the same type line and rules.
function commanderCard(c,d,title,code,color,art,assets,rules){
 const commander=c.type==='Commander'
 const pips=c.type==='Land'?landMana(c.name,color):''
 const mana=c.mana.replaceAll('}{',' ').replace(/[{}]/g,'')
 const body=rules.join(' • ')
 const group=commander?'COMMANDER':c.type.toUpperCase()
 const line=c.fullType.replace(/(Creature|Artifact|Enchantment|Planeswalker|Land) /,'$1 — ')
 const typeSize=Math.min(23,Math.floor(518/width(line)))
 const tall=!!d.caption
 const base=tall?625:724
 const height=body.length>320?226:body.length>235?254:302
 const top=height+173
 const accent=pigments[color.at(-1)]
 const label=commander?'◆  '+group:group
 const mSize=Math.min(24,Math.floor(280/Math.max(1,width(mana))))
 const details=typeset(body,top+8,base-top-12,23,false,true)
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
 ${frame(color)}<rect width="600" height="840" rx="35" fill="${color.length>1?'url(#pair)':accent}"/>
 <rect x="14" y="14" width="572" height="812" rx="24" fill="#fff8eb"/>
 <g font-family="Arial" font-weight="bold" fill="#0d1b3d">
 ${typeset(title,18,68,31,true)}
 <svg x="21" y="88" width="558" height="${height}" viewBox="0 0 560 470" preserveAspectRatio="xMidYMid slice">${art}</svg>
 <text x="36" y="${height+119}" font-size="19" letter-spacing="1" fill="${commander?'#966019':'#305343'}">${label}</text>
 ${pips?`<g transform="translate(${564-pips.length*36} ${height+92})">${manaIcons(pips)}</g>`:''}
 <text x="562" y="${height+119}" text-anchor="end" font-size="${mSize}">${xml(mana)}</text>
 <text x="36" y="${height+155}" font-size="${typeSize}">${xml(line)}</text>
 <desc>GAMEPLAY</desc><rect x="24" y="${top}" width="552" height="${base-top}" rx="14" fill="white"/>
 ${details}
 <path d="M36 ${base+4}H564" stroke="${accent}" stroke-width="2"/>
 ${tall?'<g font-style="italic">'+typeset(d.caption,635,93,21,false)+'</g>':''}
 <text x="34" y="756" font-size="17" font-weight="normal">Forge · ${xml(c.name)}</text>
 <image href="${assets.logo}" x="32" y="769" width="119" height="49"/>
 <text x="298" y="800" font-size="19" text-anchor="middle">K / ${code}</text>
 <text x="560" y="802" font-size="32" text-anchor="end">${xml(c.stats)}</text></g></svg>`
}
