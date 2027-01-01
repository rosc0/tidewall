# Tidewall

Turn-based tower defense deck builder. See [PLAN.md](PLAN.md).

Play: https://rosc0.github.io/tidewall/

```
npm install
npm run build   # output in dist/
npm test        # rules and data
npm run e2e     # needs: npx playwright install chromium
```

- `src/rules`: the game itself. No React, no three.js.
- `src/scene`: the 3D board. Draws a game state and animates to the next one.
- `src/ui`: cards, gauges and pop-ups. The teaching tips are a list in `src/ui/tips.ts`.
- `src/data`: cards, balance and the level, as JSON.
