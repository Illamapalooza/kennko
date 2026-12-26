import { findVisitor, sameLook, type CatLook, type Order } from '@kennko/core'

type Visitor = { key: string; name: string; look: CatLook }

/**
 * The visiting cat an order belongs to, or null. The key the order was given wins while that cat is still here;
 * otherwise the cat to look for is the look on the order (with the card's cat name only when it is that same cat),
 * else the card's own cat. The wall feed and "Remove cat" both ask here, so the cat taken out is the cat shown.
 */
export function orderVisitorKey(order: Order, cardCat: { name: string | null; look: CatLook | null } | null, visitors: readonly Visitor[]): string | null {
  if (order.visitorKey && visitors.some((v) => v.key === order.visitorKey)) return order.visitorKey
  const wanted = order.catLook
    ? { look: order.catLook, name: cardCat && sameLook(cardCat.look, order.catLook) ? cardCat.name : null }
    : cardCat
  return wanted ? findVisitor(visitors, wanted) : null
}
