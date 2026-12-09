import { useState } from 'react';
import { getCrewPrivacyLabel } from '../src/services/crewSearch';
import SpecialTextContent from './ui/SpecialTextContent';
import CrewChip from './CrewChip';
import { MembersIcon, LockIcon, GlobeIcon, DivisionIcon } from './ui/CrewFactIcons';
import '../styles/CrewCard.css';

export const CREW_TYPES = { chatterBoxes: 'Chatter Boxes', thrillSeekers: 'Thrill Seekers', rebels: 'Rebels', soldiers: 'Soldiers', allStars: 'All Stars' };

function formatCreatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2000) return '';
  return `Creada el ${date.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

function CrewEmblem({ url }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <span className="crew-card__emblem crew-card__emblem--empty" aria-hidden="true" />;
  return <img className="crew-card__emblem" src={url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function PlusIcon() {
  return (
    <svg className="crew-card__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z" fill="currentColor" />
    </svg>
  );
}

export default function CrewCard({ id, index, crew, isActive, onChoose }) {
  const privacy = getCrewPrivacyLabel(crew);
  const PrivacyIcon = privacy === 'Privada' ? LockIcon : GlobeIcon;
  const created = formatCreatedAt(crew.createdAt);
  const members = Number.isSafeInteger(crew.memberCount)
    ? `${crew.memberCount.toLocaleString('es')} ${crew.memberCount === 1 ? 'miembro' : 'miembros'}` : '';

  return (
    <button type="button" role="option" aria-selected={isActive} id={`${id}-option-${index}`}
      className="crew-card" data-crew-type={CREW_TYPES[crew.crewType] ? crew.crewType : 'unknown'}
      onMouseDown={event => event.preventDefault()} onClick={() => onChoose(crew)}>
      <span className="crew-card__media">
        <CrewEmblem url={crew.emblemUrl} />
        {crew.crewTag && <CrewChip as="span" name={crew.crewName} tag={crew.crewTag} colour={crew.crewColour} />}
      </span>
      <span className="crew-card__identity">
        <strong className="crew-card__name" translate="no"><SpecialTextContent>{crew.crewName}</SpecialTextContent></strong>
        {crew.crewMotto && <span className="crew-card__motto"><SpecialTextContent>“{crew.crewMotto}”</SpecialTextContent></span>}
      </span>
      <span className="crew-card__facts">
        <span className="crew-card__stats">
          {members && <span className="crew-card__stat"><MembersIcon />{members}</span>}
          {crew.division && <span className="crew-card__stat"><DivisionIcon />División {crew.division}</span>}
        </span>
        <span className="crew-card__badges">
          {privacy && <span className="crew-card__badge crew-card__badge--icon" title={privacy} role="img" aria-label={privacy}><PrivacyIcon /></span>}
        </span>
        {created && <span className="crew-card__created">{created}</span>}
      </span>
      <span className="crew-card__action" aria-hidden="true"><PlusIcon /></span>
    </button>
  );
}
