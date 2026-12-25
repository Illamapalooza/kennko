/**
 * The wall sends each phone its screen as markup. It is sealed and comes from our own rules, but a page people are
 * signed in to still builds only what the games use: known tags, known attributes, no links, no scripts, no url().
 */
const TAGS = new Set(['DIV', 'P', 'B', 'I', 'S', 'EM', 'SPAN', 'STRONG', 'SMALL', 'H3', 'UL', 'LI', 'BUTTON', 'FORM', 'INPUT', 'FIGURE', 'FIGCAPTION', 'IMG'])
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect'])
const ATTRS = new Set([
  'class', 'role', 'aria-label', 'aria-pressed', 'aria-hidden', 'disabled', 'name', 'maxlength', 'value', 'placeholder', 'autocomplete', 'alt',
  'data-a', 'data-form', 'data-host', 'data-pad', 'data-peek',
  'viewBox', 'd', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'transform', 'opacity',
])
const SAFE_VALUE = /^[^<>]*$/
const SAFE_DREAM_IMG = /^\/dream-cards\/[a-z0-9-]+\.(jpg|jpeg|webp|png)$/
/** Only custom properties, set to a word, a number or another custom property. */
const SAFE_STYLE = /^(\s*--[a-z0-9-]+\s*:\s*(var\(--[a-z0-9-]+\)|[a-z0-9.%-]+)\s*;?)+$/i
const SVG = 'http://www.w3.org/2000/svg'

function copy(from: Node, to: Node, doc: Document) {
  for (const node of Array.from(from.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) to.appendChild(doc.createTextNode(node.textContent ?? ''))
    if (node.nodeType !== Node.ELEMENT_NODE) continue
    const el = node as Element
    const svg = el.namespaceURI === SVG && SVG_TAGS.has(el.tagName)
    if (!svg && !(el.namespaceURI !== SVG && TAGS.has(el.tagName))) continue
    // Only allow bundled local Dream Card images; drop any arbitrary or external <img>.
    if (!svg && el.tagName === 'IMG' && !SAFE_DREAM_IMG.test(el.getAttribute('src') ?? '')) continue
    const made = svg ? doc.createElementNS(SVG, el.tagName) : doc.createElement(el.tagName)
    for (const a of Array.from(el.attributes)) {
      if (a.name === 'src') {
        if (!svg && el.tagName === 'IMG' && SAFE_DREAM_IMG.test(a.value)) made.setAttribute('src', a.value)
      } else if (a.name === 'style' ? SAFE_STYLE.test(a.value) : ATTRS.has(a.name) && SAFE_VALUE.test(a.value) && !/url\(|javascript:/i.test(a.value)) {
        made.setAttribute(a.name, a.value)
      }
    }
    // A button in one of our forms sends it; every other button is only a tap.
    if (el.tagName === 'BUTTON' && !el.closest('form')) made.setAttribute('type', 'button')
    copy(el, made, doc)
    to.appendChild(made)
  }
}

export function cleanMarkup(html: string, doc: Document = document): DocumentFragment {
  const out = doc.createDocumentFragment()
  copy(new DOMParser().parseFromString(html, 'text/html').body, out, doc)
  return out
}
