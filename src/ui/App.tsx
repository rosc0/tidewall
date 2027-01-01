import { useCallback, useEffect, useRef, useState } from 'react';
import cardData from '../data/cards.json';
import config from '../data/config.json';
import levelData from '../data/level.json';
import { describe, forecastText, previewText, report, whyNotCard, whyNotTile } from '../rules/explain.ts';
import { canPlay, createGame, reduce, same } from '../rules/game.ts';
import type { Cards, GameState, Level, Point } from '../rules/types.ts';
import { BoardView } from './BoardView.tsx';
import { Dialog } from './Dialog.tsx';
import { Energy, Hand } from './Hand.tsx';
import { Stats, TideGauge } from './Hud.tsx';
import { Icon } from './icons.tsx';
import { Popup } from './Popup.tsx';
import { loadProgress, nextTip, saveProgress, tips } from './tips.ts';

const cards = cardData as Cards;
const level = levelData as Level;
const newSeed = () => Number(new URLSearchParams(location.search).get('seed') ?? Date.now() % 1e9);
const newGame = () => createGame(config, cards, level, newSeed());
const canPlayAny = (g: GameState) => g.hand.some((_, i) => g.heights.some((row, y) => row.some((_h, x) => canPlay(g, i, { x, y }))));

export function App() {
  const [game, setGame] = useState(newGame);
  const [run, setRun] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<Point | null>(null);
  const [inspected, setInspected] = useState<Point | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; id: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(loadProgress);
  const [help, setHelp] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  const playing = game.status === 'playing';
  const card = selected === null ? null : cards[game.hand[selected]];
  const tip = progress.started && !help && !busy && !inspected
    ? nextTip({ game, selected, previewing: preview !== null }, new Set(progress.seen)) : null;

  const say = (text: string | null) => setNote(text ? { text, id: Date.now() } : null);
  const remember = (next: typeof progress) => { setProgress(next); saveProgress(next); };
  const learn = (...ids: string[]) => remember({ started: true, seen: [...new Set([...progress.seen, ...ids])] });
  const skipTips = () => learn(...tips.map((t) => t.id));

  function clear() {
    setSelected(null);
    setPreview(null);
    setInspected(null);
    setPeek(null);
  }

  function choose(index: number) {
    setPreview(null);
    setInspected(null);
    setPeek(null);
    if (index >= game.hand.length) return;
    const reason = whyNotCard(game, game.hand[index]);
    say(reason);
    setSelected(selected === index || reason ? null : index);
  }

  function look(turns: number | null) {
    clear();
    say(null);
    setPeek(turns);
  }

  function tap(at: Point) {
    setPeek(null);
    if (selected === null) return setInspected(inspected && same(inspected, at) ? null : at);
    if (!canPlay(game, selected, at)) {
      setPreview(null);
      return say(whyNotTile(game, selected, at));
    }
    say(null);
    if (!preview || !same(preview, at)) return setPreview(at);
    // Doing the thing teaches it, so its tip never needs to come back.
    const id = game.hand[selected];
    if (progress.started) learn('place', 'confirm', ...(id === 'fell' ? ['fell'] : id === 'arrowTower' ? ['tower'] : []));
    setGame(reduce(game, { type: 'play', card: selected, at }));
    clear();
  }

  function endTurn() {
    if (!playing || busy) return;
    const next = reduce(game, { type: 'endTurn' });
    say(report(game, next));
    if (tip?.id === 'end') learn('end');
    setGame(next);
    clear();
  }

  function restart() {
    setGame(newGame());
    setRun(run + 1);
    clear();
    say(null);
  }

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(timer);
  }, [note]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) choose(Number(e.key) - 1);
      else if (e.key === 'e') endTurn();
      else if (e.key === 'Escape') clear();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const settled = useCallback((value: boolean) => setBusy(value), []);
  const info = inspected && !busy ? describe(game, inspected) : null;
  const hint = !playing || (busy && peek === null) ? ''
    : peek !== null ? `The sea ${peek === 1 ? 'after this turn' : `in ${peek} turns`}. Tap Now to come back.`
    : preview ? `${previewText(game, selected!, preview)} Tap again to play.`
    : card ? card.text
    : forecastText(game) ?? 'Pick a card, or tap the board to look around.';

  return (
    <main className={busy ? 'busy' : ''}>
      {/* Comes first so the board can measure it as soon as it mounts. */}
      <div className="stage" ref={stage} />
      <BoardView game={game} run={run} selected={selected} preview={preview} inspected={busy ? null : inspected} peek={peek} stage={stage} onTile={tap} onBusy={settled} />

      <header>
        <h1>Tidewall</h1>
        <Stats game={game} />
        <TideGauge game={game} peek={peek} onPeek={look} />
        <span className="turn" data-testid="turn">Turn {game.turn + 1}</span>
        <button className="round" aria-label="How to play" onClick={() => setHelp(true)}><Icon name="help" /></button>
      </header>

      <footer>
        <p className={note ? 'hint note' : 'hint'} role="status">{note?.text ?? hint}</p>
        <Hand game={game} selected={selected} onSelect={choose} />
        <div className="finish">
          <Energy game={game} />
          <button className={playing && !busy && !canPlayAny(game) ? 'end ready' : 'end'} disabled={!playing || busy} onClick={endTurn}>End turn</button>
        </div>
      </footer>

      {tip && (
        <Popup key={tip.id} anchor={tip.anchor({ game, selected, previewing: preview !== null })} title={tip.title} text={tip.text} ring watch={`${game.turn}${selected}${preview?.x},${preview?.y}`}>
          {tip.button && <button className="main" onClick={() => learn(tip.id)}>{tip.button}</button>}
          <button className="quiet" onClick={skipTips}>Skip all tips</button>
        </Popup>
      )}
      {info && <Popup anchor={`[data-testid="tile-${inspected!.x}-${inspected!.y}"]`} title={info.title} text={info.text} ring watch={game} />}

      {!progress.started && (
        <Dialog title="Tidewall" onClose={() => learn()}>
          <p>Raiders are coming for your lighthouse. Hold them off with towers, and let the tide take the rest.</p>
          <p>Wood and stone come out of the island itself, so every tower leaves the ground a little lower.</p>
          <div className="actions">
            <button className="main" onClick={() => learn()}>Teach me as I play</button>
            <button className="quiet" onClick={skipTips}>Play without tips</button>
          </div>
        </Dialog>
      )}
      {help && (
        <Dialog title="How to play" onClose={() => setHelp(false)}>
          <ul>
            <li><b>Goal.</b> Stop every raider before the lighthouse takes {config.lighthouseHp} hits.</li>
            <li><b>Your turn.</b> You get {config.energy} energy and {config.handSize} cards. Pick a card, tap a tile, then tap it again.</li>
            <li><b>End of turn.</b> Towers fire, raiders follow their arrows, then the tide turns.</li>
            <li><b>Tide.</b> The sea covers all ground below its level. Raiders on it drown and towers on it are lost. Tap the gauge to see the sea in the turns ahead.</li>
            <li><b>High ground.</b> Towers shoot 1 tile from sand, 2 from grass and 3 from high rock, where they also do double damage.</li>
            <li><b>Make your own flood.</b> Dredge lowers a tile in a raider’s path. If the sea covers it at the end of the turn, the raider drowns.</li>
            <li><b>Swimmers.</b> The purple ones can’t drown. Only towers stop them.</li>
          </ul>
          <p className="keys">On a keyboard, 1 to 5 picks a card, E ends the turn and Esc puts a card back.</p>
          <div className="actions">
            <button className="main" onClick={() => setHelp(false)}>Back to the game</button>
            <button className="quiet" onClick={() => { remember({ started: true, seen: [] }); setHelp(false); }}>Show the tips again</button>
          </div>
        </Dialog>
      )}
      {!playing && !busy && (
        <Dialog title={game.status === 'won' ? 'The light still burns' : 'The lighthouse is lost'}>
          <p>{game.status === 'won'
            ? `You stopped every raider in ${game.turn} turns, with ${game.hp} of ${config.lighthouseHp} health left.`
            : `It fell on turn ${game.turn}, with ${game.pending.length + game.raiders.length} raiders still to stop.`}</p>
          {game.status === 'lost' && <p>Try a tower or two before the big landings, on grass or rock where the tide can’t reach.</p>}
          <div className="actions"><button className="main" onClick={restart}>Play again</button></div>
        </Dialog>
      )}
    </main>
  );
}
