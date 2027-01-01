import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canPlay, intents, isFlooded, keyOf, range, same, shots } from '../rules/game.ts';
import type { GameState, Point } from '../rules/types.ts';
import { arriving, BoardScene, type TileShape } from '../scene/board-scene.ts';
import { Icon } from './icons.tsx';

const EMPTY: ReadonlySet<string> = new Set();

/**
 * The 3D board, plus a real button over every tile. Taps, keyboard and screen readers all use the
 * buttons, and the scene only draws.
 */
export function BoardView({ game, run, selected, preview, stage, onTile, onBusy }: {
  game: GameState; run: number; selected: number | null; preview: Point | null;
  /** The part of the screen left free for the board. */
  stage: RefObject<HTMLElement | null>;
  onTile: (at: Point) => void;
  onBusy: (busy: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const [shapes, setShapes] = useState<TileShape[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [works, setWorks] = useState(true);

  useLayoutEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const board = new BoardScene(canvas.current!, still, () => onBusy(false));
    scene.current = board;
    setWorks(board.works);
    const resize = () => {
      const free = stage.current!.getBoundingClientRect();
      board.resize(innerWidth, innerHeight, { x: free.left, y: free.top, width: free.width, height: free.height });
      setShapes(board.tileShapes());
    };
    const observer = new ResizeObserver(resize);
    observer.observe(stage.current!);
    addEventListener('resize', resize);
    resize();
    return () => {
      observer.disconnect();
      removeEventListener('resize', resize);
      board.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    const board = scene.current!;
    board.sync(game, run);
    setShapes(board.tileShapes());
    onBusy(board.busy);
  }, [game, run]);

  const card = selected === null ? null : game.cards[game.hand[selected]];
  const builds = card?.effects.some((e) => e.type === 'build') ?? false;
  const inRange = (p: Point) => builds && preview !== null && range(preview, p) <= game.config.towerRange;

  useEffect(() => {
    const all = game.heights.flatMap((row, y) => row.map((_, x) => ({ x, y })));
    const keys = (test: (p: Point) => boolean) => new Set(all.filter(test).map(keyOf));
    scene.current!.mark({
      valid: selected === null || preview ? EMPTY as Set<string> : keys((p) => canPlay(game, selected, p)),
      range: keys(inRange), selected: preview, cursor, ghost: builds,
      lift: card?.effects.reduce((sum, e) => sum + (e.type === 'height' ? e.delta : 0), 0) ?? 0,
    });
  }, [game, selected, preview, cursor, works]);

  const hits = shots(game);
  const plan = intents(game);

  return (
    <div className={works ? 'board' : 'board flat'}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="tiles" role="group" aria-label="Board">
        {shapes.map((shape) => {
          const [x, y] = shape.key.split(',').map(Number);
          const at = { x, y };
          const raider = game.raiders.find((r) => same(r, at));
          const tower = game.towers.find((t) => same(t, at));
          const feature = game.features[shape.key];
          const flooded = isFlooded(game, at);
          const height = game.heights[y][x];
          const home = same(at, game.lighthouse);
          const classes = ['tile', `g${height}`, flooded && 'flooded', selected !== null && canPlay(game, selected, at) && 'valid',
            preview && same(preview, at) && 'selected', inRange(at) && 'range'].filter(Boolean).join(' ');
          const what = home ? ', lighthouse' : raider ? `, ${raider.kind}, ${raider.hp} health` : tower ? ', tower' : feature ? `, ${feature}` : '';
          return (
            <button key={shape.key} data-testid={`tile-${x}-${y}`} data-height={height} className={classes}
              style={{ left: shape.left, top: shape.top, width: shape.width, height: shape.height, clipPath: shape.clip }}
              onClick={() => onTile(at)} onFocus={(e) => e.currentTarget.matches(':focus-visible') && setCursor(shape.key)} onBlur={() => setCursor(null)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setCursor(shape.key)} onPointerLeave={() => setCursor(null)}
              aria-label={`Column ${x + 1}, row ${y + 1}, height ${height}${flooded ? ', flooded' : ''}${what}`}>
              {!works && <Icon name={home ? 'lighthouse' : raider ? raider.kind : tower ? 'tower' : feature === 'rock' ? 'stone' : feature ?? ''} />}
            </button>
          );
        })}
      </div>

      <div className="labels" aria-hidden="true">
        {shapes.length > 0 && game.raiders.map((r) => {
          const at = scene.current!.above(r, 0.78);
          const damage = hits.filter((h) => h.target === r.id).length * game.config.towerDamage;
          return (
            <span key={r.id} className={`badge ${r.kind}${plan.some((i) => i.id === r.id) ? '' : ' doomed'}`} style={{ left: at.x, top: at.y }}>
              <Icon name="heart" />{r.hp}
              {damage > 0 && <em><Icon name="target" />{Math.min(damage, r.hp)}</em>}
            </span>
          );
        })}
        {shapes.length > 0 && game.towers.filter((t) => t.hp < game.config.towerHp).map((t) => {
          const at = scene.current!.above(t, 1.1);
          return <span key={keyOf(t)} className="badge tower" style={{ left: at.x, top: at.y }}><Icon name="heart" />{t.hp}</span>;
        })}
        {shapes.length > 0 && game.status === 'playing' && arriving(game).map((p, i) => {
          const at = scene.current!.above({ x: p.x, y: -1 }, 0.8);
          return <span key={`landing-${i}`} className={`badge landing ${p.kind ?? 'raider'}`} style={{ left: at.x, top: at.y }}><Icon name="heart" />{p.hp ?? game.config.raiderHp}</span>;
        })}
      </div>
    </div>
  );
}
