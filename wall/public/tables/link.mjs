// The private line between the wall and one phone. Everybody in the shop shares one public channel, so secret roles,
// hidden boats and taps are sealed: each phone agrees on its own key with the wall (ECDH P-256, then AES-GCM), and
// nobody else can read a message, change it, or send it again. Same file on the wall and on the website.
const CURVE = { name: "ECDH", namedCurve: "P-256" };
const STORE_KEY = "kennko-table-key";
const text = new TextEncoder(), plain = new TextDecoder();
const toB64 = (buf) => { let s = ""; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Browsers only offer this on https and on localhost. */
export const canSeal = () => Boolean(globalThis.crypto?.subtle);

/** A phone keeps its key, so a reload gets its seat back. The wall makes a new one each time it opens. */
export async function makeKeys(store, id = "") {
  const at = `${STORE_KEY}:${id}`; // two people may sign in on one phone
  try {
    const old = JSON.parse(store?.getItem(at) ?? "null");
    if (old?.pub && old.jwk) return { pub: old.pub, priv: await crypto.subtle.importKey("jwk", old.jwk, CURVE, false, ["deriveKey"]) };
  } catch { /* a damaged or blocked store: make a new key */ }
  const pair = await crypto.subtle.generateKey(CURVE, Boolean(store), ["deriveKey"]);
  const pub = toB64(await crypto.subtle.exportKey("raw", pair.publicKey));
  try { store?.setItem(at, JSON.stringify({ pub, jwk: await crypto.subtle.exportKey("jwk", pair.privateKey) })); } catch { /* private mode */ }
  return { pub, priv: pair.privateKey };
}
export async function agree(priv, pub) {
  const other = await crypto.subtle.importKey("raw", fromB64(pub), CURVE, false, []);
  return crypto.subtle.deriveKey({ name: "ECDH", public: other }, priv, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
/** way: "up" from a phone, "down" from the wall, so a message can never be turned around. */
export async function seal(key, way, body) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: toB64(iv), data: toB64(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: text.encode(way) }, key, text.encode(JSON.stringify(body)))) };
}
export async function unseal(key, way, m) {
  return JSON.parse(plain.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(m.iv), additionalData: text.encode(way) }, key, fromB64(m.data))));
}

/** The phone's end. me: { id, name, look }. */
export function createSeat({ send, me, store, now = () => Date.now(), onList, onView, onNote }) {
  let wall = null, key = null, out = 0, seen = 0, closed = false;
  const mine = makeKeys(store, me.id);
  let chain = Promise.resolve();
  const inTurn = (job) => { chain = chain.then(() => (closed ? null : job())).catch(() => { /* not for us, or damaged */ }); return chain; };
  const say = (m) => inTurn(async () => {
    if (!key) return;
    out = Math.max(out + 1, now());
    send("table_msg", { from: (await mine).pub, ...(await seal(key, "up", { n: out, id: me.id, name: me.name, look: me.look, m })) });
  });
  return {
    say,
    /** Tells the wall this phone is still here, and which screen it has, so a lost one is sent again. */
    here: () => say({ t: "here", seen }),
    receive(event, p) {
      if (event === "table_list" && typeof p?.key === "string") return inTurn(async () => {
        if (p.key !== wall) { key = await agree((await mine).priv, p.key); wall = p.key; seen = 0; onView?.(null); say({ t: "here", seen: 0 }); }
        onList?.({ tables: Array.isArray(p.tables) ? p.tables : [], busy: Boolean(p.busy) });
      });
      if (event === "table_view" && key) return inTurn(async () => {
        if (p?.to !== (await mine).pub) return;
        const body = await unseal(key, "down", p);
        if (!(body.n > seen)) return;
        seen = body.n;
        if (body.note) onNote?.(body.note); else onView?.(body.view);
      });
      return chain;
    },
    close() { closed = true; },
  };
}
