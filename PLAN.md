# Tidewall: Game Plan

Ross · 31 December 2026

## Concept

Tidewall is a browser-based, turn-based tower defense deck builder. You defend a lighthouse on a small island from waves of sea raiders. Gathering resources digs the island lower, and the rising tide floods whatever sits below the water line.

**Design pillars**

- Everything is visible: enemy moves and the tide forecast are shown before you act.
- Every gain has a cost: resources come out of your own ground.
- Small and readable: a small board, low numbers, short runs.

All numbers below are starting values to tune in playtesting.

## Turn structure

1. Enemies show where they will move and what they will hit.
2. You draw 5 cards and get 3 energy.
3. You play cards: gather, build, shape terrain or cast.
4. You end the turn. Towers fire, then enemies act.
5. The tide clock advances. Unplayed cards are discarded.

## Board and tide

- A grid 7 wide by 9 tall, with the lighthouse in the middle of the bottom row. Raiders land at the top; later waves can also land from the sides.
- Each tile has a height from 0 to 3.
- The water level changes on a schedule, forecast 3 turns ahead.
- A tile floods when its height is below the water level.
- Flooding destroys buildings on the tile and drowns ground enemies on it.
- When the tide goes out, salvage can wash up on exposed tiles.

## Resources and gathering

Gathering is done with cards. Taking a resource lowers the tile by one level.

| Resource | Source | Used for |
| --- | --- | --- |
| Wood | Forest tiles | Towers |
| Stone | Rock tiles | Walls and raising tiles |
| Salvage | Low tiles after the tide recedes | Upgrading cards |

Clearing a forest or rock tile also opens a path for enemies.

## Cards

Cards cost energy to play. Buildings also cost wood or stone.

| Card | Cost | Effect |
| --- | --- | --- |
| Fell | 1 energy | Gain 2 wood, lower a forest tile |
| Quarry | 1 energy | Gain 2 stone, lower a rock tile |
| Arrow Tower | 1 energy, 3 wood | Hits one enemy in range each turn. Range 1 on sand, 2 on grass, 3 on high rock, which also doubles damage to 2 |
| Ballista | 2 energy, 3 wood | 2 damage in a straight line |
| Breakwater | 1 energy, 2 stone | Wall that keeps its tile dry |
| Shore Up | 1 energy, 1 stone | Raise a tile by one level |
| Dredge | 1 energy | Lower any empty tile by one level |
| Undertow | 2 energy | Drag an enemy back 2 tiles |

**Starting deck (10 cards):** 2 Fell, 2 Quarry, 3 Arrow Tower, 2 Shore Up, 1 Dredge. The rest are rewards.

## Enemies

| Enemy | Behaviour |
| --- | --- |
| Raider | Walks towards the lighthouse, attacks what blocks it |
| Swimmer | Moves through flooded tiles and is not drowned |
| Brute | Slow, breaks walls |
| Leviathan (boss) | Raises the water level while alive |

## Run structure

- A run is 10 waves, about 20 to 30 minutes.
- After each wave, choose 1 of 3 new cards or remove a card.
- Salvage upgrades cards between waves.
- You win by surviving all 10 waves and killing the Leviathan. You lose if the lighthouse falls. Only the enemies attack the lighthouse; there is no rival builder.

## Tech approach

- React and TypeScript for cards, menus and HUD.
- Game rules as a pure TypeScript reducer, separate from rendering, with a seeded random generator so runs can be replayed.
- A flat 2D grid first. Move to react-three-fiber with low-poly tiles once the game is fun.
- Unit tests on flooding, gathering and enemy intent.

## Quality requirements

The game should be easy to change, fully tested and run well on both desktop and mobile web.

**Easy to change**

- Cards, enemies, waves and maps live in JSON data files checked against TypeScript types, not in game logic.
- Card effects are built from small reusable actions, so most new cards need no new code.
- Balance numbers (energy, hand size, tide schedule) sit in one config file.
- Rules know nothing about rendering, so the 2D board can be swapped for three.js.

**Tested**

- Vitest for rules: every card, flooding, enemy intent and win or loss.
- Data checks that fail on an invalid card, wave or map.
- Playwright runs of a full turn at phone and desktop sizes.
- A manual pass on a real iPhone and Android phone at each milestone.

**Mobile and desktop**

- Design for a portrait phone first: board on top, hand along the bottom.
- Tap to select a card, tap a tile to preview, tap again to confirm. Nothing depends on hover or dragging.
- Desktop starting idea: board in the centre, tide forecast and enemy details at the side, hand below, plus keyboard shortcuts. To be revisited.
- Set a frame rate and load size budget before adding three.js.

## Milestones

1. **Core loop:** grid, tile heights, tide, Raider, lighthouse.
2. **Cards:** draw, energy, gathering and building with the 10-card deck.
3. **Run:** waves, rewards, win and loss. Playtest here.
4. **Depth:** more cards, enemies, salvage upgrades and the boss.
5. **Look and feel** (built January 2027, ahead of 3 and 4): three.js board, rising water, animated turns, teaching pop-ups. Sound is still to do.

## Later experiment: Unity port

A Unity version would be a rewrite in C#, to try after the web game is fun. It must not hold back or weaken the first test game.

- Keep game data in JSON that both versions can read.
- Keep the rules engine free of React and browser code.
- Write key rule tests as data (starting board, actions, expected board) so C# can run the same cases.
- Use a small custom seeded random generator so replays can match.
- If the goal is only app stores or Steam, consider wrapping the web game with Capacitor or Tauri instead.

## Towers, flooding and movement

- Towers and terrain changes persist between waves for the whole run.
- Upkeep (to try): a Ballista needs 1 wood each turn or sits idle. Arrow Towers have no upkeep.
- If the lighthouse floods, the game is over. It starts on high ground, and you can quarry its rock for emergency stone, lowering it.
- Raiders move 1 tile per turn. Brutes move every second turn.
- Towers auto-target the enemy closest to the lighthouse, shown with a line before you end the turn. A Ballista’s direction is chosen when built.

## Open questions

- How much upkeep feels fair, and which towers need it?
- Is quarrying the lighthouse rock worth including?
- Do lasting towers make late waves too easy?
- Is automatic targeting enough, or should players set a target priority?
- Does 7x9 give towers enough time to work before raiders reach the lighthouse?

## Build notes

- Milestone 1 uses esbuild for the build and Node's test runner (not Vite and Vitest), because packages could not be installed when it was written. Either can be swapped in later.
- Milestones 1, 2 and 5 are built. Cards are in `src/data/cards.json`, balance in `src/data/config.json`.
- Difficulty (January 2027): raiders land in six growing groups with 2 to 10 health, set per landing in `src/data/level.json`. `npm run simulate` plays the level with bots of different skill; rerun it after changing balance.
- Swimmers are built (brought forward from milestone 4), because planning bots could win using only the tide. Mark a landing with `"kind": "swimmer"`.
- The 3D board uses three.js directly instead of react-three-fiber: one scene class draws a game state and animates to the next, so the rules and React stay unaware of it.
- Every tile is a real button laid over the 3D picture, so taps, keyboard and screen readers share one path. Without WebGL the same buttons are drawn as a flat board.
- Size budget: about 230 KB of script and 160 KB of fonts, compressed. The build fails if the script passes 1 MB before compression.
- Playtest, 1 January 2027: four people all won. They asked for high ground to matter and found flooding unclear. Towers now gain power from height, the level has no free high rock to build on, and the board shows what will drown or flood before the turn ends.
- Commands: `npm run simulate`, `npm test`, `npm run typecheck`, `npm run build`, `npm run e2e`.
