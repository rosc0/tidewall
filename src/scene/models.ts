import {
  AdditiveBlending, BoxGeometry, type BufferGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, DoubleSide,
  ExtrudeGeometry, Group, IcosahedronGeometry, type Material, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, Shape, SphereGeometry, TorusGeometry,
} from 'three';
import { HALF } from './layout.ts';
import { palette } from './palette.ts';

const paints = new Map<string, MeshLambertMaterial>();
/** One shared matte material per colour. */
export function paint(color: string): MeshLambertMaterial {
  let m = paints.get(color);
  if (!m) paints.set(color, (m = new MeshLambertMaterial({ color, flatShading: true })));
  return m;
}

const box = new BoxGeometry(1, 1, 1);
const cone = new ConeGeometry(1, 1, 7);
const drum = new CylinderGeometry(1, 1, 1, 10);
const stone = new IcosahedronGeometry(1, 0);
const ball = new SphereGeometry(1, 10, 8);

type Triple = [number, number, number];
function part(geometry: BufferGeometry, material: Material | string, at: Triple, size: Triple = [1, 1, 1], turn: Triple = [0, 0, 0]) {
  const mesh = new Mesh(geometry, typeof material === 'string' ? paint(material) : material);
  mesh.position.set(...at);
  mesh.scale.set(...size);
  mesh.rotation.set(...turn);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
const group = (...parts: Mesh[]) => new Group().add(...parts);

/** A repeatable wobble per tile, so no two trees or rocks match but a board always looks the same. */
export function wobble(x: number, y: number, n = 0): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** A slab with softened corners. Its top face sits at y = 0. */
function slab(half: number, depth: number, bevel: number): ExtrudeGeometry {
  const r = 0.09;
  const h = half - bevel;
  const shape = new Shape();
  shape.moveTo(-h + r, -h).lineTo(h - r, -h).quadraticCurveTo(h, -h, h, -h + r).lineTo(h, h - r)
    .quadraticCurveTo(h, h, h - r, h).lineTo(-h + r, h).quadraticCurveTo(-h, h, -h, h - r).lineTo(-h, -h + r)
    .quadraticCurveTo(-h, -h, -h + r, -h);
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 2 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -depth - bevel, 0);
  return g;
}
const turf = slab(HALF, 0.1, 0.035);
const column = slab(HALF - 0.025, 2.4, 0.02);

export interface Tile extends Group { turf: Mesh; column: Mesh }
export function makeTile(): Tile {
  const tile = new Group() as Tile;
  tile.turf = part(turf, palette.ground[0], [0, 0, 0]);
  tile.column = part(column, palette.earth[0], [0, -0.12, 0]);
  tile.column.castShadow = false;
  tile.add(tile.turf, tile.column);
  return tile;
}

export function makeForest(x: number, y: number): Group {
  const g = new Group();
  for (const [i, [dx, dz]] of [[-0.2, -0.14], [0.2, -0.05], [-0.04, 0.2]].entries()) {
    const s = 0.8 + wobble(x, y, i) * 0.4;
    const px = dx + (wobble(x, y, i + 5) - 0.5) * 0.1;
    const color = i === 1 ? palette.pineLight : palette.pine;
    g.add(
      part(drum, palette.trunk, [px, 0.06, dz], [0.035, 0.14, 0.035]),
      part(cone, color, [px, 0.27 * s, dz], [0.19 * s, 0.32 * s, 0.19 * s], [0, i, 0]),
      part(cone, color, [px, 0.46 * s, dz], [0.13 * s, 0.27 * s, 0.13 * s], [0, i + 0.5, 0]),
    );
  }
  return g;
}

export function makeRock(x: number, y: number): Group {
  const spin = wobble(x, y) * 6;
  return group(
    part(stone, palette.rock, [-0.07, 0.15, -0.05], [0.27, 0.27, 0.24], [0.4, spin, 0.2]),
    part(stone, palette.rockLight, [0.2, 0.08, 0.12], [0.15, 0.14, 0.15], [0.2, spin + 1, 0.5]),
    part(stone, palette.rockLight, [-0.2, 0.05, 0.22], [0.09, 0.08, 0.09], [0.6, spin + 2, 0]),
  );
}

