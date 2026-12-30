// The wall's offline copy: keeps the scene's files so the page still opens if the LAN server restarts.
// Saved copies are shown at once and refreshed in the background, so an update arrives on the next open.
// Nothing under /api/ is ever kept (orders, the event streams, the PIN), and neither is any non-GET request.
const CACHE = "kennko-wall-v81";
const SHELL = [
  "/", "/wall.css", "/wall.mjs", "/app/commander.mjs", "/sfx.mjs", "/derby-overlay.mjs", "/rooms.mjs", "/derby-realtime.mjs", "/table-stage.mjs",
  "/tables/tables.css", "/tables/tables.mjs", "/tables/desk.mjs", "/tables/link.mjs", "/tables/sign.mjs", "/tables/faces.mjs", "/tables/strokes.mjs", "/tables/guide.mjs", "/tables/board-games.mjs", "/tables/coffee-shift.mjs", "/tables/cat-battle.mjs", "/tables/charades-words.mjs", "/tables/taboo-words.mjs", "/tables/party-games.mjs", "/tables/catpoly.mjs",
  "/scene/scene.mjs", "/scene/themes.mjs", "/scene/sprites.mjs", "/scene/cats.mjs", "/scene/logic.mjs", "/scene/derby.mjs", "/scene/arcade-list.mjs", "/scene/arcade-bots.mjs", "/scene/micro-games.mjs", "/scene/micro-duel.mjs", "/scene/micro-render.mjs", "/scene/duel-games.mjs", "/scene/tanks.mjs", "/scene/tracks.mjs", "/scene/pickleball.mjs", "/scene/wild.mjs", "/scene/wild-render.mjs", "/scene/smash.mjs", "/scene/smash-render.mjs", "/scene/arcade-render.mjs", "/scene/simulation.mjs",
  "/scene/assets/room-bg.png", "/scene/assets/counter-fg.png", "/scene/assets/table-round.png", "/scene/assets/table-sofa.png", "/scene/assets/table-camp.png",
  "/brand/icon.png", "/brand/wordmark-white.png", "/brand/wordmark-blue.png",
  "/sfx/ready.mp3", "/sfx/join.mp3", "/sfx/preparing.mp3", "/sfx/done.mp3", "/sfx/cat-in.mp3", "/sfx/cat-out.mp3",
];
const STATIC = /\.(html|css|mjs|js|png|jpg|svg|mp3|webmanifest)$/;

self.addEventListener("install", (event) => {
  // One missing file (the pad's, when it is off) must not stop the worker installing.
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.allSettled(SHELL.map((f) => cache.add(f)))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("kennko-wall-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  const isPage = request.mode === "navigate";
  if (!isPage && !STATIC.test(url.pathname) && !url.pathname.startsWith("/brand/")) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = isPage ? url.pathname : request;
      const saved = await cache.match(key);
      const fresh = fetch(request).then((response) => {
        if (response.ok && response.status === 200) cache.put(key, response.clone());
        return response;
      });
      if (saved) { fresh.catch(() => {}); return saved; }
      return fresh;
    }),
  );
});
