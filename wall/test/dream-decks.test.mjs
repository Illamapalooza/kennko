import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PARTY_GAMES, dreamCard } from "../public/tables/party-games.mjs";

const game = PARTY_GAMES.find(g => g.id === "dream");
for (const [category, size] of [["Dreamy", 82], ["Meme", 84]]) {
  test(category + " stays complete across deals and recycling", () => {
    for (const n of [4, 5, 6, 7, 8]) {
      const s = game.init(n, true);
      s.names = Array.from({ length: n }, (_, i) => "Guest " + i);
      const host = (h, v) => game.act(s, "H", { h, v });
      assert.equal(s.cfg.category, "Scrambled");
      host("category", category);
      assert.ok(game.hostPhone(s).includes(category + " · " + size));
      host("begin");
      const pool = () => [...s.hand.flat(), ...s.deck];
      const ids = new Set(pool());
      assert.equal(ids.size, size);
      if (n === 4) {
        const hashes = new Set();
        for (const id of ids) {
          const path = dreamCard(id).match(/src="([^"]+)"/)[1];
          assert.ok(path.startsWith("/dream-cards/" + category.toLowerCase() + "-"));
          const image = readFileSync(new URL("../public" + path, import.meta.url));
          assert.deepEqual(image, readFileSync(new URL("../../apps/web/public" + path, import.meta.url)));
          hashes.add(createHash("sha256").update(image).digest("hex"));
        }
        assert.equal(hashes.size, size);
      }
      s.goal = 999;
      for (let i = 0; i < 24; i++) {
        assert.equal(s.ph, "tell");
        assert.equal(pool().length, size);
        assert.deepEqual(new Set(pool()), ids);
        assert.match(game.phone(s, s.teller), /dream-cards/);
        for (const phase of ["give", "vote", "show"]) {
          host("skip");
          assert.equal(s.ph, phase);
        }
        assert.match(game.wall(s), /dream-cards/);
        game.tick(s, 8000);
      }
    }
  });
}
