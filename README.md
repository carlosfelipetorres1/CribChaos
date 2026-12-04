# Crib Chaos

A pixel-art nursery game seen from above, made for the iPad browser.

![Four babies in Crib Chaos: three crying for milk, warmth or a nap, one asleep](screenshot.jpg)

Play: https://carlosfelipetorres1.github.io/CribChaos/

- Babies lie in cribs in the middle of the room. Each one needs **milk** (bottle), a **diaper change** (diaper), the right **temperature** (thermometer; the bubble shows a snowflake for cold or a sun for hot), and **naps** (moon).
- When a need comes up, the baby cries and a bubble shows what's missing. Drag the matching item from the shelf onto the crib.
- Each crying baby's patience bar runs down. If any bar empties, the game is over. Wrong items cost a bit of patience.
- Every baby has a name. When one cries too long, the room dims and spotlights that baby, and the game-over screen shows its crib, its name and what it needed.
- **Powers** charge up as you fix needs (the shelf slots fill from the bottom; a ready one blinks):
  - **Pacifier** (6 fixes): drag it onto a baby to calm it completely.
  - **Lullaby** (12): tap it and every baby naps for 8 s, so nobody cries.
  - **Mom** (25): tap her; she walks in, says "SHHH!", and every baby resets to happy. Needs freeze while she's in the room.
- You start with 1 baby. Another arrives about every 30 s (up to 12), and needs come faster the longer you play.

Plain HTML and JS with a 2D canvas: no build step and no libraries. Sounds are synthesized; the best score is saved in localStorage.
Run it locally with `python3 -m http.server` and open http://localhost:8000. On the iPad, use Safari → Share → Add to Home Screen to get full screen.
