import { useReducer } from 'react';
import PlayerAvatarImage from '../PlayerAvatarImage';
import Skeleton from '../ui/Skeleton';
import { isRockstarPlayerAvatar } from '../../src/services/playerAvatars';
import { createPlayerAvatarSlots, playerAvatarReducer, visiblePlayerAvatarSlots } from '../../src/services/playerAvatarState';

export default function CurrentPlayerAvatars({ investigation, onOpen, label, showLabel = true }) {
  const [slots, dispatch] = useReducer(playerAvatarReducer, investigation.avatares || [], createPlayerAvatarSlots);
  const visible = visiblePlayerAvatarSlots(slots);
  return <div className="pbp-current-photos">
      {showLabel && <div className="pbp-current__label">{label || (investigation.rid ? 'Avatares actuales' : 'Avatares archivados')}</div>}
      {visible.length > 0 ? <div className="pbp-current__avatars">
        {visible.map(slot => (
          <button type="button" key={slot.index} className="pbp-current__avatar" aria-label={`Ampliar avatar ${slot.index + 1}`}
            disabled={!slot.src || slot.failed}
            onClick={() => onOpen({ src: slot.src, label: `Avatar ${slot.index + 1} de ${investigation.nombre}`, normalizeAlpha: isRockstarPlayerAvatar(slot.originalUrl) })}>
            <div className="pbp-current__avatar-stage">
              {!slot.loaded && <Skeleton label={`Cargando avatar ${slot.index + 1}…`} rows={1} className="mw-skeleton--avatar" />}
              <PlayerAvatarImage key={slot.src} className="pbp-current__avatar-image" src={slot.src} alt={`Avatar ${slot.index + 1}`} normalizeAlpha={isRockstarPlayerAvatar(slot.originalUrl)}
                onLoad={() => dispatch({ type: 'loaded', index: slot.index, src: slot.src })}
                onError={() => dispatch({ type: 'error', index: slot.index, src: slot.src })} />
            </div>
          </button>
        ))}
      </div> : <div className="pbp-avatar-placeholder" role="img" aria-label="Avatar no disponible">
        <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <path className="pbp-avatar-placeholder__frame" d="M16 40V18h22M82 18h22v22M104 80v22H82M38 102H16V80" />
          <circle className="pbp-avatar-placeholder__figure" cx="60" cy="46" r="15" />
          <path className="pbp-avatar-placeholder__figure" d="M31 94c1-19 12-29 29-29s28 10 29 29" />
          <path className="pbp-avatar-placeholder__line" d="M25 94h70" />
        </svg>
        <span>Avatar no disponible</span>
      </div>}
    </div>;
}
