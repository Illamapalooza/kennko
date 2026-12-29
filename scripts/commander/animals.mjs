// The Forge name stays fixed. An illustration belongs to a specific deck.
export const animals=['Capybaras','Ducks','Raccoons','Shiba Inu','Flying foxes','Rabbits']
import titles from './titles.json' with {type:'json'}
import paintings from './paintings.json' with {type:'json'}

// Key by deck and Forge name so copies share art even if the list is reordered.
export function animalArt(c,k){
 const id=paintings[k]?.[c.name]
 if(!Number.isInteger(id))throw Error('Missing illustration for '+c.name+' in deck '+k)
 return id
}
const stories=[
 'Pandan counted the fish before lunch and again after. The numbers disagree. He’s asked the pond to do a recount.',
 'Three sparrows have clearance to land. Zephyr makes one more pass to check the runway for crumbs.',
 'By midnight they’d recovered two buttons, a spoon and a perfectly good ghost. Nobody has come to claim the spoon.',
 'Both pups made excellent points. Biscuit awarded each one half the cushion and took the middle for himself.',
 'Tamarind catches one slice on the way out and the other on the way back. The toaster has asked for a head start.',
 'Clementine set out breakfast for two. By the time she turned around, the queue had reached the lettuce patch.'
]
export function animalStory(c,d,k){
 const alias=titles[k][c.name]
 if(!alias)throw Error('Missing Kennko name for '+c.name)
 return {...d,alias,caption:c.type==='Commander'?stories[k]:''}
}
