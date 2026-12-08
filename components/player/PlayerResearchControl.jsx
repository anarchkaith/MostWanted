import { useState } from 'react';
import CyberButtonLabel from '../ui/CyberButtonLabel';
import PlayerResearchStats from './PlayerResearchStats';

export default function PlayerResearchControl({ rid }) {
  const [open, setOpen] = useState(false);
  return <div className="player-research-control">
    <button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary"
      aria-expanded={open} aria-controls="player-research-content" onClick={() => setOpen(value => !value)}>
      <CyberButtonLabel>{open ? 'Ocultar datos del jugador' : 'Investigar datos del jugador'}</CyberButtonLabel>
    </button>
    <div id="player-research-content" hidden={!open}>
      {open && <PlayerResearchStats rid={rid} />}
    </div>
  </div>;
}
