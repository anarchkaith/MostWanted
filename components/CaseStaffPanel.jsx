import { useEffect, useState } from 'react';
import { requestCase } from '../src/services/casesService';
import { formatCaseDate } from '../src/services/casePresentation';
import Alert from './ui/Alert';
import Badge from './ui/Badge';
import Button from './ui/Button';
import Section from './ui/Section';
import TextArea from './ui/TextArea';
import Skeleton from './ui/Skeleton';

export default function CaseStaffPanel({ caseId, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    requestCase(`/${encodeURIComponent(caseId)}/staff`, { signal: controller.signal })
      .then(setData)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [caseId, version]);
  const save = async event => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await requestCase(`/${encodeURIComponent(caseId)}/notes`, {
        method: 'POST',
        body: { text: text.trim() },
      });
      setText('');
      setVersion(value => value + 1);
      onChanged();
    } catch (error) {
      setData(null);
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section className="case-staff" title={<>Gestión interna <Badge>Solo staff</Badge></>}>
      {error && <Alert>{error}</Alert>}
      {!data && !error && <Skeleton label="Cargando gestión interna…" />}
      {!data && error && <Button variant="secondary" glitch={false} onClick={() => setVersion(value => value + 1)}>Reintentar</Button>}
      {data && <>
        <h4>Notas internas</h4>
        <p className="case-muted">Privadas. Se conservan con autor y fecha; no se pueden editar ni borrar.</p>
        <ul className="case-notes">
          {(data.notes || []).map((note, index) => <li key={note.id || index}><p>{note.text}</p><small>{note.author?.name || note.author?.username || (typeof note.author === 'string' ? note.author : 'Autor no disponible')} · {formatCaseDate(note.createdAt, true)}</small></li>)}
        </ul>
        {!data.notes?.length && <p className="case-muted">Sin notas internas.</p>}
        {data.legacyNotes?.length > 0 && <details><summary>Notas heredadas sin autor registrado</summary><ul className="case-notes">{data.legacyNotes.map((note, index) => <li key={index}>{typeof note === 'string' ? note : note.text}</li>)}</ul></details>}
        <form onSubmit={save} className="case-form">
          <label htmlFor="case-note">Añadir nota privada</label>
          <TextArea id="case-note" value={text} onChange={event => setText(event.target.value)} rows={4} required maxLength={2000} disabled={busy} />
          <Button type="submit" disabled={busy || !text.trim()}>{busy ? 'Guardando…' : 'Añadir nota'}</Button>
        </form>
      </>}
    </Section>
  );
}
