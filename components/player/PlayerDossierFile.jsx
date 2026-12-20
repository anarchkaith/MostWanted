import Skeleton from '../ui/Skeleton';
import { publicDataText } from '../../shared/publicDataText.js';
import PlayerObservations from '../PlayerObservations';
import CurrentPlayerAvatars from './CurrentPlayerAvatars';
import SocialClubProfileLink from './SocialClubProfileLink';
import CrewChip from '../CrewChip';
import { MembersIcon, LockIcon, GlobeIcon, DivisionIcon, CrewTypeIcon, CalendarIcon } from '../ui/CrewFactIcons';
import { getCrewPrivacyLabel } from '../../src/services/crewSearch';
import { buildCrewLink } from '../../shared/crewLink';

const formatDate = time => new Date(time * 1000).toLocaleDateString('es-ES');
const CREW_TYPES = { chatterBoxes: 'Conversadores', thrillSeekers: 'Buscadores de emociones', rebels: 'Rebeldes', soldiers: 'Soldados', allStars: 'Estrellas' };

function crewCreatedAt(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2000
    ? '' : date.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function CrewFact({ label, value, icon: Icon }) {
  return <div title={`${label}: ${value}`}>
    <dt><Icon /><span className="sr-only">{label}</span></dt>
    <dd>{value}</dd>
  </div>;
}

function CrewDetails({ details }) {
  if (!details) return null;
  const privacy = getCrewPrivacyLabel(details);
  const created = crewCreatedAt(details.createdAt);
  const type = CREW_TYPES[details.crewType];
  const PrivacyIcon = privacy === 'Privada' ? LockIcon : GlobeIcon;
  return <>
    {details.crewMotto && <p className="dz-crews__motto" translate="no">“{details.crewMotto}”</p>}
    <dl className="dz-crews__facts">
      {Number.isSafeInteger(details.memberCount) && details.memberCount >= 0 &&
        <CrewFact label="Integrantes" value={details.memberCount.toLocaleString('es')} icon={MembersIcon} />}
      {details.division && <CrewFact label="División" value={details.division} icon={DivisionIcon} />}
      {type && <CrewFact label="Tipo" value={type} icon={CrewTypeIcon} />}
      {privacy && <CrewFact label="Acceso" value={privacy} icon={PrivacyIcon} />}
      {created && <CrewFact label="Creada" value={created} icon={CalendarIcon} />}
    </dl>
  </>;
}

function NameList({ entries }) {
  return <ol className="dz-names">
    {entries.map((entry, index) => <li key={`${entry.name}-${entry.time}-${index}`} className="dz-names__item">
      <div className="dz-names__main">
        <strong className="dz-names__name notranslate" translate="no">{entry.name}</strong>
        {entry.time > 0 && <time className="dz-names__date" dateTime={new Date(entry.time * 1000).toISOString()}>{formatDate(entry.time)}</time>}
      </div>
      <SocialClubProfileLink name={entry.name} />
    </li>)}
  </ol>;
}

function CrewList({ entries }) {
  return <ul className="dz-crews">
    {entries.map((crew, index) => <li key={`${crew.url}-${index}`} className="dz-crews__item">
      {crew.socialClub && <img className="dz-crews__emblem"
        src={`https://prod.cloud.rockstargames.com/crews/sc/6266/${crew.socialClub.id}/publish/emblem/emblem_256.png`}
        alt="" width="80" height="80" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
      <div className="dz-crews__info">
        <div className="dz-crews__identity">
          <a className="dz-crews__name" href={crew.url} target="_blank" rel="noopener noreferrer" translate="no">{crew.name}</a>
          {!crew.isCurrent && crew.socialClub?.tag && <CrewChip as="span" name={crew.name} tag={crew.socialClub.tag} colour={crew.socialClub.color} />}
        </div>
        <CrewDetails details={crew.socialClub?.details} />
        <PlayerObservations entry={crew} />
      </div>
    </li>)}
  </ul>;
}

export default function PlayerDossierFile({
  investigation, username, rid, isLoading, error, names, crews, onOpenAvatar,
  classification = null, verification = null, actions = null,
  crewLookup = { status: 'idle' }, onRetryCrew, historyLookup = {}, onRetryHistory,
}) {
  const ready = Boolean(investigation);
  const resolvedName = investigation?.nombre || username;
  const socialClubName = resolvedName === `RID ${investigation?.rid || rid}` ? '' : resolvedName;
  const accountStatus = investigation?.accountStatus;
  const loadingIdentity = isLoading || (!ready && !error);
  const playerName = socialClubName || (loadingIdentity ? 'Buscando nombre…' : 'Nombre no disponible');
  const nameTime = investigation?.profile?.nameHistory?.find(entry =>
    entry.name.toLowerCase() === socialClubName?.toLowerCase())?.time;

  const shownRid = investigation?.rid || rid;
  const currentCrews = crews.filter(crew => crew.isCurrent);
  const recordedCrews = crews.filter(crew => !crew.isCurrent);
  const manualCrew = buildCrewLink(investigation?.reportInsights?.manualCrew);

  return <div className="dz-file">
    <section className="dz-identity" aria-label="Identificación">
      <div className="dz-id-card">
        <div className={`dz-identity__body${loadingIdentity || ready ? ' dz-identity__body--with-media' : ''}`}>
          {(loadingIdentity || ready) && <aside className={`dz-identity__media${loadingIdentity ? ' dz-identity__media--loading' : ''}`} aria-label="Avatares del jugador">
            {loadingIdentity
              ? <Skeleton label="Cargando avatares…" rows={2} />
              : investigation && <CurrentPlayerAvatars key={`${investigation.rid}:${investigation.nombre}`} investigation={investigation} onOpen={onOpenAvatar} showLabel={false} />}
          </aside>}
          <div className="dz-identity__main">
            <div className="dz-identity__details">
              <div className="dz-identity__name">
                <h3 className="dz-identity__player notranslate" translate="no"
                  style={{ '--name-length': playerName.length }}>{playerName}</h3>
                {currentCrews.filter(crew => crew.socialClub?.tag).map(crew =>
                  <span className="dz-identity__crew-tag" key={crew.socialClub.id}>
                    <span className="sr-only">Tag de la crew actual: </span>
                    <CrewChip as="span" name={crew.name} tag={crew.socialClub.tag} colour={crew.socialClub.color} />
                  </span>)}
                {accountStatus && <span className={`dz-stamp dz-stamp--${accountStatus.tone || 'neutral'}`}>{accountStatus.label}</span>}
              </div>
              {investigation?.reportInsights?.manualName && !investigation?.reportInsights?.currentName
                && !investigation?.currentProfile?.name && <p className="dz-identity__date">Nombre ingresado manualmente · Sin verificar</p>}
              {nameTime > 0 && <p className="dz-identity__date">Último registro del nombre: <time>{formatDate(nameTime)}</time></p>}
              <div className="dz-identity__meta">
                {shownRid && <div className="dz-rid"><span>RID</span><strong>{shownRid}</strong></div>}
                <SocialClubProfileLink name={socialClubName} />
              </div>
            </div>
            {ready && (manualCrew || currentCrews.length > 0 || ['loading', 'error', 'not-found', 'details-error'].includes(crewLookup.status)
              || (crewLookup.status === 'idle' && !socialClubName)) && <div className="dz-identity__crew">
              <h4 className="dz-label">Crew actual</h4>
              {currentCrews.length > 0 && <CrewList entries={currentCrews} />}
              {manualCrew && <p className="dz-crews__error">
                Indicada manualmente · Sin verificar: <a href={manualCrew.url} target="_blank" rel="noopener noreferrer" translate="no">{manualCrew.name}</a>
              </p>}
              {crewLookup.status === 'loading' && <Skeleton label="Consultando crew…" rows={1} />}
              {crewLookup.status === 'error' && <p className="dz-crews__error" role="alert">
                {publicDataText(crewLookup.error)} <button type="button" onClick={onRetryCrew}>Reintentar</button>
              </p>}
              {crewLookup.status === 'not-found' && <p className="dz-crews__error">No se pudo confirmar la crew de esta cuenta.</p>}
              {['error', 'not-found'].includes(crewLookup.status) && <p className="dz-crews__error">
                {socialClubName ? <>Consultá el perfil en Social Club: <SocialClubProfileLink name={socialClubName} /></> : 'Buscá el nombre del jugador en Social Club para consultar su perfil.'}
              </p>}
              {crewLookup.status === 'idle' && !socialClubName && <p className="dz-crews__error">No se pudo consultar la crew sin un nombre de jugador. Buscá su perfil en Social Club.</p>}
              {crewLookup.status === 'details-error' && <p className="dz-crews__error" role="alert">
                No se pudieron consultar los detalles de la crew. <button type="button" onClick={onRetryCrew}>Reintentar</button>
              </p>}
              {crewLookup.detailsStatus === 'not_found' && <p className="dz-crews__error">
                No se encontraron detalles para el ID de esta crew.
              </p>}
            </div>}
          </div>
        </div>
      </div>
      {ready && (names.length > 0 || recordedCrews.length > 0) && <section className="dz-history" aria-labelledby="identity-history-title">
        <div className="dz-history__heading">
          <h4 id="identity-history-title">Historial de identidad</h4>
          <span>{names.length} alias · {recordedCrews.length} {recordedCrews.length === 1 ? 'crew' : 'crews'}</span>
        </div>
        <div className="dz-identity__history">
          {names.length > 0 && <div className="dz-subsection">
            <h5 className="dz-label">Nombres y alias</h5>
            <NameList entries={names} />
          </div>}
          {recordedCrews.length > 0 && <div className="dz-subsection dz-subsection--recorded-crews">
            <h5 className="dz-label">Crews donde participó</h5>
            <CrewList entries={recordedCrews} />
            {historyLookup.loading && <Skeleton label="Consultando crews registradas…" rows={1} />}
            {historyLookup.failed && <p className="dz-crews__error" role="alert">
              No se pudieron consultar los detalles de algunas crews. <button type="button" onClick={onRetryHistory}>Reintentar</button>
            </p>}
          </div>}
        </div>
      </section>}
    </section>

    {verification}
    {classification && <div className="dz-analysis">
      <div className="dz-section dz-analysis__item">{classification}</div>
    </div>}
    {actions}
  </div>;
}
