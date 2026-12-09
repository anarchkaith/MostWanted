import { useState } from 'react';
import CyberButtonLabel from '../ui/CyberButtonLabel';
import PlayerCaseReports from './PlayerCaseReports';
import PlayerResearchControl from './PlayerResearchControl';

export default function PlayerDossierActions({ caseManagement, reports, payload, player, caseId, loading, onOpenReport, rid }) {
  const [reportsOpen, setReportsOpen] = useState(false);
  const [researchOpen, setResearchOpen] = useState(false);
  const showReports = loading || reports.length > 0;
  const hasOpenPanel = (showReports && reportsOpen) || (rid && researchOpen);

  return <>
    <div className="dz-actions">
      {caseManagement}
      {showReports && <button type="button" className="case-reports-control__toggle cyber-button-small mw-cyber-button mw-cyber-button--secondary"
        aria-expanded={reportsOpen} aria-controls="linked-reports-content" onClick={() => setReportsOpen(value => !value)}>
        <CyberButtonLabel>{reportsOpen ? 'Ocultar reportes' : 'Ver reportes'}</CyberButtonLabel>
        {reports.length > 0 && <span className="case-reports-control__count">{reports.length}</span>}
      </button>}
      {rid && <button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary"
        aria-expanded={researchOpen} aria-controls="player-research-content" onClick={() => setResearchOpen(value => !value)}>
        <CyberButtonLabel>{researchOpen ? 'Ocultar investigación' : 'Investigar'}</CyberButtonLabel>
      </button>}
    </div>
    <div className={`dz-action-panels${hasOpenPanel ? ' dz-action-panels--open' : ''}`}>
      <PlayerCaseReports reports={reports} payload={payload} player={player} caseId={caseId}
        loading={loading} onOpenReport={onOpenReport} open={reportsOpen} />
      {rid && <PlayerResearchControl rid={rid} open={researchOpen} />}
    </div>
  </>;
}
