export interface Point { x: number; y: number }
export interface Config {
  actionsPerTurn: number; lighthouseHp: number; forecastTurns: number;
  maxHeight: number; tide: number[];
}
export interface Spawn { turn: number; x: number }
export interface Level { heights: number[][]; lighthouse: Point; spawns: Spawn[] }
export interface Raider extends Point { id: number }
export interface GameState {
  config: Config; lighthouse: Point; heights: number[][]; raiders: Raider[];
  pending: Spawn[]; turn: number; actions: number; hp: number; nextId: number;
  status: 'playing' | 'won' | 'lost';
}
export type Action =
  | { type: 'dig'; at: Point }
  | { type: 'raise'; at: Point }
  | { type: 'endTurn' };
