// Zero-dependency Supabase Realtime Broadcast WebSocket client (Phoenix v1 JSON protocol).
// Keeps the wall 100% standalone with no npm install or bundler required.

export function createRealtimeChannel({ supabaseUrl, anonKey, topic = "derby:shop", onBroadcast, onStatus }) {
  if (!supabaseUrl || !anonKey || typeof WebSocket === "undefined") {
    return { send() {}, close() {} };
  }

  const wsBase = supabaseUrl.replace(/^http/i, "ws").replace(/\/+$/, "");
  const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;
  const fullTopic = `realtime:${topic}`;

  let ws = null;
  let ref = 0;
  let hbTimer = null;
  let reconnectTimer = null;
  let attempt = 0;
  let closed = false;
  let joined = false;

  const nextRef = () => String(++ref);

  function sendFrame(frame) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify(frame)); } catch { /* ignore transient send errors */ }
    }
  }

  function scheduleReconnect() {
    if (closed) return;
    clearTimeout(reconnectTimer);
    const delay = Math.min(30_000, 1000 * Math.pow(2, Math.min(attempt++, 5)));
    reconnectTimer = setTimeout(connect, delay);
  }

  function connect() {
    if (closed) return;
    joined = false;
    onStatus?.("connecting");
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      onStatus?.("offline");
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      attempt = 0;
      sendFrame({
        topic: fullTopic,
        event: "phx_join",
        payload: { config: { broadcast: { self: false, ack: false } } },
        ref: nextRef(),
      });
      clearInterval(hbTimer);
      hbTimer = setInterval(() => {
        sendFrame({ topic: "phoenix", event: "heartbeat", payload: {}, ref: nextRef() });
      }, 25_000);
    };

    ws.onmessage = (msg) => {
      let data;
      try { data = JSON.parse(msg.data); } catch { return; }
      if (data.topic === fullTopic && data.event === "phx_reply" && data.payload?.status === "ok") {
        joined = true;
        onStatus?.("connected");
      } else if (data.topic === fullTopic && data.event === "broadcast" && data.payload) {
        onBroadcast?.(data.payload.event, data.payload.payload);
      }
    };

    ws.onclose = () => {
      joined = false;
      clearInterval(hbTimer);
      onStatus?.("offline");
      scheduleReconnect();
    };

    ws.onerror = () => {
      try { ws?.close(); } catch { /* ignore */ }
    };
  }

  connect();

  return {
    send(event, payload) {
      if (!joined) return;
      sendFrame({
        topic: fullTopic,
        event: "broadcast",
        payload: { type: "broadcast", event, payload },
        ref: nextRef(),
      });
    },
    close() {
      closed = true;
      clearInterval(hbTimer);
      clearTimeout(reconnectTimer);
      try { ws?.close(); } catch { /* ignore */ }
    },
  };
}
