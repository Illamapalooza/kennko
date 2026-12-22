export type StockFormFields = {
  name: string
  unit: string
  drinksPerPack: string
  /** On an edit, what the page showed when it opened: unchanged is not sent, so newer learning is kept. */
  drinksPerPackWas?: string
  usualPacks: string
  lowPacks: string
  /** Blank on an edit: leave the estimate alone. */
  onHandPacks: string
  itemIds: string[]
  useOptionIds: string[]
  skipOptionIds: string[]
}

type Parsed =
  | { ok: false; message: string }
  | {
      ok: true
      body: {
        name: string
        unit: string
        drinksPerPack: number | null
        usualPacks: number
        lowPacks: number
        onHandPacks: number | null
        itemIds: string[]
        useOptionIds: string[]
        skipOptionIds: string[]
      }
    }

const number = (text: string): number | null => (/^\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : null)
const packs = (text: string, min: number): number | null => {
  const n = number(text)
  return n !== null && n >= min && n <= 1000 && Number.isInteger(n * 2) ? n : null
}

/** The owner's form as typed, turned into what the API takes, or the first thing to fix. */
export function parseStockForm(form: StockFormFields, isNew: boolean): Parsed {
  const fail = (message: string): Parsed => ({ ok: false, message })
  const name = form.name.trim()
  if (!name || name.length > 40) return fail('Give it a name, like Milk (up to 40 letters).')
  const unit = form.unit.trim().toLowerCase()
  if (!unit || unit.length > 20) return fail('Say what it is bought in, like carton, bag or bottle.')
  const drinksPerPack = number(form.drinksPerPack)
  if (drinksPerPack === null || drinksPerPack < 0.1 || drinksPerPack > 10_000) return fail(`Guess how many drinks one ${unit} makes. A rough number is fine.`)
  const usualPacks = packs(form.usualPacks, 0.5)
  if (usualPacks === null) return fail('How many you usually buy must be a number like 12.')
  const lowPacks = packs(form.lowPacks, 0.5)
  if (lowPacks === null) return fail('Low must be a whole or half number, like 1 or 1.5.')
  const blank = form.onHandPacks.trim() === ''
  const onHandPacks = blank ? null : packs(form.onHandPacks, 0)
  if (blank ? isNew : onHandPacks === null) return fail('Say roughly how many are there now, like 3 or 2.5.')
  if (form.itemIds.length === 0 && form.useOptionIds.length === 0) return fail('Choose at least one drink or add-on that uses it.')
  return {
    ok: true,
    body: { name, unit, drinksPerPack: !isNew && form.drinksPerPack === form.drinksPerPackWas ? null : drinksPerPack, usualPacks, lowPacks, onHandPacks, itemIds: form.itemIds, useOptionIds: form.useOptionIds, skipOptionIds: form.skipOptionIds },
  }
}
