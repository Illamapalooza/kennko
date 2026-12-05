// Self-contained cafe simulation for filming social media promos and live previews.
// Works identically on the Wall and the Web Live Cafe, supporting both Classic and Doomsday themes.

const DRINKS = [
  "Sea Salt Caramel Oat Latte",
  "Matcha Latte",
  "Strawberry Cloud Soda",
  "Egg Coffee",
  "Vietnamese Latte",
  "Spanish Latte",
  "Vanilla Cloud Latte",
  "Biscoff Latte",
];

const FOODS = ["Empanada", "Cookies", "Fries"];

const CLASSIC_BARISTAS = [
  { name: "Mika", look: { coat: "ginger", hat: "barista-cap", held: "portafilter" } },
  { name: "Koi", look: { coat: "tuxedo", face: "barista-shades", held: "milk-pitcher" } },
];

const DOOMSDAY_BARISTAS = [
  { name: "Doctor Doom", look: { coat: "tuxedo", hat: "doom-hood", face: "doom-mask", neck: "doom-cloak" } },
  { name: "Doombot", look: { coat: "tabby", hat: "doom-hood", face: "doom-mask" } },
];

const CLASSIC_VISITORS = [
  { key: "sim-v-1", name: "Mochi", look: { coat: "calico", hat: "flower-crown", held: "kennko-cup" } },
  { key: "sim-v-2", name: "Boba", look: { coat: "cream", hat: "beanie", held: "croissant" } },
  { key: "sim-v-3", name: "Yuzu", look: { coat: "siamese", face: "round-glasses", neck: "bow-tie" } },
  { key: "sim-v-4", name: "Nori", look: { coat: "black", hat: "crown", neck: "checkered-scarf" } },
];

const DOOMSDAY_VISITORS = [
  { key: "sim-v-1", name: "Iron Cat", look: { coat: "ginger", hat: "iron-helm" } },
  { key: "sim-v-2", name: "Spidey", look: { coat: "tabby", face: "spidey-mask" } },
  { key: "sim-v-3", name: "Wolverine", look: { coat: "tuxedo", hat: "wolverine-mask", held: "wolverine-claws" } },
  { key: "sim-v-4", name: "Magneto", look: { coat: "black", hat: "magneto-helm", neck: "x-cape" } },
  { key: "sim-v-5", name: "Strange", look: { coat: "siamese", neck: "strange-cloak" } },
];

const CLASSIC_NAMES = ["Mika", "Leo", "Sam", "Rina", "Jude", "Tala", "Enzo", "Kaye", "Migs", "Bea"];
const DOOMSDAY_NAMES = ["Tony", "Peter", "Steve", "Thor", "Logan", "Scott", "Remy", "Erik", "Stephen", "Wanda"];

const CLASSIC_LOOKS = [
  { coat: "ginger", hat: "beanie", held: "kennko-cup" },
  { coat: "white", face: "round-glasses", neck: "bandana" },
  { coat: "calico", hat: "flower-crown", held: "croissant" },
  { coat: "tabby", face: "sunnies", neck: "checkered-scarf" },
  { coat: "cream", face: "blush", neck: "bell-collar", held: "fish" },
  { coat: "siamese", hat: "visor", held: "kennko-cup" },
];

const DOOMSDAY_LOOKS = [
  { coat: "ginger", hat: "cap-helm", held: "cap-shield" },
  { coat: "cream", hat: "thor-helm", held: "mjolnir" },
  { coat: "tuxedo", face: "cyclops-visor" },
  { coat: "siamese", held: "gambit-cards" },
  { coat: "white", hat: "iron-helm" },
  { coat: "calico", face: "spidey-mask" },
  { coat: "tabby", hat: "wolverine-mask", held: "wolverine-claws" },
  { coat: "black", neck: "strange-cloak" },
];

const DELIVERY_STAGES = ["placed", "preparing", "ready", "out_for_delivery"];

/**
 * Create a self-driving cafe simulation.
 * @param {{ theme?: string, onUpdate?: (snap: any) => void, intervalMs?: number, now?: () => number }} [opts]
 */
