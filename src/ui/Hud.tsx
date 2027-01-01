import type { ReactNode } from 'react';
import { waterAt } from '../rules/game.ts';
import type { GameState } from '../rules/types.ts';
import { Icon } from './icons.tsx';

function Stat({ id, icon, label, children }: { id: string; icon: string; label: string; children: ReactNode }) {
  return <span className={`stat ${id}`} data-testid={id} title={label}><Icon name={icon} label={label} />{children}</span>;
}

export function Stats({ game }: { game: GameState }) {
  const left = game.pending.length + game.raiders.length;
  return (
    <div className="stats">
      <Stat id="hp" icon="heart" label="Lighthouse health">{Math.max(game.hp, 0)}</Stat>
      <Stat id="wood" icon="wood" label="Wood">{game.wood}</Stat>
      <Stat id="stone" icon="stone" label="Stone">{game.stone}</Stat>
      <Stat id="left" icon="raider" label="Raiders left">{left}</Stat>
    </div>
  );
}

/**
 * The tide now and over the next turns. Each column stacks the three kinds of ground that can flood,
 * in the colours used on the board, with the sea drawn over the ones it covers. Pressing one shows
 * that sea on the board.
 */
export function TideGauge({ game, peek, onPeek }: { game: GameState; peek: number | null; onPeek: (turns: number | null) => void }) {
  const { forecastTurns, maxHeight } = game.config;
  const levels = Array.from({ length: forecastTurns + 1 }, (_, i) => waterAt(game.config, game.turn + i));
  const names = ['Now', 'Next', ...levels.slice(2).map((_, i) => `+${i + 2}`)];
  return (
    <div className="tide" data-tip="tide" role="group" data-testid="tide" aria-label="Tide forecast">
      {levels.map((level, i) => (
        <button key={i} className={i === 0 ? 'now' : ''} aria-pressed={peek === i}
          aria-label={`${i === 0 ? 'Water now' : `Water in ${i} ${i === 1 ? 'turn' : 'turns'}`}: level ${level}. Show on the board.`}
          onClick={() => onPeek(i === 0 || peek === i ? null : i)}>
          <span className="column">
            {Array.from({ length: maxHeight }, (_, h) => <span key={h} className={`g${h}`} />)}
            <span className="sea" style={{ height: `${(level / maxHeight) * 100}%` }} />
          </span>
          <small>{names[i]}</small>
        </button>
      ))}
    </div>
  );
}
