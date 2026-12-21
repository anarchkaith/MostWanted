import { useRef, useState } from 'react';
import { playerInsightsChanges, savePlayerInsightsEdit } from '../../src/services/playerEditing';

const ALIAS_LIMIT = 30;
const ALIAS_MAX_LENGTH = 64;

export default function PlayerInsightsEditor({ insights, username, rid, onSaved }) {
  const [isEditing, setIsEditing] = useState(false);
  const [aliases, setAliases] = useState([]);
  const [draft, setDraft] = useState('');
  const [activeCrew, setActiveCrew] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCrew, setManualCrew] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const original = useRef(null);

  const crews = insights?.crews || [];
  const hasArchive = Array.isArray((isEditing ? original.current : insights)?.manualAliases);

  const startEditing = () => {
    original.current = insights ? {
      ...insights,
      manualAliases: Array.isArray(insights.manualAliases) ? [...insights.manualAliases] : undefined,
    } : null;
    setAliases(insights?.manualAliases || []);
    setActiveCrew(insights?.activeCrew || '');
    setManualName(insights?.manualName || '');
    setManualCrew(insights?.manualCrew || '');
    setDraft('');
    setError(null);
    setIsEditing(true);
  };

  const addAlias = () => {
    const alias = draft.trim();
    if (!alias) return;
    if (alias.length > ALIAS_MAX_LENGTH) return setError(`El alias no puede superar ${ALIAS_MAX_LENGTH} caracteres.`);
    if (aliases.length >= ALIAS_LIMIT) return setError(`Podés agregar hasta ${ALIAS_LIMIT} alias manuales.`);
    if (aliases.some(item => item.toLowerCase() === alias.toLowerCase())) return setError('Ese alias ya está en la lista.');
    setAliases([...aliases, alias]);
    setDraft('');
    setError(null);
  };

  const save = async () => {
    if (manualName.trim() && !/^[A-Za-z0-9_-]{1,32}$/.test(manualName.trim())) {
      setError('Ingresá un nombre válido: hasta 32 letras, números, guiones o guiones bajos.');
      return;
    }
    if (manualCrew.trim() && (!/[a-z0-9]/i.test(manualCrew) || /[\x00-\x1f\x7f<>/\\]/.test(manualCrew))) {
      setError('Ingresá el nombre de la crew, sin enlaces ni caracteres especiales.');
      return;
    }
    const changes = playerInsightsChanges({ original: original.current, aliases, activeCrew, manualName, manualCrew });
    if (!Object.keys(changes).length) {
      setError('No hay cambios para guardar.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await savePlayerInsightsEdit({
        username: insights?.username || username,
        rid: rid || insights?.rid || '',
        changes,
      });
      setIsEditing(false);
      onSaved?.();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isEditing) {
    return <div className="pbp-editor">
      <button type="button" className="cyber-button-small mw-cyber-button" onClick={startEditing}>Editar jugador</button>
    </div>;
  }

  return <form className="pbp-editor" onSubmit={event => { event.preventDefault(); save(); }}>
    <label className="pbp-current__label" htmlFor="pbp-manual-name">Nombre ingresado manualmente</label>
    <input id="pbp-manual-name" type="text" value={manualName} maxLength={32}
      onChange={event => setManualName(event.target.value)} />
    <p>Se usa si no hay un nombre confirmado por el perfil. Verificá que corresponda al RID.</p>
    <label className="pbp-current__label" htmlFor="pbp-manual-crew">Crew indicada manualmente</label>
    <input id="pbp-manual-crew" type="text" value={manualCrew} maxLength={100} placeholder="Nombre de la crew"
      onChange={event => setManualCrew(event.target.value)} />
    <p>Se mostrará como dato sin verificar. Para quitarla, dejá este campo vacío.</p>
    {!hasArchive && <p>Los alias y la crew activa guardados no están disponibles en esta consulta. No se modificarán.</p>}
    {hasArchive && <>
    <div className="pbp-current__label">Alias manuales</div>
    <div className="pbp-current__crews">
      {aliases.map(alias => <span key={alias} className="pbp-chip">
        <strong>{alias}</strong>{' '}
        <button type="button" aria-label={`Quitar alias ${alias}`} onClick={() => setAliases(aliases.filter(item => item !== alias))}>×</button>
      </span>)}
    </div>
    <div className="pbp-editor__row">
      <input type="text" value={draft} maxLength={ALIAS_MAX_LENGTH} placeholder="Nuevo alias" aria-label="Nuevo alias"
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addAlias(); } }} />
      <button type="button" className="cyber-button-small mw-cyber-button" onClick={addAlias}>Agregar alias</button>
    </div>

    <label className="pbp-current__label" htmlFor="pbp-active-crew">Crew activo</label>
    <select id="pbp-active-crew" value={activeCrew} onChange={event => setActiveCrew(event.target.value)}>
      <option value="">Sin crew activo</option>
      {crews.map(crew => <option key={crew} value={crew}>{crew}</option>)}
    </select>
    </>}

    {error && <p className="pbp-status pbp-status--error" role="alert">{error}</p>}
    <div className="pbp-editor__row">
      <button type="submit" className="cyber-button-small mw-cyber-button" disabled={isSaving}>{isSaving ? 'Guardando…' : 'Guardar'}</button>
      <button type="button" className="cyber-button-small mw-cyber-button" disabled={isSaving} onClick={() => setIsEditing(false)}>Cancelá</button>
    </div>
  </form>;
}
