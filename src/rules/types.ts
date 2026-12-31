export interface Point { x: number; y: number }
export type Resource = 'wood' | 'stone';
export type Feature = 'forest' | 'rock';
export type Effect =
  | { type: 'gain'; resource: Resource; amount: number }
  | { type: 'height'; delta: number }
  | { type: 'clear' }
  | { type: 'build' };
/** forest/rock: that feature. empty: nothing on it. land: anything but a raider or the lighthouse. */
export type Target = Feature | 'empty' | 'land';
export interface Card {
  name: string; icon: string; text: string; energy: number; wood?: number; stone?: number;
  target: Target; effects: Effect[];
}
export type Cards = Record<string, Card>;
export interface Config {
  energy: number; handSize: number; startWood: number; startStone: number;
  lighthouseHp: number; raiderHp: number; towerHp: number; towerRange: number; towerDamage: number;
  digTurns: number; forecastTurns: number; maxHeight: number; tide: number[]; deck: string[];
}
export interface Spawn { turn: number; x: number }
export interface Level {
  heights: number[][]; lighthouse: Point; forests: Point[]; rocks: Point[]; spawns: Spawn[];
}
/** dig: turns already spent digging through the ledge in front. */
export interface Raider extends Point { id: number; hp: number; dig?: number }
export interface Tower extends Point { hp: number }
export interface GameState {
  config: Config; cards: Cards; lighthouse: Point; heights: number[][];
  features: Record<string, Feature>; towers: Tower[]; raiders: Raider[]; pending: Spawn[];
  draw: string[]; hand: string[]; discard: string[]; seed: number;
  turn: number; energy: number; wood: number; stone: number; hp: number; nextId: number;
  status: 'playing' | 'won' | 'lost';
}
export type Action = { type: 'play'; card: number; at: Point } | { type: 'endTurn' };
