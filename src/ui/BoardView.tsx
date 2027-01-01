import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { forecast } from '../rules/explain.ts';
import { canPlay, damageTaken, isFlooded, keyOf, range, reduce, same, towerPower } from '../rules/game.ts';
import type { GameState, Point } from '../rules/types.ts';
import { arriving, BoardScene, type TileShape } from '../scene/board-scene.ts';
import { Icon } from './icons.tsx';

const EMPTY: ReadonlySet<string> = new Set();

/**
 * The 3D board, plus a real button over every tile. Taps, keyboard and screen readers all use the
 * buttons, and the scene only draws.
 */
export function BoardView({ game, run, selected, preview, inspected, peek, stage, onTile, onBusy }: {
  game: GameState; run: number; selected: number | null; preview: Point | null; inspected: Point | null;
  /** Turns ahead to show the sea for, or null for now. */
  peek: number | null;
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
  /** The game as it would be with the previewed card played, so its effect shows before it is confirmed. */
  const shown = selected !== null && preview ? reduce(game, { type: 'play', card: selected, at: preview }) : game;
  const focus = preview ?? inspected;
  const shooter = focus && shown.towers.find((t) => same(t, focus));
  const inRange = (p: Point) => Boolean(shooter && range(shooter, p) <= towerPower(shown, shooter).range);

  useEffect(() => {
    const all = game.heights.flatMap((row, y) => row.map((_, x) => ({ x, y })));
    const keys = (test: (p: Point) => boolean) => new Set(all.filter(test).map(keyOf));
    scene.current!.mark({
      valid: selected === null || preview ? EMPTY as Set<string> : keys((p) => canPlay(game, selected, p)),
      range: keys(inRange), selected: preview, cursor, ghost: builds,
      lift: card?.effects.reduce((sum, e) => sum + (e.type === 'height' ? e.delta : 0), 0) ?? 0,
    });
  }, [game, selected, preview, inspected, cursor, works]);

  useEffect(() => scene.current!.peek(peek), [peek]);

  const damage = damageTaken(shown);
  const next = forecast(shown);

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
          const hurt = damage.get(r.id) ?? 0;
          if (next.drowned.includes(r.id)) return <span key={r.id} className="badge sea" style={{ left: at.x, top: at.y }}>Drowns</span>;
          return (
            <span key={r.id} className={`badge ${r.kind}${next.shot.includes(r.id) ? ' doomed' : ''}`} style={{ left: at.x, top: at.y }}>
              <Icon name="heart" />{r.hp}
              {hurt > 0 && <em><Icon name="target" />{Math.min(hurt, r.hp)}</em>}
            </span>
          );
        })}
        {shapes.length > 0 && game.towers.map((t) => {
          const at = scene.current!.above(t, 1.1);
          if (next.flooded.some((p) => same(p, t))) return <span key={keyOf(t)} className="badge sea" style={{ left: at.x, top: at.y }}>Floods</span>;
          if (t.hp === game.config.towerHp) return null;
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
