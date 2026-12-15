import { useState } from 'react';
import PlayerCaseReports from './PlayerCaseReports';
import PlayerResearchControl from './PlayerResearchControl';

export default function PlayerDossierActions({ caseManagement, reports, payload, player, caseId, loading, onOpenReport, rid }) {
  const [panel, setPanel] = useState('');
  const showReports = reports.length > 0;
  const reportsOpen = showReports && panel === 'reports';
  const researchOpen = Boolean(rid) && panel === 'stats';

  return <>
    <div className="dz-actions" role="group" aria-label="Herramientas de investigación">
      {rid && <button type="button" className="dz-actions__toggle"
        aria-expanded={researchOpen} aria-controls="player-research-content" onClick={() => setPanel(researchOpen ? '' : 'stats')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 16h16M4 13V9m6 4V3m6 10V6" /></svg>
        Estadísticas
        <span className="dz-actions__chevron" aria-hidden="true" />
      </button>}
      {showReports && <button type="button" className="dz-actions__toggle"
        aria-expanded={reportsOpen} aria-controls="linked-reports-content" onClick={() => setPanel(reportsOpen ? '' : 'reports')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3h5l2 3h7v11H3zM6 10h8m-8 3h5" /></svg>
        Reportes
        {reports.length > 0 && <span className="case-reports-control__count">{reports.length}</span>}
        <span className="dz-actions__chevron" aria-hidden="true" />
      </button>}
      {caseManagement}
    </div>
    <div className="dz-action-panels">
      <PlayerCaseReports reports={reports} payload={payload} player={player} caseId={caseId}
        loading={loading} onOpenReport={onOpenReport} open={reportsOpen} />
      {rid && <PlayerResearchControl key={rid} rid={rid} open={researchOpen} />}
    </div>
  </>;
}
