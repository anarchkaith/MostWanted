import PlayerResearchStats from './PlayerResearchStats';

export default function PlayerResearchControl({ rid, open }) {
  return <div id="player-research-content" hidden={!open}>
    {open && <PlayerResearchStats rid={rid} />}
  </div>;
}
