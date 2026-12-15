import { useCallback, useEffect, useMemo, useState } from 'react';
import { unwrapMarkdownFence } from '../markdownUtils';
import PlayerBackgroundPanel from '../PlayerBackgroundPanel';
import PlayerDossierActions from '../player/PlayerDossierActions';
import CaseStaffPanel from '../CaseStaffPanel';
import ErrorAlert from '../ui/ErrorAlert';
import WarningNotice from '../ui/WarningNotice';
import SpecialText from '../ui/SpecialText';
import HighlightedText from '../ui/HighlightedText';
import SpecialTextContent from '../ui/SpecialTextContent';
import Skeleton from '../ui/Skeleton';
import usePlayerCase from '../../src/hooks/usePlayerCase';
import { PlayerCaseClassification, PlayerCommunityVerification } from '../player/PlayerCaseAssessment';
import { summarizeVotes, formatCaseDate } from '../../src/services/casePresentation';
import { mergePlayerProfile } from '../../src/services/playerProfile';
import { playerPath, readPlayerRoute } from '../../src/services/playerRoute';
import { resolvePlayerRid } from '../../shared/playerIdentity';

export default function InvestigationDesk({ initialPlayer, onPlayerResolved, reportsError, path, onNavigate, onOpenReport, onStartReport, mapReport, canManageCases, canEditPlayers, revision }) {
  const [selection] = useState(() => {
    const routePlayer = readPlayerRoute(path).player;
    return routePlayer && (routePlayer.nickname !== initialPlayer?.nickname || routePlayer.rid && routePlayer.rid !== initialPlayer?.rid) ? routePlayer : initialPlayer;
  });
  const [foundPlayer, setFoundPlayer] = useState(null);
  const [investigationCompleted, setInvestigationCompleted] = useState(false);
  const onInvestigationChange = useCallback(result => {
    const identity = result ? {
      nickname: result.nombre === `RID ${result.rid}` ? result.username || '' : result.nombre,
      rid: String(result.rid || ''), names: result.profile?.aliases || [], investigation: result,
    } : null;
    setFoundPlayer(identity);
    setInvestigationCompleted(true);
    if (identity) onPlayerResolved(identity);
  }, [onPlayerResolved]);
  const route = useMemo(() => readPlayerRoute(path), [path]);
  const caseId = route.caseId;
  const requestPlayer = selection || route.player;
  const casePlayer = caseId ? null : foundPlayer || (investigationCompleted ? requestPlayer : null);
  const { payload, loading, error, summaryPending, summaryError, refresh } = usePlayerCase({
    caseId, nickname: casePlayer?.nickname, rid: casePlayer?.rid, revision,
  });
  const dossier = payload?.case || null;
  const player = foundPlayer?.rid ? foundPlayer : dossier?.player || foundPlayer || requestPlayer;
  const identity = requestPlayer || dossier?.player || player;
  const linkedReports = useMemo(() => (payload?.reports || []).map(mapReport), [payload, mapReport]);
  const votes = useMemo(() => summarizeVotes(linkedReports), [linkedReports]);
  useEffect(() => {
    if (!foundPlayer?.nickname || caseId || requestPlayer?.rid || path === '/denunciar' || /^\/(reporte|expediente)\//.test(path)) return;
    const canonical = playerPath(foundPlayer.nickname);
    if (path !== canonical) onNavigate(canonical, true);
  }, [foundPlayer, path, onNavigate, caseId, requestPlayer?.rid]);

  const insights = foundPlayer?.investigation?.reportInsights;
  const published = insights?.aiSummary;
  const samePlayer = foundPlayer?.rid && String(insights?.rid) === foundPlayer.rid
    && (!dossier || String(dossier.player?.rid) === foundPlayer.rid);
  const usePublished = published && samePlayer && !dossier?.classification?.text?.trim()
    && (!payload || linkedReports.length === published.reportCount);
  const analysis = usePublished ? { ...dossier?.classification, ...published } : dossier?.classification;
  const classificationText = unwrapMarkdownFence(analysis?.text || '').trim();
  const classification = player && (loading || classificationText || dossier?.classification?.pending
    || dossier?.classification?.error || summaryPending || summaryError) &&
    <PlayerCaseClassification classification={analysis} text={classificationText} loading={loading}
      waiting={summaryPending} summaryError={summaryError} onRetry={refresh} />;
  const verification = player && (loading || votes.total > 0) && <PlayerCommunityVerification votes={votes} loading={loading} />;
  const caseManagement = player && (
      <button type="button" className="dz-actions__report" onClick={() => {
        const target = player;
        const investigation = target.investigation;
        onStartReport({
          ...target, investigationCompleted,
          ...(investigation ? {
            investigation: {
              ...investigation,
              profile: mergePlayerProfile({
                username: target.nickname, rid: target.rid,
                profile: investigation.currentProfile, reportInsights: investigation.reportInsights,
                reports: target.rid ? linkedReports.filter(report => resolvePlayerRid(report) === resolvePlayerRid(target)) : [],
              }),
            }
          } : {}),
        });
      }}><span aria-hidden="true">+</span> Registrar reporte</button>
  );

  return (
    <main className="investigation-desk" id="reportes-lista">
      {!player && !caseId && <header className="desk-intro"><SpecialTextContent><><h2><SpecialText>Busca un jugador</SpecialText></h2><p>Usa su nombre o RID para <HighlightedText>consultar su ficha o registrar un reporte</HighlightedText>.</p></></SpecialTextContent></header>}
      {reportsError && <WarningNotice error={reportsError} />}
      {route.error && <ErrorAlert error={route.error} />}
      {error && (error.toLowerCase().includes('reports_source') || error.toLowerCase().includes('wordpress')) 
        ? <WarningNotice error={error} />
        : <ErrorAlert error={error} onRetry={refresh} retryLabel={payload ? 'Actualizar' : 'Reintentar'} />
      }
      {payload?.source?.stale && <WarningNotice error="stale_data" />}
      <div className="desk-columns" aria-busy={loading}>
        <section className="case-file" aria-label="Expediente del jugador">
          <header className="case-file__header">
            <div><p className="case-file__eyebrow">H.E.X. / GTA Online</p><h2><SpecialText>Investigación del jugador</SpecialText></h2></div>
            {payload && !error && <dl className="case-file__metadata">
              <div><dt>Reportes</dt><dd>{linkedReports.length}</dd></div>
              {linkedReports.length > 0 && <div><dt>Primer reporte</dt><dd>{formatCaseDate(linkedReports.map(report => report.fecha).filter(Boolean).sort()[0])}</dd></div>}
              {dossier?.updatedAt && <div><dt>Última actualización</dt><dd>{formatCaseDate(dossier.updatedAt, true)}</dd></div>}
            </dl>}
          </header>
          {!player && !caseId && <p className="desk-empty">Sin jugador seleccionado.</p>}
          {!player && caseId && loading && <Skeleton label="Cargando ficha del jugador…" rows={8} />}
          {player && <>
            <PlayerBackgroundPanel
              key={`${identity.nickname}:${identity.rid}:${revision}`}
              username={identity.nickname || ''}
              rid={identity.rid || ''}
              reports={linkedReports}
              investigateToken={1}
              variant="dossier"
              canEditPlayers={canEditPlayers}
              onInvestigationChange={onInvestigationChange}
              classification={classification}
              verification={verification}
              actions={<PlayerDossierActions caseManagement={caseManagement} reports={linkedReports} payload={payload}
                player={player} caseId={caseId} loading={loading} onOpenReport={onOpenReport} rid={player.rid} />}
            />
            {canManageCases && dossier && !loading && !error && <CaseStaffPanel key={dossier.id} caseId={dossier.id} onChanged={refresh} />}
          </>}
        </section>
      </div>
    </main>
  );
}
