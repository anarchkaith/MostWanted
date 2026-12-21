import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { playerInsightsChanges, savePlayerInsightsEdit } from '../../src/services/playerEditing';
import CrewSearch from '../CrewSearch';
import Modal from '../ui/Modal';
import CyberSelect from '../ui/CyberSelect';

const ALIAS_LIMIT = 30;
const ALIAS_MAX_LENGTH = 64;

export default function PlayerInsightsEditor({ insights, username, rid, onSaved }) {
  const [isEditing, setIsEditing] = useState(false);
  const [aliases, setAliases] = useState([]);
  const [draft, setDraft] = useState('');
  const [activeCrew, setActiveCrew] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCrew, setManualCrew] = useState('');
  const [crewQuery, setCrewQuery] = useState('');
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
    setCrewQuery('');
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
    if (isSaving) return;
    if (crewQuery.trim()) {
      setError('Seleccioná una crew de los resultados o pulsá “Usar” para confirmar el nombre escrito.');
      return;
    }
    if (draft.trim()) {
      setError('Agregá el alias escrito a la lista o borrá el campo antes de guardar.');
      return;
    }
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

  const trigger = <div className="pbp-editor">
    <button type="button" className="cyber-button-small mw-cyber-button" onClick={startEditing}
      aria-haspopup="dialog" aria-expanded={isEditing} disabled={isSaving}>Editar jugador</button>
  </div>;
  if (!isEditing) return <>{trigger}</>;

  const close = () => { if (!isSaving) setIsEditing(false); };
  return <>{trigger}{createPortal(<Modal title="Editar ficha del jugador" onClose={close} maxWidth="860px"
    dialogProps={{ className: 'modal player-editor-modal' }}>
    <form className="player-editor" onSubmit={event => { event.preventDefault(); save(); }} aria-busy={isSaving}>
      <p className="player-editor__intro">Corregí los datos de esta cuenta sin modificar sus reportes ni los datos confirmados por Rockstar.</p>
      <fieldset disabled={isSaving} className="player-editor__fields">
        <section className="rfm-panel mw-cyber-panel" aria-labelledby="player-editor-identity">
          <h3 id="player-editor-identity" className="rfm-panel__title cyber-h mw-cyber-heading">Identidad</h3>
          <div className="rfm-field-row">
            <div className="form-group">
              <label className="form-group__label" htmlFor="pbp-player-rid">RID de la cuenta</label>
              <div className="cyber-input-full mw-cyber-input">
                <input id="pbp-player-rid" className="form-group__input" value={rid || insights?.rid || ''} readOnly />
              </div>
              <p className="form-group__hint">La edición no cambia la cuenta asociada.</p>
            </div>
            <div className="form-group">
              <label className="form-group__label" htmlFor="pbp-manual-name">Nombre corregido</label>
              <div className="cyber-input-full mw-cyber-input">
                <input id="pbp-manual-name" className="form-group__input" type="text" value={manualName} maxLength={32}
                  placeholder={insights?.username || username || 'Nombre del jugador'} autoComplete="off"
                  aria-describedby="pbp-manual-name-hint" onChange={event => setManualName(event.target.value)} />
              </div>
              <p id="pbp-manual-name-hint" className="form-group__hint">Se usa cuando no hay un nombre confirmado. Dejalo vacío para quitar la corrección.</p>
            </div>
          </div>
        </section>
        <section className="rfm-panel mw-cyber-panel" aria-labelledby="player-editor-crew">
          <h3 id="player-editor-crew" className="rfm-panel__title cyber-h mw-cyber-heading">Crew del jugador</h3>
          <div className="form-group">
            <label className="form-group__label" htmlFor="pbp-manual-crew">Buscar o indicar una crew</label>
            <CrewSearch id="pbp-manual-crew" value={manualCrew} onChange={setManualCrew} disabled={isSaving}
              multiple={false} onQueryChange={setCrewQuery} />
            <p className="form-group__hint">Buscá por nombre y seleccioná un resultado, o confirmá el nombre escrito con “Usar”. La selección reemplaza la crew manual anterior. Quitarla elimina esa corrección.</p>
            <p className="form-group__hint">Es un dato manual sin verificar: seleccionar una crew no confirma que el jugador pertenezca a ella.</p>
          </div>
          {hasArchive && <div className="form-group">
            <label className="form-group__label" htmlFor="pbp-active-crew">Crew activa del historial</label>
            <CyberSelect id="pbp-active-crew" value={activeCrew} disabled={isSaving} onChange={setActiveCrew}
              aria-label="Crew activa del historial"
              options={[
                { value: '', label: 'Sin crew activa del historial' },
                ...[...new Set([...crews, ...(activeCrew ? [activeCrew] : [])])].map(crew => ({ value: crew, label: crew })),
              ]} />
            <p className="form-group__hint">Solo modifica cuál de las crews registradas se muestra como activa.</p>
          </div>}
        </section>
        {hasArchive ? <section className="rfm-panel mw-cyber-panel" aria-labelledby="player-editor-aliases">
          <h3 id="player-editor-aliases" className="rfm-panel__title cyber-h mw-cyber-heading">Alias manuales</h3>
          <ul className="player-editor__aliases" aria-label="Alias guardados">
            {aliases.map(alias => <li key={alias}>
              <span className="notranslate" translate="no">{alias}</span>
              <button type="button" aria-label={`Quitar alias ${alias}`} onClick={() => setAliases(aliases.filter(item => item !== alias))}>×</button>
            </li>)}
          </ul>
          {!aliases.length && <p className="form-group__hint">No hay alias manuales.</p>}
          <label className="form-group__label" htmlFor="pbp-new-alias">Agregar un alias</label>
          <div className="player-editor__row">
            <div className="cyber-input-full mw-cyber-input">
              <input id="pbp-new-alias" className="form-group__input" type="text" value={draft}
                maxLength={ALIAS_MAX_LENGTH} placeholder="Otro nombre conocido" autoComplete="off"
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addAlias(); } }} />
            </div>
            <button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary" onClick={addAlias}>Agregar alias</button>
          </div>
          <p className="form-group__hint">Hasta {ALIAS_LIMIT} alias. Los nombres confirmados y los reportados se conservan.</p>
        </section> : <p className="form-group__hint">Los alias y la crew activa guardados no están disponibles en esta consulta. No se modificarán.</p>}
      </fieldset>
      {error && <p className="pbp-status pbp-status--error" role="alert">{error}</p>}
      <div className="player-editor__actions">
        <button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary" disabled={isSaving} onClick={close}>Cancelar</button>
        <button type="submit" className="cyber-button-small mw-cyber-button" disabled={isSaving}>{isSaving ? 'Guardando…' : 'Guardar cambios'}</button>
      </div>
    </form>
  </Modal>, document.body)}</>;
}
