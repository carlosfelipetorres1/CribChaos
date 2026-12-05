# Crib Chaos

A pixel-art nursery game seen from above, made for the iPad browser, with a vertical layout for phones.

<p>
  <img src="screenshot.jpg" height="380" alt="Crib Chaos on an iPad: four babies, three crying for milk, warmth or a nap, one asleep">
  <img src="screenshot-phone.jpg" height="380" alt="Crib Chaos on a phone, held upright: six babies in two rows, the item shelf and the powers shelf below">
</p>

Play: https://carlosfelipetorres1.github.io/CribChaos/

- Babies lie in cribs in the middle of the room. Each one needs **milk** (bottle), a **diaper change** (diaper), the right **temperature** (thermometer; the bubble shows a snowflake for cold or a sun for hot), and **naps** (moon).
- When a need comes up, the baby cries and a bubble shows what's missing. Drag the matching item from the shelf onto the crib.
- Each crying baby's patience bar runs down. If any bar empties, the game is over. Wrong items cost a bit of patience.
- Every baby has a name. When one cries too long, the room dims and spotlights that baby, and the game-over screen shows its crib, its name and what it needed.
- **Powers** charge up as you fix needs (the shelf slots fill from the bottom; a ready one blinks):
  - **Pacifier** (6 fixes): drag it onto a baby to calm it completely.
  - **Lullaby** (12): tap it and every baby naps for 8 s, so nobody cries.
  - **Mom** (25): tap her; she walks in, says "SHHH!", and every baby resets to happy. Needs freeze while she's in the room.
- **Sounds for everything:** babies whimper when a need starts, then cry louder, higher and faster as their patience runs out (with a warning beep when it gets low). They giggle when you fix one thing and belly-laugh when they're fully happy, and they coo and laugh to themselves now and then. Every item has its own sound (slurp and burp, diaper tape, a warm or cool whoosh, a yawn), and so do sleeping babies (snores, waking up), the door knock before a new baby, and Mom's footsteps, "shh" and "aww".
- **Phones:** hold the phone upright to get the vertical layout: a taller room, bigger buttons (the items on one shelf, the powers on a second one), and a two-row HUD. Up to 4 babies show at double size, then the cribs shrink a little as the room fills (up to 12 in a 4×3 grid). Turning the device switches layouts at any time, even mid-game. The game sizes itself to the part of the screen you can actually see, leaving a gap above the browser's bottom bar, and menus scroll if they ever don't fit.
- You start with 1 baby. Another arrives about every 30 s (up to 12), and needs come faster the longer you play.

Plain HTML and JS with a 2D canvas: no build step and no libraries. Sounds are synthesized; the best score is saved in localStorage.
Run it locally with `python3 -m http.server` and open http://localhost:8000. On the iPad, use Safari → Share → Add to Home Screen to get full screen.
