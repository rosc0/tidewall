import type { GameState } from './types.ts';

/** Small seeded generator (mulberry32), so a seed always deals the same run. */
function random(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function shuffle(cards: string[], seed: number): [string[], number] {
  const out = [...cards];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    const [r, next] = random(s);
    s = next;
    const j = Math.floor(r * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return [out, s];
}

/** Discards the hand and draws a new one, reshuffling when the draw pile runs out. */
export function drawHand(s: GameState): GameState {
  let draw = [...s.draw];
  let discard = [...s.discard, ...s.hand];
  let seed = s.seed;
  const hand: string[] = [];
  while (hand.length < s.config.handSize && (draw.length || discard.length)) {
    if (!draw.length) {
      [draw, seed] = shuffle(discard, seed);
      discard = [];
    }
    hand.push(draw.shift()!);
  }
  return { ...s, draw, discard, hand, seed };
}
