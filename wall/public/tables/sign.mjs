// Signs what a phone sends in the quick games. Every phone shares one public channel, so without this any of them could
// send the wall a match frame or a "start" in another cat's name. A cat's key is fixed when it joins a lobby.
// Same file on the wall and on the website.
const ALGO = { name: "ECDSA", namedCurve: "P-256" }, HASH = { name: "ECDSA", hash: "SHA-256" };
/** Events in which a phone speaks for one cat. */
export const SIGNED = new Set(["derby_start", "derby_close_lobby", "derby_quit", "derby_show", "derby_input", "player_state", "duel_frame"]);
const enc = new TextEncoder();
const toB64 = (buf) => { let s = ""; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const words = (event, p) => enc.encode(`${event} ${JSON.stringify(p)}`);
const ready = () => Boolean(globalThis.crypto?.subtle);

/** The phone's end. send() keeps the order things were sent in. */
export function createSigner(send) {
  const pair = ready() ? crypto.subtle.generateKey(ALGO, false, ["sign"]) : null;
  let n = 0, chain = Promise.resolve();
  return {
    send(event, payload) {
      chain = chain.then(async () => {
        if (!pair) return send(event, payload);
        if (event === "derby_join") return send(event, { ...payload, key: toB64(await crypto.subtle.exportKey("raw", (await pair).publicKey)) });
        if (!SIGNED.has(event)) return send(event, payload);
        const body = JSON.parse(JSON.stringify({ ...payload, n: (n = Math.max(n + 1, Date.now())) })); // exactly what will arrive
        return send(event, { ...body, sig: toB64(await crypto.subtle.sign(HASH, (await pair).privateKey, words(event, body))) });
      }).catch(() => { /* a frame that could not be signed is only a lost frame */ });
      return chain;
    },
  };
}

/** The wall's end. A cat that joined without a key (a page from before this) is taken at its word, as before. */
export function createChecker() {
  const keys = new Map(); // cat id -> { raw, key }
  const said = new Map(); // key -> the number of its last message, kept when the cat leaves or another phone takes its name
  const heard = (raw, n) => { said.delete(raw); said.set(raw, n); if (said.size > 500) said.delete(said.keys().next().value); };
  return {
    /** Remembers the key of a cat that is not in a lobby yet. False: somebody else already joined as this cat. */
    join(id, raw, seated) {
      const had = keys.get(id);
      if (seated) return !had || had.raw === raw;
      if (typeof raw === "string" && raw.length < 120 && ready()) keys.set(id, { raw, key: crypto.subtle.importKey("raw", fromB64(raw), ALGO, false, ["verify"]).catch(() => null) });
      else keys.delete(id);
      return true;
    },
    /** The payload without its signature, or null when it is not from that cat's phone. */
    async open(event, payload, id) {
      if (!payload || typeof payload !== "object") return null;
      const { sig, ...body } = payload, k = keys.get(id);
      const { n, ...rest } = body;
      if (!k) return rest;
      if (typeof sig !== "string" || !(n > (said.get(k.raw) ?? 0))) return null;
      const key = await k.key;
      if (!key || !(await crypto.subtle.verify(HASH, key, fromB64(sig), words(event, body)))) return null;
      if (!(n > (said.get(k.raw) ?? 0))) return null;
      heard(k.raw, n);
      return rest;
    },
    forget() { keys.clear(); said.clear(); },
  };
}