export function createCafeSimulation(opts = {}) {
  let theme = opts.theme === "doomsday" ? "doomsday" : "classic";
  const intervalMs = opts.intervalMs ?? 3600;
  const now = opts.now ?? (() => Date.now());
  const onUpdate = opts.onUpdate ?? (() => {});

  let timer = null;
  let seq = 101;
  let webSeq = 12;
  let tickCount = 0;

  const pick = (arr, i) => arr[i % arr.length];

  function makeItems(i) {
    const items = [{ name: pick(DRINKS, i), qty: 1 }];
    if (i % 3 === 0) items.push({ name: pick(FOODS, i), qty: 1 });
    return items;
  }

  function makeCounterOrder(status, idx) {
    const num = seq++;
    const t = now();
    const names = theme === "doomsday" ? DOOMSDAY_NAMES : CLASSIC_NAMES;
    const looks = theme === "doomsday" ? DOOMSDAY_LOOKS : CLASSIC_LOOKS;
    const look = { ...pick(looks, idx) };
    return {
      id: 1000 + num,
      number: num,
      series: "C",
      label: String(num),
      name: pick(names, idx),
      items: makeItems(idx),
      status,
      channel: "counter",
      fulfilment: "dine_in",
      createdAt: t - (10 - idx) * 1000,
      updatedAt: t,
      look,
      catLook: look,
      _idx: idx,
    };
  }

  function makeDeliveryOrder(stageIdx, idx) {
    const num = webSeq++;
    const t = now();
    const names = theme === "doomsday" ? DOOMSDAY_NAMES : CLASSIC_NAMES;
    return {
      id: 2000 + num,
      number: num,
      series: "W",
      label: `W${num}`,
      name: pick(names, idx + 3),
      items: makeItems(idx + 2),
      status: stageIdx >= 2 ? "serving" : stageIdx === 1 ? "preparing" : "queued",
      channel: "online",
      fulfilment: "delivery",
      prepStatus: DELIVERY_STAGES[stageIdx] ?? "preparing",
      createdAt: t - (10 - idx) * 1000,
      updatedAt: t,
      _stageIdx: stageIdx,
      _idx: idx,
    };
  }

  let orders = [
    makeCounterOrder("serving", 0),
    makeCounterOrder("preparing", 1),
    makeCounterOrder("preparing", 2),
    makeCounterOrder("queued", 3),
    makeCounterOrder("queued", 4),
    makeDeliveryOrder(1, 5),
    makeDeliveryOrder(2, 6),
  ];

  function rethemeOrders() {
    const names = theme === "doomsday" ? DOOMSDAY_NAMES : CLASSIC_NAMES;
    const looks = theme === "doomsday" ? DOOMSDAY_LOOKS : CLASSIC_LOOKS;
    orders = orders.map((o, i) => {
      const look = { ...pick(looks, o._idx ?? i) };
      return {
        ...o,
        name: pick(names, (o._idx ?? i) + (o.fulfilment === "delivery" ? 3 : 0)),
        ...(o.fulfilment === "delivery" ? {} : { look, catLook: look }),
      };
    });
  }

  function snapshot() {
    const t = now();
    const baristaCats = theme === "doomsday" ? DOOMSDAY_BARISTAS : CLASSIC_BARISTAS;
    const baseVisitors = theme === "doomsday" ? DOOMSDAY_VISITORS : CLASSIC_VISITORS;
    const visitors = baseVisitors.map((v) => ({
      key: v.key,
      name: v.name,
      look: { ...v.look },
      endsAt: t + 10 * 60_000,
    }));
    const publicOrders = orders.map(({ _idx, _stageIdx, ...rest }) => rest);
    return {
      now: t,
      theme,
      openNow: true,
      isOpen: true,
      closingTime: "23:00",
      baristas: baristaCats.length,
      baristaCats: baristaCats.map((b) => ({ name: b.name, look: { ...b.look } })),
      orders: publicOrders,
      visitors,
      offline: false,
    };
  }

  function step() {
    tickCount += 1;
    // Advance one counter order through the lifecycle: serving -> done, preparing -> serving, queued -> preparing.
    const next = [];
    let droppedServing = false;
    let promotedPrep = false;
    let promotedQueue = false;

    for (const o of orders) {
      if (o.fulfilment === "delivery") {
        const nextStage = (o._stageIdx ?? 0) + 1;
        if (nextStage < DELIVERY_STAGES.length) {
          next.push({
            ...o,
            _stageIdx: nextStage,
            prepStatus: DELIVERY_STAGES[nextStage],
            status: nextStage >= 2 ? "serving" : nextStage === 1 ? "preparing" : "queued",
          });
        }
        continue;
      }
      if (o.status === "serving" && !droppedServing) {
        droppedServing = true;
        continue; // completed & picked up
      }
      if (o.status === "preparing" && !promotedPrep) {
        promotedPrep = true;
        next.push({ ...o, status: "serving" });
        continue;
      }
      if (o.status === "queued" && !promotedQueue) {
        promotedQueue = true;
        next.push({ ...o, status: "preparing" });
        continue;
      }
      next.push(o);
    }

    // Keep the cafe bustling with 2 queued, 2 preparing, 1-2 serving, and 1-2 deliveries.
    const counterCount = next.filter((o) => o.fulfilment !== "delivery").length;
    if (counterCount < 5) {
      next.push(makeCounterOrder("queued", tickCount + 5));
    }
    const deliveryCount = next.filter((o) => o.fulfilment === "delivery").length;
    if (deliveryCount < 2) {
      next.push(makeDeliveryOrder(0, tickCount + 7));
    }

    orders = next;
    const snap = snapshot();
    onUpdate(snap);
    return snap;
  }

  function setTheme(nextTheme) {
    const resolved = nextTheme === "doomsday" ? "doomsday" : "classic";
    if (resolved === theme) return snapshot();
    theme = resolved;
    rethemeOrders();
    const snap = snapshot();
    onUpdate(snap);
    return snap;
  }

  function start() {
    if (timer) return snapshot();
    const initial = snapshot();
    onUpdate(initial);
    timer = setInterval(step, intervalMs);
    return initial;
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { start, stop, step, setTheme, snapshot };
}
