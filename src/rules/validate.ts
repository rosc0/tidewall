import type { Config, Level } from './types.ts';

const isInt = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

/** Returns a list of problems with the data files. Empty means valid. */
export function validate(config: Config, level: Level): string[] {
  const errors: string[] = [];
  for (const key of ['actionsPerTurn', 'lighthouseHp', 'forecastTurns', 'maxHeight'] as const) {
    if (!isInt(config[key], 1, 99)) errors.push(`config.${key} must be a positive whole number`);
  }
  if (!config.tide.length || !config.tide.every((t) => isInt(t, 0, config.maxHeight))) {
    errors.push('config.tide must list water levels between 0 and maxHeight');
  }
  const width = level.heights[0]?.length ?? 0;
  if (!width || !level.heights.every((row) => row.length === width)) errors.push('level rows must be the same width');
  if (!level.heights.every((row) => row.every((h) => isInt(h, 0, config.maxHeight)))) errors.push('tile height out of range');
  if (!isInt(level.lighthouse.x, 0, width - 1) || !isInt(level.lighthouse.y, 0, level.heights.length - 1)) {
    errors.push('lighthouse is off the board');
  }
  if (!level.spawns.every((s) => isInt(s.x, 0, width - 1) && isInt(s.turn, 0, 999))) errors.push('invalid spawn');
  return errors;
}
