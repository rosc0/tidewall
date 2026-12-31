import { useState } from 'react';
import cardData from '../data/cards.json';
import config from '../data/config.json';
import level from '../data/level.json';
import { canAfford, canPlay, createGame, floodsIn, intents, isFlooded, keyOf, range, reduce, same, shots, waterAt } from '../rules/game.ts';
import type { Cards, Point } from '../rules/types.ts';
import { TideGauge } from './TideGauge.tsx';

const cards = cardData as Cards;
/** The water is drawn just under its level, so land at that height still stands clear of it. */
const WATER_DIP = 0.35;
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
  /** How many turns ahead the water is drawn. */
  const [peek, setPeek] = useState(0);
  const plan = intents(game);
  const hits = shots(game);
  const card = selected === null ? null : cards[game.hand[selected]];
  const playing = game.status === 'playing';
  const ready = selected !== null && preview !== null && canPlay(game, selected, preview);
  const delta = !ready ? 0 : card!.effects.reduce((sum, e) => sum + (e.type === 'height' ? e.delta : 0), 0);
  // The board as it would be after the previewed card, so its new height and flood time show before confirming.
  const view = !delta ? game : {
    ...game,
    heights: game.heights.map((row, y) => row.map((h, x) => (same({ x, y }, preview!) ? h + delta : h))),
  };
  const water = waterAt(config, game.turn + peek);

  function clear() {
    setSelected(null);
    setPreview(null);
  }

  function tap(at: Point) {
    if (!ready || !same(preview!, at)) return setPreview(at);
    setGame(reduce(game, { type: 'play', card: selected, at }));
    clear();
  }

  function describe(at: Point) {
    const digger = plan.find((i) => i.type === 'dig' && game.raiders.some((r) => r.id === i.id && same(r, at)));
    if (digger?.type === 'dig') {
      const left = `${digger.turns} turn${digger.turns > 1 ? 's' : ''} left`;
      return digger.result.delta < 0 ? `Raider digging down a wall, ${left}.` : `Raider building a ramp up, ${left}.`;
    }
    const turns = floodsIn(view, at);
    const change = delta ? `${game.heights[at.y][at.x]} → ` : '';
    const flood = turns === null ? `Dry for the next ${config.forecastTurns} turns.`
      : turns === 0 ? 'Under water.' : turns === 1 ? 'Floods next turn.' : `Floods in ${turns} turns.`;
    return `Height ${change}${view.heights[at.y][at.x]}. ${flood}`;
  }

  const hint = !card ? (preview ? describe(preview) : 'Pick a card, or tap a tile to check it.')
    : !canAfford(game, game.hand[selected!]) ? 'Not enough energy or resources.'
    : ready ? `${describe(preview!)} Tap again to confirm.`
    : preview ? `Can't play ${card.name} here. ${describe(preview)}` : `${card.text} Tap a lit tile.`;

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

      <TideGauge config={config} turn={game.turn} peek={peek} onPeek={setPeek} />

      <div className="sea" style={{ '--cols': game.heights[0].length, '--rows': game.heights.length } as React.CSSProperties}>
      <div className="board">
        {view.heights.map((row, y) =>
          row.map((height, x) => {
            const at = { x, y };
            const raider = game.raiders.find((r) => same(r, at));
            const tower = game.towers.find((t) => same(t, at));
            const feature = game.features[keyOf(at)];
            const intent = raider && plan.find((i) => i.id === raider.id);
            const shot = raider ? hits.filter((h) => h.target === raider.id).length : 0;
            const incoming = y === 0 && game.pending.some((p) => p.x === x && p.turn <= game.turn + 1);
            const flooded = isFlooded(view, at, game.turn + peek);
            const floods = floodsIn(view, at);
            const chosen = preview !== null && same(preview, at);
            const inRange = ready && card!.effects.some((e) => e.type === 'build') && range(preview!, at) <= config.towerRange;
            const classes = ['tile', `h${height}`, flooded && 'flooded',
              selected !== null && canPlay(game, selected, at) && 'valid', inRange && 'range', chosen && 'selected'];
            const contents = same(at, game.lighthouse) ? '🗼'
              : raider ? (shot && !intent ? '💥' : `${intent?.type === 'dig' ? '⛏' : '⚔'}${intent && intent.type !== 'wait' ? arrow(raider, intent.to) : ''}`)
              : tower ? '🏹'
              : feature === 'forest' ? '🌲'
              : feature === 'rock' ? '🪨'
              : incoming ? '!' : '';
            return (
              <button key={keyOf(at)} data-testid={`tile-${x}-${y}`} data-height={game.heights[y][x]}
                style={{ '--level': flooded ? water - WATER_DIP : height, '--depth': water - height } as React.CSSProperties}
                className={classes.filter(Boolean).join(' ')} onClick={() => tap(at)}
                aria-label={`Column ${x + 1}, row ${y + 1}, height ${height}${floods === 0 ? ', flooded' : floods ? `, floods in ${floods}` : ''}${raider ? (intent?.type === 'dig' ? ', raider digging' : ', raider') : ''}${tower ? ', tower' : ''}${feature ? `, ${feature}` : ''}`}>
                <span className={raider ? 'piece raider' : 'piece'}>{contents}</span>
                {(raider || tower) && <i>{'●'.repeat((raider ?? tower)!.hp)}{shot ? ' 🎯' : ''}</i>}
                {floods !== null && floods > 0 && !flooded && <em>{raider || tower ? '' : '💧'}{floods}</em>}
                <small>{height}</small>
              </button>
            );
          }),
        )}
      </div>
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
          <p className="hint">{hint}</p>
          <button className="end" onClick={() => { setGame(reduce(game, { type: 'endTurn' })); clear(); setPeek(0); }}>End turn</button>
        </footer>
      ) : (
        <footer>
          <p role="status">{game.status === 'won' ? 'You held the lighthouse!' : 'The lighthouse is lost.'}</p>
          <button className="end" onClick={() => { setGame(createGame(config, cards, level, newSeed())); clear(); setPeek(0); }}>Play again</button>
        </footer>
      )}
    </main>
  );
}
