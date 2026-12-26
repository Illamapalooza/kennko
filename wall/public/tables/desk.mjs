// The wall's end of the line: opens what phones send, gives it to the tables, and sends each phone its own screen.
import { agree, makeKeys, seal, unseal } from "./link.mjs";
import { createTables } from "./tables.mjs";

const PHONES_MAX = 300, MESSAGE_MAX = 90_000, CLOCK_SLACK_MS = 1500, LIST_EVERY_MS = 20_000, ANSWER_MS = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createDesk({ send, now = () => Date.now(), wallFree, onResult, onSound, keepResult = false, keep = null }) {
  const mine = makeKeys(null), phones = new Map(), results = new Map();
  let count = 0, listed = "", listedAt = 0, asked = false, chain = Promise.resolve(), queue = 0;
  const tables = createTables({ now, wallFree, onSound, keep, onResult: (r, id) => { if (keepResult) results.set(id, r); onResult?.(r); } });
  const inTurn = (job) => { queue++; chain = chain.then(job).catch(() => { /* junk on a public channel is normal */ }).finally(() => { queue--; }); return chain; };

  /** The phone that holds a cat's seat. Another phone cannot speak for that cat until it leaves. */
  const holder = (id) => [...phones.values()].find((p) => p.id === id && p.at_table);
  async function phoneOf(pub) {
    let p = phones.get(pub);
    if (p) return p;
    if (phones.size >= PHONES_MAX) for (const [k, x] of phones) if (!x.at_table) { phones.delete(k); break; }
    p = { pub, id: null, key: await agree((await mine).priv, pub), last: 0, sent: 0, json: null, ends: null, at_table: false };
    phones.set(pub, p);
    return p;
  }
  async function tell(p, body) { p.sent = ++count; send("table_view", { to: p.pub, ...(await seal(p.key, "down", { n: p.sent, ...body })) }); }

  async function sendList(force) {
    const body = { tables: tables.list() }, json = JSON.stringify(body);
    const age = now() - listedAt;
    if (json === listed && age < (force || asked ? ANSWER_MS : LIST_EVERY_MS)) { asked ||= force; return; } // many phones ask at once: one answer a moment later is enough
    asked = false; listed = json; listedAt = now();
    send("table_list", { key: (await mine).pub, busy: false, ...body }); // busy: older pages wait for the wall when it is true
  }
  /** Sends a phone its screen again only when something on it changed. The clock runs on the phone. */
  async function sendViews() {
    const at = new Map(tables.members());
    for (const id of results.keys()) if (![...at.values()].some((t) => t.id === id)) results.delete(id);
    for (const p of phones.values()) {
      const t = p.id && p.at_table ? at.get(p.id) : null;
      if (!t) { if (p.at_table) { p.at_table = false; p.json = null; await tell(p, { view: null }); } continue; }
      const view = tables.view(t, p.id), left = tables.clock(t), ends = left === null ? null : now() + left, result = t.phase === "over" ? results.get(t.id) : null;
      if (result?.entries.some((e) => e.customerId === p.id)) view.result = result;
      const json = JSON.stringify(view), late = ends === null || p.ends === null ? ends !== p.ends : Math.abs(ends - p.ends) > CLOCK_SLACK_MS;
      if (json === p.json && !late) continue;
      p.json = json; p.ends = ends;
      await tell(p, { view: { ...view, left } });
    }
  }
  const flush = async () => { await sendList(false); await sendViews(); };

  async function hear(m) {
    if (typeof m?.from !== "string" || m.from.length > 120 || typeof m.data !== "string" || m.data.length > MESSAGE_MAX) return;
    const p = await phoneOf(m.from), body = await unseal(p.key, "up", m);
    if (!(body.n > p.last) || !UUID.test(body.id ?? "") || !body.m || typeof body.m !== "object") return;
    p.last = body.n;
    const other = holder(body.id);
    if (other && other !== p) { if (body.m.t !== "here") await tell(p, { note: "Your cat is already at a table on another phone." }); return; }
    if (p.at_table && p.id !== body.id) return;
    p.id = body.id;
    const seated = () => tables.members().some(([id]) => id === p.id);
    if (body.m.t === "here" && body.m.seen !== p.sent) p.json = null;
    const no = tables.message({ id: body.id, name: body.name, look: body.look }, body.m);
    const had = p.at_table; p.at_table = seated() || had;
    if (body.m.t === "here" && !p.at_table && body.m.seen !== p.sent && p.sent) await tell(p, { view: null });
    if (no) await tell(p, { note: no });
    await flush();
  }
  return {
    tables,
    receive(event, payload) {
      if (event === "table_ping") return inTurn(() => sendList(true));
      if (event === "table_msg" && queue < 200) return inTurn(() => hear(payload));
      return chain;
    },
    tick(dt) { tables.tick(dt); if (queue < 5) inTurn(flush); return chain; },
    /** The channel is (back) up: whatever was said before may have reached nobody. */
    announce() { return inTurn(() => { listed = ""; return sendList(true); }); },
    settled: () => chain,
  };
}
