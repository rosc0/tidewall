import { PerspectiveCamera, Vector3 } from 'three';
import { isFlooded, waterAt } from '../rules/game.ts';
import type { GameState, Point } from '../rules/types.ts';

/** How much one level of height raises a tile. */
export const STEP = 0.4;
/** Half the width of a tile's top face. */
export const HALF = 0.47;

export interface Rect { x: number; y: number; width: number; height: number }
export interface Pixel { x: number; y: number }

export const topOf = (height: number) => height * STEP;
/** The sea sits just under the tiles it does not flood and clearly above the ones it does. */
export const seaLevel = (level: number) => (level - 0.4) * STEP;

export function toWorld(s: GameState, p: Point, y = 0): Vector3 {
  return new Vector3(p.x - (s.heights[0].length - 1) / 2, y, p.y - (s.heights.length - 1) / 2);
}

/** Where something stands or floats on a tile. */
export function surfaceOf(s: GameState, p: Point): number {
  const top = topOf(s.heights[p.y][p.x]);
  return isFlooded(s, p) ? Math.max(top, seaLevel(waterAt(s.config, s.turn))) : top;
}

export function project(camera: PerspectiveCamera, point: Vector3, width: number, height: number): Pixel {
  const v = point.clone().project(camera);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
}

/** The four corners of a tile's top face, for hit areas and labels. */
export function tileCorners(s: GameState, p: Point, y = surfaceOf(s, p)): Vector3[] {
  const c = toWorld(s, p, y);
  const r = 0.5;
  return [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => new Vector3(c.x + x, y, c.z + z));
}

const VIEW = new Vector3(0, 1.62, 1).normalize();

/** Points that must stay on screen: the board, the lighthouse lamp and the boats offshore with their labels. */
export function framePoints(cols: number, rows: number): Vector3[] {
  const x = cols / 2;
  const z = rows / 2;
  return [
    new Vector3(-x, 1.35, -z - 0.7), new Vector3(x, 1.35, -z - 0.7),
    new Vector3(-x, 0, z), new Vector3(x, 0, z),
    new Vector3(-x, 1.2, z), new Vector3(x, 1.2, z),
  ];
}

/** Moves the camera so every point fits inside the part of the screen the interface leaves free. */
export function fitCamera(camera: PerspectiveCamera, points: Vector3[], width: number, height: number, safe: Rect) {
  camera.clearViewOffset();
  camera.aspect = width / height;
  let distance = 24;
  let box = { left: 0, right: 0, top: 0, bottom: 0 };
  for (let i = 0; i < 8; i++) {
    camera.position.copy(VIEW).multiplyScalar(distance);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const px = points.map((p) => project(camera, p, width, height));
    box = {
      left: Math.min(...px.map((p) => p.x)), right: Math.max(...px.map((p) => p.x)),
      top: Math.min(...px.map((p) => p.y)), bottom: Math.max(...px.map((p) => p.y)),
    };
    const scale = Math.min(safe.width / (box.right - box.left), safe.height / (box.bottom - box.top));
    if (i < 7) distance = Math.min(200, Math.max(6, distance / scale));
  }
  const dx = (box.left + box.right) / 2 - (safe.x + safe.width / 2);
  const dy = (box.top + box.bottom) / 2 - (safe.y + safe.height / 2);
  camera.setViewOffset(width, height, dx, dy, width, height);
}
