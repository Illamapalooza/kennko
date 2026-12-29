# Forge Commander on the Mac

Open the Kennko Commander room. If the server is stopped, run Start-Commander-Room.command and keep Terminal open. Reload any old tabs. If you see Night Market, choose New table → New green lists in the main room. This resets the manual game.

## Mac rehearsal

Choose Forge → Rehearse 6 on Mac. Wait for six private Chrome windows. Switch windows with Command and the backtick key. On Blue, press Play once everyone is ready. If setup pauses, finish using the lobby steps below. Forge prompts one player at a time for decisions such as mulligans, priority, targets, attackers and blockers. Check who the table is waiting on before passing priority.

## Phones

1. On the Mac choose Forge → Start Forge. Keep the first window open. Enter a name and continue as host. This is a private player seat. Keep it off the public screen.
2. Choose Play with Friends → Constructed. Under Format choose Commander, then select the player count including the host, up to six. Leave Free-for-all and Bo1 selected for a single game.
3. In Kennko choose Connect phones → Enable Wi-Fi room. Guests scan the QR on trusted Wi-Fi, take a color, tap Join Forge match and use their color as their name. Reserve the host’s color by agreement.
4. Each player selects Change deck → Your decks → Kennko plus their color → Use this deck. If the seat shows Random Deck, tap it to reveal deck controls. Everyone presses Press when ready. The host presses Play.

The Kennko window runs the lobby and a separate manual game. It does not mirror Forge’s battlefield. The shared Forge deck library refreshes the color lists on launch. Save any edits under different names. Decks are selected by convention and Forge handles seat access separately.

Use Forge → Stop Forge to end the session. Closing the Kennko QR room alone leaves Forge running. Forge Web beta serves local HTTP on port 36744 with a reusable invite token and closes shortly after the last browser leaves. Keep the link private. Do not forward this port. Forge may fetch missing card images online.

## Local dependencies

The Mac host uses Java 17 and Forge Web 2.0.17-SNAPSHOT-12.25. The ignored wall/data/forge/standalone directory holds the upstream web jar and res directory. The separate profile under wall/data/forge/profile holds downloaded data and decks. Set KENNKO_FORGE_DIR to an absolute directory with that layout to relocate it. Mac rehearsal uses Google Chrome and the Python 3 Playwright package. Lobby selectors depend on this beta release. The engine runs independently of the manual table, and Forge Web itself can accept more than six players. Keep the Forge lobby set to six or fewer.

For the six-player Mac dashboard see [Mac Battlefield](Mac-Battlefield.md).
