# Small Nuisance (working title)

A seeded score-chasing rogue-like where you are a mosquito. Sneak through an isometric room, break
things, enrage someone, land on them, pass the bite check, and get out. Eight people, in a fixed
order, in rooms that change with the seed. There are no upgrades: the score is the point.

**[Play it in your browser](https://jaceur.github.io/small-nuisance/)**

Plain JavaScript, Canvas and Web Audio. No dependencies and no build step.

![Own goal: they swatted their own cactus](docs/room.jpg)

| The vow | The score show |
|---|---|
| ![The title slams in over a furious mosquito](docs/story.jpg) | ![12,690 points and an S+ grade](docs/score.jpg) |

**The story:** there were two of you, until somebody's newspaper. You are the one with the flower. You mourned for three days. Then you made a list.
The cut scene plays the first time anyone starts a run, and can be replayed from the title screen.

## Run it

You need Node 22 or newer. There is nothing to install.

    npm start     # http://localhost:5180
    npm test

Add `?seed=damp-ankle-42` to the address to play a given seed. **How to play** on the menu opens a
test lab: a flight course of rings (straight lines, then diagonals), then a crash test dummy to
practise sneaking, switching, hiding, setting the cat on things and biting on. No clock and no health to lose.

## The rules

- **Flying fast** within about three tiles of someone bothers them, eyes open or not (red sound waves
  show it). Hold Shift, or drag a little on a phone, to creep quietly.
- **Suspicion** comes from noise and being in someone's line of sight. Tall
  furniture blocks sight. Stop moving to settle: silent, and very hard to spot.
- **Landing** needs bare skin in reach and nobody hunting you. Higher suspicion makes the bite zone smaller.
- **The bite**: press as the needle crosses the zone. A miss stings: it adds 25 rage and the needle goes
  round again. Miss while their rage is full and you are swatted off, which costs one health and restarts
  the room. So does being swatted or running out of breath in steam, smoke or spray.
- **Full rage**: they get up and chase you, swatting. Stay out of their sight for a second and a half
  and they give up, calm right down and go back to their seat.
- **Hiding**: every room has at least two pieces of cover the person cannot see behind (marked in teal once
  they are angry). Out of their sight, rage drains.
- **After the bite** they chase you. Leave by the other opening, or stay and break more first.
- **You can't push things over.** A mosquito can only work electrics (lights, the radio, the TV, the
  phone, the alarm clock) and settle on food. Everything breakable is broken by someone else:
  - **the pet**: when it lands a pounce, whatever is under it goes over. Lure it beside their things.
  - **the person**: a missed swat smashes what it lands on (best of all, up to three a room), and while
    chasing you they barge things over. Swats are slow to wind up in the first rooms (nearly a second
    for the Napper), so it is easy to hover over their things and bait them. By the last room it is
    under half a second.
- **Furniture breaks too.** Tables, crates, barrels, stands and the like take a chip from every swat or
  pounce that lands on them, wobble and crack, then give way after two or three knocks. Whatever was on
  top falls off and smashes. Wrecking furniture is worth the most of all (up to two a room).
- **Breaking things is loud.** Shards, splinters, soil, leaves, paper and splashes fly everywhere and stay
  on the floor for the rest of the room, with a cartoon word, a shake and a beat of slow motion.
- **Chaos** scores: things knocked over, nuisances, switching things again, outbursts, dodged swats and
  pounces, perfect bites, cheeky spots (neck, ear, belly), and chains of all of it.
- **Rage** goes up with chaos and drains while you hide. The angrier they are now, the sharper, faster
  and quicker to swat they are. The room's score is multiplied (×1 to ×3) by the angriest they got, so
  hiding never costs you points.
- **Points are only kept when you get out.** Losing health wipes the room's points.
- **Night and sunset**: indoor rooms are at night and outdoor ones at sunset. Lamps, a switched-on TV,
  the Gamer's monitor, the campfire and the windows all light their surroundings; turning a lamp off
  darkens the room and makes you harder to see. Light is cartoon-style: flat pools with hard edges,
  traced from each source so furniture throws shadows, and each object is shaded by whether it stands
  in the light. At sunset everything casts a long shadow.
- **The wind**: every room has a clock (110 seconds for the first person, up to 140 for the last; it waits while you bite). At zero a gust throws you out. If you
  have not bitten anyone the run is over; if you have, you keep the room minus 250 points.
- **Chains**: chaos within five seconds of the last bit scores extra.
- **Grades**: every room has a true maximum (everything broken, every cap reached, all bites perfect,
  top rage). Your grade, E to S+, is your share of it.
- **Nuisances**: always three. One is a switch (the TV, a light or the radio): flick it and they get up,
  walk over and switch it back, which gets them out of their seat. Flicking it again scores a little more.
  Every room also has a sleeping cat or dog to wake: it comes straight for you, then stalks you and
  pounces (a hit costs one health, and whatever it lands on goes over). Every pet is quick on its feet; what changes is the pounce: early ones wiggle for well over a second before leaping, by the last rooms it is half a second. Finishing all three
  gives a bonus and one health back, the only way to heal.
- **Furniture rules**: wall pieces (bookcases, TVs, counters, lockers...) only stand against a back wall;
  some kinds have a limit per room (one TV, one fridge, one wardrobe...); a sitting room always has one
  TV with a sofa facing it; lamps and floor plants go against a wall or beside furniture; gnomes and
  watering cans go by plants. They are set per piece in `src/furniture.js` (`wall`, `max`, `facesTv`, `spot`).

## Where things are

| File | What it does |
|---|---|
| `src/people.js` | The eight people: difficulty, routine, set piece, lines. Tune difficulty here |
| `src/chaos.js` | What chaos is worth, rage levels, grades, the gust and its penalty |
| `src/score-show.js`, `src/fx.js` | The animated score show, and the particles over everything |
| `src/run.js` | The state of a run: health, kept score, rooms done |
| `src/level.js` | Turns a seed into a room, and checks everything can be reached |
| `src/furniture.js`, `src/themes.js` | Furniture, nuisance props, colours |
| `src/world.js` | All the rules. Never touches the screen |
| `src/dial.js` | The bite check |
| `src/render.js`, `src/iso.js`, `src/characters.js`, `src/body.js` | Drawing |
| `src/cutscene.js` | The opening story, shot by shot |
| `src/tutorial.js` | How to play: the flight course and the dummy |
| `src/animal.js` | The cat or dog: asleep, then stalking and pouncing |
| `src/audio.js` | All sound, made in code |
| `src/main.js`, `src/input.js` | Screens, HUD, keyboard and touch, frame loop |
| `test/` | Tests, including a robot that has to finish every person. `node test/difficulty.js` prints how hard each person is |
| `test/gallery.html` | Every pet, the mosquito and every person up close, for drawing them. Open `/test/gallery.html` on the local server |
| `src/debris.js` | Gibs: the bits of broken things |

The font is Red Hat Text, under the SIL Open Font License ([fonts/OFL.txt](fonts/OFL.txt)).
