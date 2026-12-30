# Commander at Kennko

Use the Commander-enabled Kennko Wall build. The published Dream Cards build 0.0.17 lacks the pairing form. The Mac runs Forge and must stay awake. Use a trusted Wi-Fi network where devices can reach each other. The local links use HTTP.

1. On the Mac, run `scripts/commander/Start.command`. Keep Terminal open. Choose **Network Rooms → Commander · 6 players → Host Network Room**. Allow incoming connections for Node if macOS asks. Keep this page private.
2. On the projector remote, press Menu or hold OK for three seconds. In **Commander**, enter the Mac IP and port shown on the host, then the six-digit code. Select **Prepare for phone start** to keep the café scene visible until someone opens a table. **Show battlefield** displays the QR immediately. Phone starts support the main host on port 8793 and the separate studio host on port 8803. Only the address is remembered.
3. On café Wi-Fi, go to **Kennko Games → Board games → Commander → Start table**. The first phone opens seat selection and brings up the projector lobby. Others select **Join table** or scan the QR. Choose a seat and deck, then confirm. The room list includes the local Mac IP, counts and random display markers. A marker identifies a returning browser for this table. Only the local controller cookie grants seat access. **Resume table** takes priority for that browser, including while Away. Otherwise, **Start table** appears when nobody is online and **Join table** when another player is online. A seat goes Away after 12 seconds without a heartbeat. Anyone on the same LAN can access the open lobby while paired.
4. Check the seats on the Mac before selecting **Start six-player match**. The wall switches to the battlefield. Keep the controller tabs open. A player who disconnects should reopen their original tab in the same browser.
5. **Back to café** releases the display. Stop the match on the Mac separately. Close invitations for unused rooms. Stop the host with Control-C when finished.

If the wall disconnects, it returns to the café after about 15 seconds. Reopen settings and pair again using the code from the Mac lobby or Private controllers. Check the Mac address, Wi-Fi isolation, firewall, and any game already using the screen. If the new app is unavailable, the Mac's **Wi-Fi projector** link opens the same public feed in a compatible browser. Share only the spectator page, never the host screen.

## Play with computer

Choose **Commander → Play with computer → Start table** on your phone. Pick your seat, enter your name, select your deck and tap **Start against 5 computers**. If you already reserved the only seat, use **Resume table** or the computer button in the deck picker. Keep the controller open during Forge setup. The Mac starts the match automatically. The other five seats use Forge AI and the remaining five decks, with CPU labels on the projector. Forge can skip cards it does not know how to play.

Solo play requires all five other seats to be unreserved. An Away seat remains reserved. Use the Mac host controls to end the game or run a rematch with the same opponents.
