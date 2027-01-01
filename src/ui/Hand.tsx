import { whyNotCard } from '../rules/explain.ts';
import type { GameState } from '../rules/types.ts';
import { Icon } from './icons.tsx';

function Cost({ icon, amount, short }: { icon: string; amount?: number; short: boolean }) {
  return amount ? <span className={short ? 'short' : ''}><Icon name={icon} />{amount}</span> : null;
}

export function Hand({ game, selected, onSelect }: { game: GameState; selected: number | null; onSelect: (index: number) => void }) {
  return (
    <div className="hand" role="group" aria-label="Your cards">
      {game.hand.map((id, i) => {
        const card = game.cards[id];
        const reason = whyNotCard(game, id);
        const cost = [`${card.energy} energy`, card.wood && `${card.wood} wood`, card.stone && `${card.stone} stone`].filter(Boolean).join(', ');
        return (
          <button key={i} data-card={id} aria-pressed={selected === i} aria-label={`${card.name}. ${card.text} Costs ${cost}.`}
            className={reason ? 'card dim' : 'card'} onClick={() => onSelect(i)}>
            <span className={`art ${id}`}><Icon name={card.icon} /></span>
            <b>{card.name}</b>
            <span className="text">{card.text}</span>
            <span className="cost">
              <Cost icon="energy" amount={card.energy} short={game.energy < card.energy} />
              <Cost icon="wood" amount={card.wood} short={game.wood < (card.wood ?? 0)} />
              <Cost icon="stone" amount={card.stone} short={game.stone < (card.stone ?? 0)} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Energy({ game }: { game: GameState }) {
  return (
    <div className="energy" data-testid="energy" role="img" aria-label={`${game.energy} of ${game.config.energy} energy`}>
      {Array.from({ length: game.config.energy }, (_, i) => <span key={i} className={i < game.energy ? 'full' : ''}><Icon name="energy" /></span>)}
    </div>
  );
}
