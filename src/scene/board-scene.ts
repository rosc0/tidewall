import {
  Color, DirectionalLight, Group, HemisphereLight, type Material, Mesh, type Object3D, PCFShadowMap,
  PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { damageTaken, intents, isFlooded, keyOf, same, shots, waterAt } from '../rules/game.ts';
import type { GameState, Point, Raider, RaiderKind } from '../rules/types.ts';
import { fitCamera, framePoints, project, type Rect, seaLevel, surfaceOf, tileCorners, topOf, toWorld } from './layout.ts';
import {
  type Lighthouse, makeArrow, makeBoat, makeBolt, makeForest, makeLighthouse, makeMarker, makeRaider, makeRock,
  makeSwimmer, makeTile, makeTower, paint, type Tile, wobble,
} from './models.ts';
import { palette } from './palette.ts';
import { ease, pop, Tweens } from './tweens.ts';
import { Water } from './water.ts';

/** What the interface wants lit up on the board. Keys are "x,y". */
export interface Marks {
  valid: Set<string>;
  range: Set<string>;
  selected: Point | null;
  /** Level change to preview on the selected tile. */
  lift: number;
  /** Show a see-through tower on the selected tile. */
  ghost: boolean;
  cursor: string | null;
}

/** Screen shape of a tile's top face, relative to `left` and `top`. */
export interface TileShape { key: string; left: number; top: number; width: number; height: number; clip: string }

interface Unit { object: Group; kind: RaiderKind; phase: number }

/** Timing of an end turn, in seconds. */
const TIMES = { shot: 0.28, move: 0.38, tide: 0.85, land: 0.4 };

/**
 * Draws a GameState in 3D and animates from one state to the next.
 * It never changes the game: the rules do not know it exists.
 */
export class BoardScene {
  readonly camera = new PerspectiveCamera(24, 1, 1, 260);
  private scene = new Scene();
  private renderer: WebGLRenderer | null = null;
  private tweens = new Tweens();
  private state: GameState | null = null;
  private tiles = new Map<string, Tile>();
  private markers = new Map<string, ReturnType<typeof makeMarker>>();
  private features = new Map<string, Group>();
  private towers = new Map<string, Group>();
  private raiders = new Map<number, Unit>();
  private boats = new Group();
  private arrows = new Group();
  private lighthouse: Lighthouse = makeLighthouse();
  private ghost = makeTower();
  private water!: Water;
  private size = { width: 1, height: 1 };
  private safe: Rect = { x: 0, y: 0, width: 1, height: 1 };
  private frame = 0;
  private last = 0;
  private clock = 0;
  private run = 0;
  private peeking = false;

  constructor(canvas: HTMLCanvasElement, private still: boolean, private onSettled: () => void) {
    try {
      this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
    } catch {
      this.renderer = null; // The interface falls back to flat tiles.
    }
    this.scene.background = new Color(palette.deep);
    this.scene.add(new HemisphereLight('#e2f3f2', '#54705c', 1.9), this.sun(), this.lighthouse, this.boats, this.arrows, this.ghost);
    const seeThrough = paint(palette.lamp).clone();
    Object.assign(seeThrough, { transparent: true, opacity: 0.6 });
    this.ghost.traverse((o) => { if (o instanceof Mesh) { o.material = seeThrough; o.castShadow = false; } });
    this.ghost.visible = false;
    if (this.renderer) this.frame = requestAnimationFrame(this.tick);
  }

  get works() { return this.renderer !== null; }
  get busy() { return this.tweens.busy; }

  private sun() {
    const sun = new DirectionalLight('#fff1d2', 2.5);
    sun.position.set(-7, 10, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
    sun.shadow.normalBias = 0.03;
    return sun;
  }

  /** `safe` is the part of the canvas not covered by the interface. */
  resize(width: number, height: number, safe: Rect) {
    this.size = { width, height };
    this.safe = safe;
    this.renderer?.setSize(width, height, false);
    this.frameBoard();
  }

  private frameBoard() {
    const { state, size, safe } = this;
    if (!state || safe.width < 1 || safe.height < 1) return;
    fitCamera(this.camera, framePoints(state.heights[0].length, state.heights.length), size.width, size.height, safe);
  }

  // ---- Moving from one state to the next ----

  /** `run` changes when a new game starts, which rebuilds the board instead of animating to it. */
  sync(next: GameState, run: number) {
    const prev = this.state;
    this.tweens.finish();
    if (prev && this.peeking) this.water.level = seaLevel(waterAt(prev.config, prev.turn));
    this.peeking = false;
    this.state = next;
    const fresh = !prev || run !== this.run;
    this.run = run;
    if (fresh) this.build(next);
    else if (next.turn > prev.turn) this.playTurn(prev, next);
    else this.playCard(prev, next);
    if (this.still || !this.works) this.tweens.finish();
    this.shadows();
  }

  private build(s: GameState) {
    for (const map of [this.tiles, this.features, this.towers]) {
      for (const o of map.values()) this.scene.remove(o);
      map.clear();
    }
    for (const m of this.markers.values()) this.scene.remove(m.group);
    for (const r of this.raiders.values()) this.scene.remove(r.object);
    this.markers.clear();
    this.raiders.clear();
    if (this.water) {
      this.scene.remove(this.water.mesh);
      this.water.dispose();
    }
    this.water = new Water(s.heights[0].length, s.heights.length);
    this.water.level = seaLevel(waterAt(s.config, s.turn));
    this.scene.add(this.water.mesh);

    s.heights.forEach((row, y) => row.forEach((h, x) => {
      const tile = makeTile();
      const marker = makeMarker();
      tile.position.copy(toWorld(s, { x, y }, topOf(h)));
      this.tiles.set(keyOf({ x, y }), tile);
      this.markers.set(keyOf({ x, y }), marker);
      this.scene.add(tile, marker.group);
      this.dressTile(s, { x, y });
    }));
    for (const [key, feature] of Object.entries(s.features)) {
      const [x, y] = key.split(',').map(Number);
      const o = feature === 'forest' ? makeForest(x, y) : makeRock(x, y);
      o.position.copy(toWorld(s, { x, y }, topOf(s.heights[y][x])));
      this.features.set(key, o);
      this.scene.add(o);
    }
    for (const t of s.towers) this.addTower(s, t, 0);
    for (const r of s.raiders) this.land(s, r, 0);
    this.lighthouse.position.copy(toWorld(s, s.lighthouse, surfaceOf(s, s.lighthouse)));
    this.settle(s, 0);
    this.frameBoard();
  }

  /** Colours a tile for its height and tells the sea how tall it is. */
  private dressTile(s: GameState, p: Point) {
    const h = s.heights[p.y][p.x];
    const tile = this.tiles.get(keyOf(p))!;
    const at = Math.min(h, palette.ground.length - 1);
    // Three close shades per level, so the ground is not one flat colour.
    const shade = 0.95 + Math.floor(wobble(p.x, p.y, 9) * 3) * 0.045;
    tile.turf.material = paint(`#${new Color(palette.ground[at]).multiplyScalar(shade).getHexString()}`);
    tile.column.material = paint(palette.earth[at]);
    this.water.setTop(p.y * s.heights[0].length + p.x, topOf(h));
  }

  private playCard(prev: GameState, next: GameState) {
    next.heights.forEach((row, y) => row.forEach((h, x) => {
      const was = prev.heights[y][x];
      if (h === was) return;
      const p = { x, y };
      const key = keyOf(p);
      const riders = [this.tiles.get(key)!, this.towers.get(key), this.features.get(key)].filter((o) => o !== undefined);
      this.dressTile(next, p);
      this.tweens.add(0, 0.35, (t) => {
        const top = topOf(was) + (topOf(h) - topOf(was)) * ease(t);
        for (const o of riders) o.position.y = top;
      });
    }));
    for (const [key, o] of this.features) if (!next.features[key]) this.remove(this.features, key, o, 0);
    for (const t of next.towers) if (!this.towers.has(keyOf(t))) this.addTower(next, t, 0.3);
    this.dropLostTowers(next, 0.3);
    this.settle(next, 0.35);
  }

  private playTurn(prev: GameState, next: GameState) {
    let at = 0;
    const hits = shots(prev);
    const damage = damageTaken(prev);
    for (const [i, shot] of hits.entries()) {
      const target = prev.raiders.find((r) => r.id === shot.target)!;
      this.shoot(toWorld(prev, shot.from, surfaceOf(prev, shot.from) + 0.7), toWorld(prev, target, surfaceOf(prev, target) + 0.3), i * 0.07);
    }
    if (hits.length) at = TIMES.shot + (hits.length - 1) * 0.07;

    // Everyone acts on the sea as it was; the tide turns afterwards.
    const plan = intents(prev);
    const before = { ...next, turn: prev.turn };
    const tideAt = at + (plan.length ? TIMES.move : 0);
    for (const r of prev.raiders) {
      const unit = this.raiders.get(r.id)!;
      if ((damage.get(r.id) ?? 0) >= r.hp) {
        this.fell(unit, at);
        this.raiders.delete(r.id);
        continue;
      }
      const intent = plan.find((i) => i.id === r.id);
      const to = intent?.type === 'move' ? intent.to : r;
      if (intent && intent.type !== 'wait') this.step(unit, toWorld(before, r, surfaceOf(before, r)), toWorld(before, intent.to, surfaceOf(before, intent.to)), intent.type === 'attack', at);
      if (intent?.type === 'attack' && same(intent.to, next.lighthouse)) this.shake(this.lighthouse, at + TIMES.move * 0.5);
      if (next.raiders.some((n) => n.id === r.id)) this.float(unit, surfaceOf(before, to), surfaceOf(next, to), tideAt);
      else {
        this.sink(unit.object, tideAt + 0.25);
        this.raiders.delete(r.id);
      }
    }

    const from = this.water.level;
    const to = seaLevel(waterAt(next.config, next.turn));
    if (from !== to) this.tweens.add(tideAt, TIMES.tide, (t) => { this.water.level = from + (to - from) * ease(t); });
    this.dropLostTowers(next, tideAt + 0.25);
    const landAt = tideAt + (from !== to ? TIMES.tide : 0.1);
    const landing = next.raiders.filter((r) => !this.raiders.has(r.id));
    for (const r of landing) this.land(next, r, landAt);
    this.settle(next, landAt + (landing.length ? TIMES.land : 0));
  }

  // ---- Small animations ----

  private shoot(from: Vector3, to: Vector3, delay: number) {
    const bolt = makeBolt();
    bolt.visible = false;
    this.scene.add(bolt);
    this.tweens.add(delay, TIMES.shot, (t) => {
      bolt.visible = true;
      bolt.position.lerpVectors(from, to, t);
      bolt.position.y += Math.sin(t * Math.PI) * 0.35;
      bolt.lookAt(to);
    }, () => this.scene.remove(bolt));
  }

  private fell(unit: Unit, delay: number) {
    const { object } = unit;
    this.tweens.add(delay, 0.35, (t) => {
      object.rotation.x = -ease(t) * 1.5;
      object.scale.setScalar(1 - ease(t) * 0.9);
    }, () => this.scene.remove(object));
  }

  private step(unit: Unit, from: Vector3, to: Vector3, attack: boolean, delay: number) {
    const { object } = unit;
    object.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    this.tweens.add(delay, TIMES.move, (t) => {
      // An attack lunges halfway and comes back.
      const along = attack ? Math.sin(t * Math.PI) * 0.45 : ease(t);
      object.position.lerpVectors(from, to, along);
      object.position.y += Math.sin(t * Math.PI) * 0.16;
    });
  }

  private float(unit: Unit, from: number, to: number, delay: number) {
    if (from === to) return;
    this.tweens.add(delay, TIMES.tide, (t) => { unit.object.position.y = from + (to - from) * ease(t); });
  }

  private sink(object: Object3D, delay: number) {
    let y: number | null = null;
    this.tweens.add(delay, 0.6, (t) => {
      y ??= object.position.y;
      object.position.y = y - ease(t) * 0.9;
      object.rotation.z = ease(t) * 0.5;
    }, () => this.scene.remove(object));
  }

  private shake(object: Object3D, delay: number) {
    this.tweens.add(delay, 0.35, (t) => { object.rotation.z = Math.sin(t * Math.PI * 5) * (1 - t) * 0.09; });
  }

  private remove(map: Map<string, Group>, key: string, o: Group, delay: number) {
    map.delete(key);
    this.tweens.add(delay, 0.25, (t) => o.scale.setScalar(Math.max(1 - ease(t), 0.001)), () => this.scene.remove(o));
  }

  private land(s: GameState, r: Raider, delay: number) {
    const object = r.kind === 'swimmer' ? makeSwimmer() : makeRaider();
    const to = toWorld(s, r, surfaceOf(s, r));
    const from = to.clone().setZ(to.z - 1).setY(this.water.level);
    object.visible = false;
    this.scene.add(object);
    this.raiders.set(r.id, { object, kind: r.kind, phase: wobble(r.id, 1) * 6 });
    this.tweens.add(delay, delay ? TIMES.land : 0, (t) => {
      object.visible = true;
      object.position.lerpVectors(from, to, ease(t));
      object.position.y += Math.sin(t * Math.PI) * 0.3;
    });
  }

  private addTower(s: GameState, p: Point, length: number) {
    const o = makeTower();
    o.position.copy(toWorld(s, p, topOf(s.heights[p.y][p.x])));
    this.towers.set(keyOf(p), o);
    this.scene.add(o);
    this.tweens.add(0, length, (t) => o.scale.setScalar(Math.max(pop(t), 0.01)));
  }

  private dropLostTowers(next: GameState, delay: number) {
    for (const [key, o] of this.towers) {
      if (next.towers.some((t) => keyOf(t) === key)) continue;
      this.towers.delete(key);
      this.sink(o, delay);
    }
  }

  /** Once everything has stopped, shows what comes next: arrows and boats offshore. */
  private settle(s: GameState, delay: number) {
    this.arrows.clear();
    if (s.turn > 0 && delay > 0.5) this.boats.clear();
    this.tweens.add(delay, 0, () => {
      this.arrows.clear();
      this.boats.clear();
      if (s.status !== 'playing') return;
      for (const intent of intents(s)) {
        if (intent.type === 'wait') continue;
        const r = s.raiders.find((q) => q.id === intent.id)!;
        const arrow = makeArrow(r.kind === 'swimmer' ? palette.swimmer : palette.raider);
        const from = toWorld(s, r);
        const to = toWorld(s, intent.to);
        arrow.position.lerpVectors(from, to, 0.56).setY(Math.max(surfaceOf(s, r), surfaceOf(s, intent.to)) + 0.06);
        arrow.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        this.arrows.add(arrow);
        this.raiders.get(r.id)!.object.rotation.y = arrow.rotation.y;
      }
      for (const p of arriving(s)) {
        const boat = p.kind === 'swimmer' ? makeSwimmer() : makeBoat();
        boat.position.copy(toWorld(s, { x: p.x, y: -1 }, this.water.level)).z -= 0.12;
        boat.userData.phase = p.x;
        this.boats.add(boat);
      }
    });
  }

  /** Shows the sea as it will be some turns ahead. Null brings back the present. */
  peek(turns: number | null) {
    const s = this.state;
    if (!s || (turns === null && !this.peeking)) return;
    this.tweens.finish();
    this.peeking = turns !== null;
    const from = this.water.level;
    const to = seaLevel(waterAt(s.config, s.turn + (turns ?? 0)));
    this.tweens.add(0, 0.5, (t) => { this.water.level = from + (to - from) * ease(t); });
    if (this.still || !this.works) this.tweens.finish();
  }

  // ---- Highlights ----

  mark(marks: Marks) {
    const s = this.state;
    if (!s) return;
    for (const [key, { group, edge, fill }] of this.markers) {
      const [x, y] = key.split(',').map(Number);
      const p = { x, y };
      const selected = marks.selected !== null && same(marks.selected, p);
      const look = selected ? [palette.lamp, 1, 0.45]
        : marks.range.has(key) ? [palette.lamp, 0.75, 0.2]
        : marks.cursor === key ? [palette.valid, 1, marks.valid.has(key) ? 0.35 : 0.08]
        : marks.valid.has(key) ? [palette.valid, 0.85, 0.2]
        : !isFlooded(s, p) && isFlooded(s, p, s.turn + 1) ? [palette.warning, 0.7, 0.1]
        : null;
      group.visible = look !== null;
      if (!look) continue;
      group.position.copy(toWorld(s, p, surfaceOf(s, p) + 0.025 + (selected ? topOf(marks.lift) : 0)));
      edge.color.set(look[0] as string);
      fill.color.set(look[0] as string);
      edge.opacity = look[1] as number;
      fill.opacity = look[2] as number;
    }
    this.ghost.visible = marks.ghost && marks.selected !== null;
    if (marks.selected) this.ghost.position.copy(toWorld(s, marks.selected, surfaceOf(s, marks.selected)));
  }

  // ---- Lining the interface up with the picture ----

  tileShapes(): TileShape[] {
    const s = this.state;
    if (!s) return [];
    return s.heights.flatMap((row, y) => row.map((_, x) => {
      const px = tileCorners(s, { x, y }).map((c) => this.toPixel(c));
      const left = Math.min(...px.map((p) => p.x));
      const top = Math.min(...px.map((p) => p.y));
      return {
        key: keyOf({ x, y }), left, top,
        width: Math.max(...px.map((p) => p.x)) - left, height: Math.max(...px.map((p) => p.y)) - top,
        clip: `polygon(${px.map((p) => `${(p.x - left).toFixed(1)}px ${(p.y - top).toFixed(1)}px`).join(',')})`,
      };
    }));
  }

  /** Screen position above whatever stands on a tile. */
  above(p: Point, lift: number) {
    const s = this.state!;
    const y = p.y < 0 ? seaLevel(waterAt(s.config, s.turn)) : surfaceOf(s, p);
    return this.toPixel(toWorld(s, p, y + lift));
  }

  private toPixel(v: Vector3) { return project(this.camera, v, this.size.width, this.size.height); }

  // ---- Drawing ----

  private shadows() { if (this.renderer) this.renderer.shadowMap.needsUpdate = true; }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    // Idle water looks the same at half speed and saves battery.
    if (!this.tweens.busy && now - this.last < 30) return;
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (!this.state) return;
    if (this.tweens.busy) {
      this.tweens.tick(dt);
      this.shadows();
      if (!this.tweens.busy) this.onSettled();
    }
    if (!this.still) this.idle(dt);
    this.renderer!.render(this.scene, this.camera);
  };

  private idle(dt: number) {
    this.clock += dt;
    this.water.time = this.clock;
    this.lighthouse.beam.rotation.y = this.clock * 0.35;
    for (const boat of this.boats.children) {
      const phase = boat.userData.phase as number;
      boat.position.y = this.water.level + Math.sin(this.clock * 1.6 + phase) * 0.03;
      boat.rotation.z = Math.sin(this.clock * 1.2 + phase) * 0.07;
    }
    for (const { object, phase } of this.raiders.values()) object.rotation.z = Math.sin(this.clock * 2.4 + phase) * 0.05;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as Material[]) m.dispose();
    });
    this.renderer?.dispose();
  }
}

/** Raiders due to land when this turn ends. */
export const arriving = (s: GameState) => s.pending.filter((p) => p.turn <= s.turn + 1);
