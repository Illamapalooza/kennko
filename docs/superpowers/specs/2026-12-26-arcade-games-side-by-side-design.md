# Arcade: games side by side

**Why.** One game used to hold the whole Arcade: while it had the wall, nobody else could start one. Now everyone can
play at once, and only the big screen is shared.

**What Julius decided**
- The first game to start gets the wall. Everyone else plays on their phones.
- It works for every game, and phones show how everyone is doing.

**Our calls**
- A game keeps the wall until it ends or its host takes it off. Nothing jumps onto a free wall by itself: the host of a
  running game taps "Show on wall".
- Party games no longer wait for the wall. Off the wall, each phone also shows what the wall would have shown.
- Board and Game Night games still go on the wall only when whoever opened the table asks.
- Up to 6 quick games and 8 tables at once. A cat is in one quick game at a time.
- The till's lobby and clear buttons act on the game that has the wall. Games on phones go on.
- A game that is only on phones makes no sound in the shop.

**Approaches considered**
1. *The wall referees every game and draws one* (picked). It already starts matches and saves results, so points work the
   same on and off the wall. Costs: every game needs the wall app to be running.
2. Phones run the extra games among themselves. They would work with the wall off, but the results would need a second,
   easier to fake, way in.

**How it fits together**
- `wall/public/rooms.mjs`: one room per quick game, each with its own channel, `derby:shop:<room id>`. The shared channel
  carries `derby_join` and `derby_rooms`, the list of rooms and who is in them. `derby-overlay.mjs` draws the room that
  has the wall. Rooms off the wall are stepped less often, to spare the projector.
- `wall/public/tables/tables.mjs`: `wall` on each phone's view says if the table has the wall or could have it, and `all`
  is the shared screen of a party game that is off it. `all` never holds a secret.
- `apps/web/components/play/standings.ts`: the score strip. In Wild Paws the phone shows the whole map when the match is
  off the wall, because no other screen shows the distance.

**Releasing.** Website first, then the wall app. The new page still works with the older wall, one game at a time. Phones
that had the page open before the wall was updated have to refresh it.
