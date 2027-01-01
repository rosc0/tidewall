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
 * in the colours used on the board, with the sea drawn over the ones it covers.
 */
export function TideGauge({ game }: { game: GameState }) {
  const { forecastTurns, maxHeight } = game.config;
  const levels = Array.from({ length: forecastTurns + 1 }, (_, i) => waterAt(game.config, game.turn + i));
  const names = ['Now', 'Next', ...levels.slice(2).map((_, i) => `+${i + 2}`)];
  return (
    <div className="tide" data-tip="tide" role="img" data-testid="tide"
      aria-label={`Water level ${levels[0]} now, then ${levels.slice(1).join(', ')}`}>
      {levels.map((level, i) => (
        <div key={i} className={i === 0 ? 'now' : ''}>
          <div className="column">
            {Array.from({ length: maxHeight }, (_, h) => <span key={h} className={`g${h}`} />)}
            <span className="sea" style={{ height: `${(level / maxHeight) * 100}%` }} />
          </div>
          <small>{names[i]}</small>
        </div>
      ))}
    </div>
  );
}
