import { waterAt } from '../rules/game.ts';
import type { Config } from '../rules/types.ts';

interface Props { config: Config; turn: number; peek: number; onPeek: (turns: number) => void }

/** The forecast as a stack of tile heights per turn, blue where they flood. Tap one to see the board at that tide. */
export function TideGauge({ config, turn, peek, onPeek }: Props) {
  const levels = Array.from({ length: config.maxHeight + 1 }, (_, i) => config.maxHeight - i);
  return (
    <div className="gauge" role="group" aria-label="Tide forecast">
      {Array.from({ length: config.forecastTurns + 1 }, (_, ahead) => {
        const water = waterAt(config, turn + ahead);
        return (
          <button key={ahead} data-testid={`tide-${ahead}`} aria-pressed={peek === ahead} onClick={() => onPeek(ahead)}
            aria-label={`${ahead ? `In ${ahead} turns` : 'Now'}, water ${water}`}>
            {ahead ? `In ${ahead}: water ${water}` : `Now: water ${water}`}
            {levels.map((h) => <span key={h} className={`h${h}${h < water ? ' flooded' : ''}`}>{h}</span>)}
          </button>
        );
      })}
    </div>
  );
}
