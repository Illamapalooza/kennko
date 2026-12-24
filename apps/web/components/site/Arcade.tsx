import { TABLE_GAMES, WALL_GAMES } from '@kennko/core'
import { ArcadeScreen } from './ArcadeScreen'

export function Arcade() {
  return (
    <section id="arcade">
      <div className="container">
        <div className="section-head">
          <h2>Play the Arcade while you wait.</h2>
          <p>
            {WALL_GAMES.length + TABLE_GAMES.length} games on your phone and the big wall at Kennko: quick cat games, board
            games, and party games for the whole table. Challenge the table next to you, or take on a computer cat.
          </p>
        </div>

        <div className="arcade-board k-sticker">
          <ArcadeScreen />
          <ol className="arcade-steps">
            <li><strong>Walk your cat in</strong> Scan the QR code at the shop. Your cat comes with your free Kennko card.</li>
            <li><strong>Pick a game</strong> Play a friend, a whole table, or the computer.</li>
            <li><strong>Win arcade points</strong> Spend them on hats, scarves and glasses for your cat.</li>
          </ol>
        </div>
      </div>
    </section>
  )
}