export function makeTower(): Group {
  const g = new Group();
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    g.add(part(box, palette.timberDark, [x * 0.2, 0.2, z * 0.2], [0.06, 0.42, 0.06], [z * -0.12, 0, x * 0.12]));
    g.add(part(box, palette.timberDark, [x * 0.19, 0.56, z * 0.19], [0.04, 0.24, 0.04]));
  }
  g.add(
    part(box, palette.timber, [0, 0.42, 0], [0.5, 0.07, 0.5]),
    part(box, palette.timber, [0, 0.51, 0.23], [0.5, 0.1, 0.04]),
    part(box, palette.timber, [0, 0.51, -0.23], [0.5, 0.1, 0.04]),
    part(box, palette.timber, [0.23, 0.51, 0], [0.04, 0.1, 0.5]),
    part(box, palette.timber, [-0.23, 0.51, 0], [0.04, 0.1, 0.5]),
    part(new ConeGeometry(1, 1, 4), palette.thatch, [0, 0.8, 0], [0.42, 0.3, 0.42], [0, Math.PI / 4, 0]),
  );
  return g;
}

export function makeRaider(): Group {
  return group(
    part(new CapsuleGeometry(0.15, 0.16, 2, 8), palette.raider, [0, 0.24, 0]),
    part(new CylinderGeometry(0.13, 0.24, 0.3, 8), palette.raiderDark, [0, 0.17, -0.03]),
    part(ball, palette.skin, [0, 0.47, 0.02], [0.12, 0.12, 0.12]),
    part(new SphereGeometry(1, 8, 5, 0, 7, 0, 1.5), palette.iron, [0, 0.49, 0], [0.145, 0.15, 0.145]),
    part(drum, palette.timber, [-0.19, 0.27, 0.12], [0.14, 0.04, 0.14], [1.4, 0, 0.35]),
    part(ball, palette.steel, [-0.2, 0.275, 0.15], [0.045, 0.045, 0.045]),
    part(box, palette.steel, [0.23, 0.42, 0.06], [0.04, 0.36, 0.05], [0.25, 0, -0.15]),
  );
}

