# Arcade: board games and party games

**Why.** Quick games last a minute or two. Tables that stay longer wanted something to sit down to, and groups wanted
something to play together on the big wall.

**What Julius decided**
- Ten games. Board: Dama, Chess, Sea Battle, Memory Match. Party: Werewolf, Impostor, Paw Bomb, Charades, Don't Say It,
  Dream Cards. Tried and dropped: Four in a Row, Sungka, Cat Ludo, Tails and Ladders, Dots and Boxes, Hidden Ranks.
- Party games take the wall. Board games stay on phones, with a "Show on wall" button for whoever opened the table.
- Every party game has a host: "Host and play" or "Host only". A host who plays never sees a secret and cannot write the
  secret word. A host who only hosts sees everything and earns no points.
- Every game starts with a three-step guide. Only the host, or whoever opened the table, can skip it.
- All ten earn Arcade points, with no daily limit in games between people.
- No birthday, holiday or other occasion content (a wall test checks the word lists).

**Approaches considered**
1. *The wall is the referee* (picked). It is always on, holds every state, and sends each phone only its own screen.
   Phones only send taps. Costs: these games need the wall to be on.
2. One player's phone is the referee, as in the quick games. That phone would hold everybody's secrets, and the game
   would end when it locks.
3. The API is the referee. Safest, but every tap would be a database write.

**How it fits together**
- `wall/public/tables/`: `board-games.mjs` and `party-games.mjs` (rules and markup), `guide.mjs`, `tables.mjs` (seats,
  hosts, turn clocks, computer cats, results), `desk.mjs` (messages), `link.mjs` (encryption), `faces.mjs`, `tables.css`.
- `wall/public/table-stage.mjs` draws the table that has the wall. `apps/web/components/play/TableRoom.tsx` is the phone.
- The shop's channel is public, so messages between a phone and the wall are sealed (ECDH P-256, AES-GCM) and numbered.
  The phone also passes the wall's markup through a strict filter, `apps/web/lib/cafe/tables/clean.ts`.
- A cat whose turn runs out, or whose phone goes quiet, is played by the computer. Board games fill an empty seat with a
  computer cat; party games need real people.
- Results use the same API as the quick games. The projector has no login, so players' phones save them. Under 20
  seconds earns nothing. One person against computer cats earns the solo rate. Needs migration `0042_arcade_tables.sql`.

**Quick games.** Phones now sign what they send (`tables/sign.mjs`). A cat's key is fixed when it joins a lobby, and
later messages for that cat must carry its signature. Pages from before this still work, unsigned.

**Later.** Stronger identity checks between the phones, the wall and the API are a separate job, in Julius's backlog.
