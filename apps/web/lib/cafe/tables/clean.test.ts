import { describe, expect, it } from 'vitest'
import { TABLE_GAMES, tableGame, createTables } from '../../../../../wall/public/tables/tables.mjs'
import { cleanMarkup } from './clean'

const html = (s: string) => {
  const box = document.createElement('div')
  box.append(cleanMarkup(s))
  return box.innerHTML
}

describe('the phone only builds what the games use', () => {
  it('drops scripts, handlers, links and outside pictures', () => {
    expect(html('<p onclick="x()">Hi</p><script>x()</script><img src=x onerror=x()><img src="https://evil.example/a.jpg"><a href="javascript:x()">go</a><iframe src="//x"></iframe>')).toBe('<p>Hi</p>')
    expect(html('<img class="card-img" src="/dream-cards/meme-this-is-fine.jpg" alt="Dream card" onerror="x()">')).toBe('<img class="card-img" src="/dream-cards/meme-this-is-fine.jpg" alt="Dream card">')
    expect(html('<svg><script>x()</script><foreignObject><p>x</p></foreignObject><a href="//x"><path d="M0 0"/></a><path d="M1 1" fill="url(//x)"/></svg>')).toBe('<svg><path d="M1 1"></path></svg>')
    expect(html('<form action="//x"><input name="text" type="password"><button formaction="//x">Go</button></form>')).toBe('<form><input name="text"><button>Go</button></form>')
    expect(html('<div style="background:url(//x)"></div><div style="--k:var(--cat0)"></div><div style="--k:url(//x)"></div><div style="position:fixed"></div>')).toBe('<div></div><div style="--k:var(--cat0)"></div><div></div><div></div>')
  })

  it.each((TABLE_GAMES as { id: string; title: string }[]).map((g) => [g.title, g.id]))('keeps everything %s puts on a phone', (_, id) => {
    const g = tableGame(id)!
    const tables = createTables({ now: () => 1e6 })
    const who = (i: number) => ({ id: `c${i}`, name: `Cat ${i}`, look: {} })
    tables.message(who(0), { t: 'open', game: id, plays: true })
    for (let i = 1; i < g.n[0]!; i++) tables.message(who(i), { t: 'join', table: tables.list()[0]!.id })
    tables.message(who(0), { t: 'start' })
    const seen: string[] = []
    const look = () => { for (const [cat, t] of tables.members()) { const v = tables.view(t, cat) as { html?: string; control?: string }; seen.push(v.html ?? '', v.control ?? '') } }
    look()
    tables.message(who(0), { t: 'act', host: true, a: { h: 'begin' } })
    look()
    tables.message(who(0), { t: 'act', host: g.hosted, a: { g: 'skip' } })
    for (let k = 0; k < 6; k++) { look(); tables.message(who(0), { t: 'act', host: true, a: { h: 'skip' } }); tables.tick(200) }
    for (const s of seen.filter(Boolean)) {
      const raw = new DOMParser().parseFromString(s, 'text/html').body, box = document.createElement('div')
      box.append(cleanMarkup(s))
      const shape = (el: Element) => Array.from(el.querySelectorAll('*')).map((e) => `${e.tagName} ${e.getAttributeNames().filter((n) => n !== 'type').sort().map((n) => `${n}=${e.getAttribute(n)}`).join(' ')}`)
      expect(shape(box)).toEqual(shape(raw))
    }
  })
})