export function makeSwimmer(): Group {
  const ripple = part(new TorusGeometry(0.3, 0.018, 4, 20), new MeshBasicMaterial({ color: palette.foam }), [0, 0.04, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  ripple.castShadow = false;
  return group(
    part(new CapsuleGeometry(0.17, 0.1, 2, 8), palette.swimmer, [0, 0.17, 0]),
    part(ball, palette.skin, [0, 0.37, 0.04], [0.12, 0.12, 0.12]),
    part(new SphereGeometry(1, 10, 6, 0, 7, 0, 1.6), palette.swimmerDark, [0, 0.39, 0.01], [0.14, 0.14, 0.14], [-0.35, 0, 0]),
    part(box, palette.foam, [0, 0.385, 0.14], [0.17, 0.05, 0.05]),
    part(ball, palette.swimmer, [-0.24, 0.14, 0.12], [0.07, 0.07, 0.15], [-0.4, 0.4, 0]),
    part(ball, palette.swimmer, [0.24, 0.14, 0.12], [0.07, 0.07, 0.15], [-0.4, -0.4, 0]),
    ripple,
  );
}

/** Waits offshore the turn before raiders land. */
export function makeBoat(): Group {
  const sail = new PlaneGeometry(0.5, 0.42);
  const cloth = new MeshLambertMaterial({ color: palette.raider, side: DoubleSide });
  return group(
    part(new CylinderGeometry(0.2, 0.09, 0.74, 6, 1), palette.timberDark, [0, 0.06, 0], [1, 1, 0.55], [Math.PI / 2, 0, 0]),
    part(box, palette.timber, [0, 0.13, 0], [0.28, 0.05, 0.6]),
    part(box, palette.timberDark, [0, 0.36, 0], [0.035, 0.6, 0.035]),
    part(sail, cloth, [0, 0.42, 0.03]),
    part(new PlaneGeometry(0.1, 0.42), new MeshLambertMaterial({ color: palette.wall, side: DoubleSide }), [0, 0.42, 0.036]),
  );
}

export interface Lighthouse extends Group { beam: Group }
export function makeLighthouse(): Lighthouse {
  const g = new Group() as Lighthouse;
  const ring = (y: number, height: number, bottom: number, top: number, color: string) =>
    part(new CylinderGeometry(top, bottom, height, 14), color, [0, y + height / 2, 0]);
  g.add(
    part(stone, palette.rock, [0.28, 0.02, 0.22], [0.15, 0.1, 0.12]),
    part(stone, palette.rockLight, [-0.3, 0.02, -0.2], [0.13, 0.1, 0.13]),
    ring(0, 0.08, 0.34, 0.33, palette.rockLight),
    ring(0.08, 0.27, 0.27, 0.245, palette.wall),
    ring(0.35, 0.22, 0.245, 0.222, palette.band),
    ring(0.57, 0.24, 0.222, 0.198, palette.wall),
    ring(0.81, 0.06, 0.27, 0.27, palette.iron),
    part(new CylinderGeometry(0.125, 0.125, 0.2, 10), new MeshBasicMaterial({ color: palette.lamp }), [0, 0.97, 0]),
    ring(1.07, 0.03, 0.18, 0.18, palette.iron),
    part(cone, palette.band, [0, 1.2, 0], [0.18, 0.2, 0.18]),
    part(box, palette.iron, [0, 0.17, 0.262], [0.11, 0.18, 0.03]),
  );
  g.beam = new Group();
  g.beam.position.y = 0.97;
  const light = new MeshBasicMaterial({ color: palette.lamp, transparent: true, opacity: 0.04, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  for (const side of [1, -1]) {
    const shaft = part(new CylinderGeometry(0.5, 0.07, 3.4, 14, 1, true), light, [side * 1.75, 0, 0], [1, 1, 1], [0, 0, side * -Math.PI / 2]);
    shaft.castShadow = shaft.receiveShadow = false;
    shaft.renderOrder = 4;
    g.beam.add(shaft);
  }
  g.add(g.beam);
  g.scale.setScalar(1.15);
  return g;
}

export function makeBolt(): Mesh {
  return part(box, palette.lamp, [0, 0, 0], [0.05, 0.05, 0.34]);
}

/** A flat arrow lying on the ground, pointing towards +z. */
export function makeArrow(color: string): Mesh {
  const shape = new Shape();
  shape.moveTo(0, -0.2).lineTo(0.2, 0.04).lineTo(0.08, 0.04).lineTo(0.08, 0.2).lineTo(-0.08, 0.2).lineTo(-0.08, 0.04).lineTo(-0.2, 0.04);
  const g = new ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  const mesh = new Mesh(g, new MeshBasicMaterial({ color, depthTest: false, transparent: true }));
  mesh.renderOrder = 6;
  return mesh;
}

/** A square outline with a soft fill, used to mark tiles. */
export function makeMarker(): { group: Group; edge: MeshBasicMaterial; fill: MeshBasicMaterial } {
  const outer = HALF + 0.005;
  const inner = outer - 0.065;
  const corners = (shape: Shape, r: number) => shape.moveTo(-r, -r).lineTo(r, -r).lineTo(r, r).lineTo(-r, r).lineTo(-r, -r);
  const frame = new Shape();
  corners(frame, outer);
  const hole = new Shape();
  corners(hole, inner);
  frame.holes.push(hole);
  const flat = (s: Shape) => new ExtrudeGeometry(s, { depth: 0.001, bevelEnabled: false }).rotateX(-Math.PI / 2);
  const inside = new Shape();
  corners(inside, inner);
  const edge = new MeshBasicMaterial({ transparent: true, depthWrite: false });
  const fill = new MeshBasicMaterial({ transparent: true, depthWrite: false });
  const g = new Group().add(new Mesh(flat(frame), edge), new Mesh(flat(inside), fill));
  g.children.forEach((c) => { c.renderOrder = 3; });
  g.visible = false;
  return { group: g, edge, fill };
}
