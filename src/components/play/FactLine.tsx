import type { GameCandidate, GameData } from '../../lib/daily-game';
import { factFor } from '../../lib/play-facts';

/** The one thing a reveal teaches, with the way to the model's page. */
export default function FactLine({ data, model }: { data: GameData; model: GameCandidate }) {
  return <p className="play-fact">{factFor(data.candidates, model, data.axis)}{' '}
    {model.path ? <a href={model.path}>{model.family} page</a> : null}
  </p>;
}
