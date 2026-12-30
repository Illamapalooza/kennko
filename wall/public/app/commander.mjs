// The Android wall accepts only a local Mac address and a spectator path.
export function macOrigin(input) {
  const [ip, port = "8793", ...extra] = input.trim().split(":");
  const parts = ip.split(".");
  if (extra.length || !/^[1-9]\d{0,4}$/.test(port) || +port > 65535 ||
      parts.length !== 4 || parts.some(p => !/^(0|[1-9]\d{0,2})$/.test(p) || +p > 255)) return null;
  const [a,b] = parts.map(Number);
  if (!(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))) return null;
  return "http://" + ip + ":" + port;
}

export function pairingForm(overlay, style) {
  const form = document.createElement("form");
  form.style.cssText = "display:grid;gap:8px";
  form.innerHTML = '<strong>Commander</strong><label>Mac address <input name="host" placeholder="192.168.1.20:8793" required></label><label>Room code <input name="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required></label><button>Show battlefield</button><button value="standby">Prepare for phone start</button><span role="status"></span>';
  const {host, pin} = form.elements;
  const button = form.querySelector("button"), status = form.querySelector("span");
  const standby = form.querySelector('[value="standby"]');
  standby.style.cssText = button.style.cssText = style;
  try { host.value = localStorage.getItem("commander-host") || ""; } catch {}
  form.onsubmit = async event => {
    event.preventDefault();
    const address = host.value.trim(), origin = macOrigin(address);
    if (!origin || !/^\d{6}$/.test(pin.value)) {
      status.textContent = "Enter the local IP and six digits from Host Network Room.";
      return;
    }
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 6000);
    const wait = event.submitter === standby;
    standby.disabled = button.disabled = true;
    status.textContent = "Connecting…";
    try {
      const response = await fetch(origin + "/pair-wall", {
        method: "POST", body: pin.value, credentials: "omit", redirect: "error", signal: abort.signal,
      });
      if (!response.ok) {
        status.textContent = response.status === 429 ? "Wait two seconds and retry." : "Check the code and the open room.";
        return;
      }
      const {watch} = await response.json();
      if (!overlay.isConnected) return;
      const request = new CustomEvent("kennko-show-table", {cancelable:true, detail:{address, watch, wait}});
      if (window.dispatchEvent(request)) {
        status.textContent = "Wall unavailable. Finish the current game or check the Mac.";
        return;
      }
      try { localStorage.setItem("commander-host", address); } catch {}
      overlay.remove();
    } catch {
      status.textContent = "Cannot reach the Mac. Check Wi-Fi and Host Network Room.";
    } finally {
      clearTimeout(timeout);
      pin.value = "";
      standby.disabled = button.disabled = false;
    }
  };
  return form;
}
