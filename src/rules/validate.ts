import { createGame, walksToLighthouse } from './game.ts';
import type { Cards, Config, Level, Point } from './types.ts';

const isInt = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

/** Returns a list of problems with the data files. Empty means valid. */
export function validate(config: Config, cards: Cards, level: Level): string[] {
  const errors: string[] = [];
  const positive = ['energy', 'handSize', 'lighthouseHp', 'raiderHp', 'towerHp', 'towerRange',
    'towerDamage', 'digTurns', 'forecastTurns', 'maxHeight'] as const;
  for (const key of positive) {
    if (!isInt(config[key], 1, 99)) errors.push(`config.${key} must be a positive whole number`);
  }
  if (!config.tide.length || !config.tide.every((t) => isInt(t, 0, config.maxHeight))) {
    errors.push('config.tide must list water levels between 0 and maxHeight');
  }
  for (const id of config.deck) if (!cards[id]) errors.push(`deck has unknown card ${id}`);
  for (const [id, card] of Object.entries(cards)) {
    if (!['forest', 'rock', 'empty', 'land'].includes(card.target)) errors.push(`${id} has a bad target`);
    if (!card.effects.every((e) => ['gain', 'height', 'clear', 'build'].includes(e.type))) {
      errors.push(`${id} has an unknown effect`);
    }
  }
  const width = level.heights[0]?.length ?? 0;
  const onBoard = (p: Point) => isInt(p.x, 0, width - 1) && isInt(p.y, 0, level.heights.length - 1);
  if (!width || !level.heights.every((row) => row.length === width)) errors.push('level rows must be the same width');
  if (!level.heights.every((row) => row.every((h) => isInt(h, 0, config.maxHeight)))) errors.push('tile height out of range');
  if (![level.lighthouse, ...level.forests, ...level.rocks].every(onBoard)) errors.push('something is off the board');
  if (!level.spawns.every((s) => isInt(s.x, 0, width - 1) && isInt(s.turn, 0, 999))) errors.push('invalid spawn');
  if (!errors.length) {
    const start = createGame({ ...config, tide: [0] }, cards, level);
    for (const x of new Set(level.spawns.map((s) => s.x))) {
      if (!walksToLighthouse(start, { x, y: 0 })) errors.push(`raiders landing at column ${x} have no way through without digging`);
    }
  }
  return errors;
}
