import React, { useEffect, useMemo, useState } from 'react';
import usePlayerInvestigation from './usePlayerInvestigation';
import ImageViewer from './ImageViewer';
import { enrichRecordedCrews, mergePlayerProfile } from '../src/services/playerProfile';
import { findRecordedCrew } from '../src/services/crewSearch';
import { fetchSocialClubAccount } from '../src/services/socialClubCareer';
import PlayerIdentification from './player/PlayerIdentification';
import PlayerAvatarHistory from './player/PlayerAvatarHistory';
import PlayerNameHistory from './player/PlayerNameHistory';
import PlayerCrewHistory from './player/PlayerCrewHistory';
import PlayerInsightsEditor from './player/PlayerInsightsEditor';
import PlayerDossierFile from './player/PlayerDossierFile';
import Skeleton from './ui/Skeleton';
import WarningNotice from './ui/WarningNotice';

const normalizeName = value => String(value || '').trim().toLowerCase();

export default function PlayerBackgroundPanel({
  username = '',
  rid = '',
  variant = 'default',
  onInvestigationChange = null,
  investigateToken = 0,
  initialInvestigation = null,
  reports = null,
  onInvestigatingChange = null,
  caseManagement = null,
  classification = null,
  verification = null,
  canEditPlayers = false,
}) {
  const request = useMemo(() => investigateToken > 0 ? { username, rid, token: investigateToken } : null, [username, rid, investigateToken]);
  const { investigation, isLoading, error, reload } = usePlayerInvestigation({
    request, initialInvestigation, onChange: onInvestigationChange, onLoadingChange: onInvestigatingChange,
  });
  const [expandedAvatar, setExpandedAvatar] = useState(null);
  const [crewAttempt, setCrewAttempt] = useState(0);
  const [crewLookup, setCrewLookup] = useState({ status: 'idle', crew: null, error: '' });
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [historyLookup, setHistoryLookup] = useState({ key: '', details: {}, loading: false, failed: false });
  const closeAvatar = React.useCallback(() => setExpandedAvatar(null), []);
  const resolvedRid = investigation?.rid || rid;
  const lookupName = investigation?.nombre && !investigation.nombre.startsWith('RID ')
    ? investigation.nombre : username;
  const crewLookupKey = `${resolvedRid}:${lookupName}`;

  useEffect(() => {
    if (variant !== 'dossier' || !investigation || !resolvedRid || !lookupName) {
      setCrewLookup({ status: 'idle', crew: null, error: '' });
      return;
    }
    const controller = new AbortController();
    setCrewLookup({ key: crewLookupKey, status: 'loading', crew: null, error: '' });
    fetchSocialClubAccount({ username: lookupName, rid: resolvedRid, signal: controller.signal })
      .then(({ account, crewDetails }) => {
        if (controller.signal.aborted) return;
        const crew = account?.crew || null;
        const detailsStatus = crewDetails?.status;
        const hasDetails = detailsStatus === 'ready' && crewDetails.data
          && typeof crewDetails.data === 'object' && !Array.isArray(crewDetails.data);
        setCrewLookup({
          key: crewLookupKey,
          status: !account ? 'not-found' : crew && !hasDetails && detailsStatus !== 'not_found' ? 'details-error' : 'ready',
          crew: crew ? { ...crew, details: hasDetails ? crewDetails.data : null } : null,
          detailsStatus,
          error: '',
        });
      })
      .catch(error => {
        if (!controller.signal.aborted) setCrewLookup({ key: crewLookupKey, status: 'error', crew: null, error: error.message });
      });
    return () => controller.abort();
  }, [investigation, resolvedRid, lookupName, crewLookupKey, crewAttempt, variant]);

  const currentCrewLookup = crewLookup.key === crewLookupKey ? crewLookup : { status: 'idle', crew: null };

  const displayedProfile = useMemo(() => investigation ? mergePlayerProfile({
    username, rid: investigation.rid || rid, profile: investigation.currentProfile,
    reportInsights: investigation.reportInsights, reports: reports || [], currentAvatars: investigation.avatares || [],
    socialClubCrew: currentCrewLookup.crew,
  }) : null, [investigation, username, rid, reports, currentCrewLookup.crew]);
  const historyKey = JSON.stringify({
    identity: crewLookupKey,
    crews: [...new Map((displayedProfile?.crewHistory || [])
      .filter(crew => !crew.isCurrent).map(crew => [crew.url, { name: crew.name, url: crew.url }])).values()],
  });
  useEffect(() => {
    if (variant !== 'dossier') return undefined;
    const { crews } = JSON.parse(historyKey);
    if (!crews.length) return undefined;
    const controller = new AbortController();
    setHistoryLookup({ key: historyKey, details: {}, loading: true, failed: false });
    const load = async () => {
      for (const crew of crews) {
        try {
          const detail = await findRecordedCrew({ crew, signal: controller.signal });
          if (controller.signal.aborted) return;
          if (detail) setHistoryLookup(current => current.key === historyKey
            ? { ...current, details: { ...current.details, [crew.url]: detail } } : current);
        } catch (error) {
          if (controller.signal.aborted) return;
          console.error('[crews] No se pudieron consultar los detalles de una crew registrada.', error);
          setHistoryLookup(current => current.key === historyKey ? { ...current, failed: true } : current);
        }
      }
      if (!controller.signal.aborted) setHistoryLookup(current => current.key === historyKey ? { ...current, loading: false } : current);
    };
    load();
    return () => controller.abort();
  }, [historyKey, historyAttempt, variant]);

  const displayedName = normalizeName(investigation?.nombre || displayedProfile?.name);
  const otherNameEntries = useMemo(() => (displayedProfile?.nameHistory || [])
    .filter(entry => normalizeName(entry.name) !== displayedName), [displayedProfile, displayedName]);
  const currentHistoryLookup = historyLookup.key === historyKey ? historyLookup : { details: {}, loading: false, failed: false };
  const crewEntries = enrichRecordedCrews(displayedProfile?.crewHistory || [], currentHistoryLookup.details);
  const avatarHistory = investigation && (
    <PlayerAvatarHistory avatars={displayedProfile?.historicalAvatars || []} playerName={investigation.nombre} onOpen={setExpandedAvatar} />
  );
  const showHistory = Boolean(investigation || !error);
  const namesPanel = showHistory && <PlayerNameHistory entries={otherNameEntries} ready={Boolean(investigation)} />;
  const crewsPanel = showHistory && <PlayerCrewHistory entries={crewEntries} ready={Boolean(investigation)} />;
  if ((!username || username.trim().length === 0) && !rid) {
    return null;
  }

  // Mantener el panel visible cuando hay carga o error para informar estado de APIs.
  if (variant !== 'dossier' && !investigation?.nombre && !isLoading && !error) {
    return null;
  }

  return (
    <>
      {expandedAvatar && <ImageViewer image={expandedAvatar} onClose={closeAvatar} />}
      <div className={`player-background-panel${variant === 'dossier' ? ' player-background-panel--dossier' : ''}`}>
        {variant !== 'dossier' && <div className="pbp-header">
          <span className="pbp-icon">🔍</span>
          <span className="pbp-title">FICHA DE ANTECEDENTES</span>
        </div>}

        <div className="pbp-content">
          {isLoading && (
            <Skeleton label="Cargando información del jugador…" rows={2} />
          )}

          {error && (
            <div className="pbp-status pbp-status--error" role="alert">
              <strong className="pbp-status__title">Error en la investigación</strong>
              <span className="pbp-status__detail">{error}</span>
            </div>
          )}
          {investigation?.warnings?.length > 0 && <div className="warning-notice-stack">
            {investigation.warnings.map(warning => <WarningNotice key={`${investigation.timestamp}-${warning}`} error={warning} />)}
          </div>}

          {canEditPlayers && investigation?.reportInsights && <PlayerInsightsEditor
            insights={investigation.reportInsights} username={username} rid={rid} onSaved={reload} />}

          {variant === 'dossier' && <PlayerDossierFile investigation={investigation} username={username} rid={rid} isLoading={isLoading} error={error}
            names={otherNameEntries} crews={crewEntries} historicalAvatars={displayedProfile?.historicalAvatars || []}
            crewLookup={currentCrewLookup} onRetryCrew={() => setCrewAttempt(value => value + 1)}
            historyLookup={currentHistoryLookup} onRetryHistory={() => setHistoryAttempt(value => value + 1)}
            onOpenAvatar={setExpandedAvatar} classification={classification} verification={verification} caseManagement={caseManagement} />}

          {variant !== 'dossier' && investigation && <div className="pbp-current">
            <PlayerIdentification investigation={investigation} username={username} rid={rid}
              isLoading={isLoading} error={error} onOpenAvatar={setExpandedAvatar} />
            <section className="pbp-intel-panel" aria-label="Historial del jugador">
              <h3 className="pbp-panel-title">Historial</h3>
              {namesPanel}
              {crewsPanel}
              {avatarHistory}
            </section>
          </div>}
        </div>
      </div>
    </>
  );
}
