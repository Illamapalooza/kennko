import { createFollower } from "../follow.mjs";
import { createFinder } from "./finder.mjs";
import { loadSfxEnabled, loadTillAddress, wireSettingsShortcut } from "./settings.mjs";
import { handleWallUpdate } from "./update.mjs";

const SAVED_KEY = "kennko-wall-last-till";
const SAVED_THEME_KEY = "kennko-wall-theme";
const DEFAULT_API_URL = "https://kennko-api.vercel.app";

export async function bootApp({ apply, setBoot, setTheme, setSfxMuted, setLink }) {
  let derby = null;
  try {
    const res = await fetch("/derby-config.json");
    if (res.ok) derby = await res.json();
  } catch { /* optional */ }
  let savedTheme = "doomsday";
  try { savedTheme = localStorage.getItem(SAVED_THEME_KEY) || "doomsday"; } catch { /* ignore */ }
  setBoot({ ambient: false, pos: true, boardSize: 5, derby, theme: savedTheme });
  setTheme?.(savedTheme);
  setSfxMuted(!loadSfxEnabled());

  const apiBase = (derby?.apiUrl || DEFAULT_API_URL).replace(/\/+$/, "");
  const pollTheme = async () => {
    try {
      const res = await fetch(`${apiBase}/v1/shop`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data?.cafeTheme === "string" && data.cafeTheme) {
        try { localStorage.setItem(SAVED_THEME_KEY, data.cafeTheme); } catch { /* ignore */ }
        setTheme?.(data.cafeTheme);
      }
    } catch { /* offline or API unreachable: keep current theme */ }
  };
  pollTheme();
  setInterval(pollTheme, 30_000);

  const follower = createFollower({
    baristas: 2,
    board: true,
    now: Date.now,
    onSnapshot: (snap) => apply(snap.state, snap.visit),
  });

  const findPlugin = window.Capacitor?.Plugins?.KennkoFind;
  const finder = createFinder({
    find: () => (findPlugin ? findPlugin.find({ timeoutMs: 5000 }) : Promise.resolve({ none: true })),
    open: (url, handlers) => {
      const es = new EventSource(`${url}/api/wall/events`);
      es.onopen = () => handlers.onUp();
      es.onmessage = (e) => {
        handlers.onFrame();
        try { follower.feed(JSON.parse(e.data)); } catch { /* ignore */ }
      };
      es.onerror = () => {
        es.close();
        follower.down();
        handlers.onDown();
      };
      return { close: () => es.close() };
    },
    saved: {
      get: () => { try { return localStorage.getItem(SAVED_KEY); } catch { return null; } },
      set: (u) => { try { localStorage.setItem(SAVED_KEY, u); } catch { /* ignore */ } },
    },
    manual: loadTillAddress,
    onState: (state, detail) => setLink(state !== "connected", detail || "Reconnecting…"),
  });

  wireSettingsShortcut({
    version: derby?.version ?? "unknown",
    onRetry: () => finder.retry(),
    onSfxChange: (on) => setSfxMuted(!on),
    onCheckUpdate: (btn) => handleWallUpdate(btn),
  });

  finder.start();
}
