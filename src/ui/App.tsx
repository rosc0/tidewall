import { useState } from 'react';
import config from '../data/config.json';
import level from '../data/level.json';
import { canTarget, createGame, intents, isFlooded, reduce, same, waterAt } from '../rules/game.ts';
import type { Point } from '../rules/types.ts';

type Tool = 'dig' | 'raise';

function arrow(from: Point, to: Point) {
  if (to.y > from.y) return '↓';
  if (to.y < from.y) return '↑';
  return to.x > from.x ? '→' : '←';
}

export function App() {
  const [game, setGame] = useState(() => createGame(config, level));
  const [tool, setTool] = useState<Tool>('dig');
  const [preview, setPreview] = useState<Point | null>(null);
  const plan = intents(game);
  const playing = game.status === 'playing';

  function tap(at: Point) {
    if (!canTarget(game, tool, at)) return setPreview(null);
    if (!preview || !same(preview, at)) return setPreview(at);
    setGame(reduce(game, { type: tool, at }));
    setPreview(null);
  }

  function restart() {
    setGame(createGame(config, level));
    setPreview(null);
  }

  return (
    <main>
      <header>
        <h1>Tidewall</h1>
        <span data-testid="hp">Lighthouse {Math.max(game.hp, 0)}</span>
        <span data-testid="turn">Turn {game.turn + 1}</span>
      </header>

      <p className="tide">
        Water {waterAt(config, game.turn)}, then{' '}
        {Array.from({ length: config.forecastTurns }, (_, i) => waterAt(config, game.turn + i + 1)).join(' → ')}
      </p>

      <div className="board" style={{ '--cols': game.heights[0].length, '--rows': game.heights.length } as React.CSSProperties}>
        {game.heights.map((row, y) =>
          row.map((height, x) => {
            const at = { x, y };
            const raider = game.raiders.find((r) => same(r, at));
            const intent = raider && plan.find((i) => i.id === raider.id);
            const incoming = y === 0 && game.pending.some((p) => p.x === x && p.turn <= game.turn + 1);
            const flooded = isFlooded(game, at);
            const selected = preview !== null && same(preview, at);
            const classes = ['tile', `h${height}`, flooded && 'flooded',
              !flooded && isFlooded(game, at, game.turn + 1) && 'warning', selected && 'selected'];
            const contents = same(at, game.lighthouse) ? '🗼'
              : raider ? `⚔${intent && intent.type !== 'wait' ? arrow(raider, intent.to) : ''}`
              : incoming ? '!' : '';
            return (
              <button key={`${x},${y}`} data-testid={`tile-${x}-${y}`} data-height={height}
                className={classes.filter(Boolean).join(' ')} onClick={() => tap(at)}
                aria-label={`Column ${x + 1}, row ${y + 1}, height ${height}${flooded ? ', flooded' : ''}${raider ? ', raider' : ''}`}>
                <span className="piece">{contents}</span>
                <small>{selected ? `${height}→${height + (tool === 'dig' ? -1 : 1)}` : height}</small>
              </button>
            );
          }),
        )}
      </div>

      {playing ? (
        <footer>
          {(['dig', 'raise'] as const).map((t) => (
            <button key={t} aria-pressed={tool === t} onClick={() => { setTool(t); setPreview(null); }}>
              {t === 'dig' ? 'Dig' : 'Raise'}
            </button>
          ))}
          <button className="end" onClick={() => { setGame(reduce(game, { type: 'endTurn' })); setPreview(null); }}>
            End turn
          </button>
          <p data-testid="actions">
            {game.actions} actions left. {preview ? 'Tap again to confirm.' : 'Tap a tile to preview.'}
          </p>
        </footer>
      ) : (
        <footer>
          <p role="status">{game.status === 'won' ? 'You held the lighthouse!' : 'The lighthouse is lost.'}</p>
          <button className="end" onClick={restart}>Play again</button>
        </footer>
      )}
    </main>
  );
}
