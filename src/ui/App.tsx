import { useState } from 'react';
import cardData from '../data/cards.json';
import config from '../data/config.json';
import levelData from '../data/level.json';
import { canAfford, canPlay, createGame, intents, isFlooded, keyOf, range, reduce, same, shots, waterAt } from '../rules/game.ts';
import type { Cards, Level, Point } from '../rules/types.ts';

const cards = cardData as Cards;
const level = levelData as Level;
const newSeed = () => Number(new URLSearchParams(location.search).get('seed') ?? Date.now() % 1e9);

function arrow(from: Point, to: Point) {
  if (to.y > from.y) return '↓';
  if (to.y < from.y) return '↑';
  return to.x > from.x ? '→' : '←';
}

export function App() {
  const [game, setGame] = useState(() => createGame(config, cards, level, newSeed()));
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<Point | null>(null);
  const plan = intents(game);
  const hits = shots(game);
  const card = selected === null ? null : cards[game.hand[selected]];
  const playing = game.status === 'playing';

  function clear() {
    setSelected(null);
    setPreview(null);
  }

  function tap(at: Point) {
    if (selected === null || !canPlay(game, selected, at)) return setPreview(null);
    if (!preview || !same(preview, at)) return setPreview(at);
    setGame(reduce(game, { type: 'play', card: selected, at }));
    clear();
  }

  const swimmers = game.raiders.some((r) => r.kind === 'swimmer');
  const hint = !card ? (swimmers ? 'Pick a card. 🏊 cross water and can’t drown.' : 'Pick a card.')
    : !canAfford(game, game.hand[selected!]) ? 'Not enough energy or resources.'
    : preview ? 'Tap the tile again to confirm.' : `${card.text} Tap a lit tile.`;

  return (
    <main>
      <header>
        <h1>Tidewall</h1>
        <span data-testid="hp">🗼 {Math.max(game.hp, 0)}</span>
        <span data-testid="wood">🪵 {game.wood}</span>
        <span data-testid="stone">🪨 {game.stone}</span>
        <span data-testid="energy">⚡ {game.energy}</span>
        <span data-testid="turn">Turn {game.turn + 1}</span>
      </header>

      <p>
        Water {waterAt(config, game.turn)}, then{' '}
        {Array.from({ length: config.forecastTurns }, (_, i) => waterAt(config, game.turn + i + 1)).join(' → ')}
      </p>

      <div className="board" style={{ '--cols': game.heights[0].length, '--rows': game.heights.length } as React.CSSProperties}>
        {game.heights.map((row, y) =>
          row.map((height, x) => {
            const at = { x, y };
            const raider = game.raiders.find((r) => same(r, at));
            const tower = game.towers.find((t) => same(t, at));
            const feature = game.features[keyOf(at)];
            const intent = raider && plan.find((i) => i.id === raider.id);
            const shot = raider ? hits.filter((h) => h.target === raider.id).length : 0;
            const incoming = y === 0 && game.pending.find((p) => p.x === x && p.turn <= game.turn + 1);
            const flooded = isFlooded(game, at);
            const chosen = preview !== null && same(preview, at);
            const inRange = card?.effects.some((e) => e.type === 'build') && preview && range(preview, at) <= config.towerRange;
            const classes = ['tile', `h${height}`, flooded && 'flooded',
              !flooded && isFlooded(game, at, game.turn + 1) && 'warning',
              selected !== null && canPlay(game, selected, at) && 'valid', inRange && 'range', chosen && 'selected'];
            const contents = same(at, game.lighthouse) ? '🗼'
              : raider ? (shot && !intent ? '💥' : `${raider.kind === 'swimmer' ? '🏊' : '⚔'}${intent && intent.type !== 'wait' ? arrow(raider, intent.to) : ''}`)
              : tower ? '🏹'
              : feature === 'forest' ? '🌲'
              : feature === 'rock' ? '🪨'
              : incoming ? (incoming.kind === 'swimmer' ? '🏊!' : '!') : '';
            return (
              <button key={keyOf(at)} data-testid={`tile-${x}-${y}`} data-height={height}
                className={classes.filter(Boolean).join(' ')} onClick={() => tap(at)}
                aria-label={`Column ${x + 1}, row ${y + 1}, height ${height}${flooded ? ', flooded' : ''}${raider ? `, ${raider.kind}` : ''}${tower ? ', tower' : ''}${feature ? `, ${feature}` : ''}`}>
                <span className="piece">{contents}</span>
                {(raider || tower) && <i>{raider ? `♥${raider.hp}` : '●'.repeat(tower!.hp)}{shot ? ` 🎯${shot}` : ''}</i>}
                <small>{height}</small>
              </button>
            );
          }),
        )}
      </div>

      {playing ? (
        <footer>
          <div className="hand">
            {game.hand.map((id, i) => (
              <button key={i} data-card={id} aria-pressed={selected === i}
                className={canAfford(game, id) ? 'card' : 'card dim'}
                onClick={() => { setSelected(selected === i ? null : i); setPreview(null); }}>
                <span>{cards[id].icon}</span>
                <b>{cards[id].name}</b>
                <small>⚡{cards[id].energy}{cards[id].wood ? ` 🪵${cards[id].wood}` : ''}{cards[id].stone ? ` 🪨${cards[id].stone}` : ''}</small>
              </button>
            ))}
          </div>
          <p>{hint}</p>
          <button className="end" onClick={() => { setGame(reduce(game, { type: 'endTurn' })); clear(); }}>End turn</button>
        </footer>
      ) : (
        <footer>
          <p role="status">{game.status === 'won' ? 'You held the lighthouse!' : 'The lighthouse is lost.'}</p>
          <button className="end" onClick={() => { setGame(createGame(config, cards, level, newSeed())); clear(); }}>Play again</button>
        </footer>
      )}
    </main>
  );
}
