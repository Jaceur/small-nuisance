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

**The story:** there were two of you, until somebody's newspaper. You mourned for three days. Then you made a list.
The cut scene plays the first time anyone starts a run, and can be replayed from the title screen.

## Run it

You need Node 22 or newer. There is nothing to install.

    npm start     # http://localhost:5180
    npm test

Add `?seed=damp-ankle-42` to the address to play a given seed.

## The rules

- **Suspicion** comes from noise (fast flying, close by) and being in someone's line of sight. Tall
  furniture blocks sight. Stop moving to settle: silent, and very hard to spot.
- **Landing** needs bare skin in reach and nobody hunting you. Higher suspicion makes the bite zone smaller.
- **The bite**: press as the needle crosses the zone. A miss costs one health and restarts the same room.
  So does being swatted or running out of breath in steam, smoke or spray.
- **After the bite** they chase you. Leave by the other opening, or stay and break more first.
- **Chaos** scores: knocking things over, nuisances, outbursts, dodged swats, perfect bites, cheeky
  spots (neck, ear, belly), and above all swats that smash the person's own things.
- **Rage** goes up with chaos and never comes down in a room. It multiplies the whole room's score
  (×1 to ×3) and makes the person sharper, faster and quicker to swat.
- **Points are only kept when you get out.** Losing health wipes the room's points.
- **The wind**: every room has a clock (it waits while you bite). At zero a gust throws you out. If you
  have not bitten anyone the run is over; if you have, you keep the room minus 250 points.
- **Chains**: chaos within five seconds of the last bit scores extra.
- **Grades**: every room has a true maximum (everything broken, every cap reached, all bites perfect,
  top rage). Your grade, E to S+, is your share of it.
- **Nuisances**: finishing all three gives a bonus and one health back, the only way to heal.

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
| `src/audio.js` | All sound, made in code |
| `src/main.js`, `src/input.js` | Screens, HUD, keyboard and touch, frame loop |
| `test/` | Tests, including a robot that has to finish every person. `node test/difficulty.js` prints how hard each person is |

The font is Red Hat Text, under the SIL Open Font License ([fonts/OFL.txt](fonts/OFL.txt)).
