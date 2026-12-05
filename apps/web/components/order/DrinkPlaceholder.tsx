import { CupSticker, type CupFlavour, type CupPlate } from '@/components/site/CupSticker'

const PLATES: CupPlate[] = ['yellow', 'pink', 'orange', 'sky']

const FOOD_ART: Array<[string, string]> = [
  ['cookie', '/brand/food-cookies.png'],
  ['empanada', '/brand/food-empanada.png'],
  ['fries', '/brand/food-fries.png'],
]

export function foodArtFor(name: string): string | null {
  const n = name.toLowerCase()
  for (const [needle, src] of FOOD_ART) {
    if (n.includes(needle)) return src
  }
  return null
}

/** Picks the drawn cup's colour from the drink's name, so a matcha looks green and a mocha dark. */
export function cupFlavourFor(name: string): CupFlavour {
  const n = name.toLowerCase()
  if (n.includes('strawberry')) return 'strawberry'
  if (n.includes('matcha')) return 'matcha'
  if (n.includes('choco') || n.includes('mocha')) return 'choco'
  if (n.includes('caramel') || n.includes('honey') || n.includes('vanilla') || n.includes('hojicha') || n.includes('vietnamese')) return 'caramel'
  return 'coffee'
}

/**
 * The item's art when the owner hasn't uploaded a photo: food items use their illustrated food
 * assets from `/brand/`, while drinks get the drawn cup on a seeded plate colour.
 */
export function DrinkPlaceholder({ name }: { name: string }) {
  const foodArt = foodArtFor(name)
  if (foodArt) {
    return (
      <div className="drink-media drink-art" role="img" aria-label={name}>
        <img src={foodArt} alt={name} loading="lazy" />
      </div>
    )
  }
  const seed = [...name].reduce((n, c) => n + c.charCodeAt(0), 0)
  return (
    <div className="drink-media drink-art" role="img" aria-label={name}>
      <CupSticker flavour={cupFlavourFor(name)} plate={PLATES[seed % PLATES.length]} />
    </div>
  )
}
