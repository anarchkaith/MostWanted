import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import Skeleton from '../ui/Skeleton';
import ErrorAlert from '../ui/ErrorAlert';
import { formatCaseDate } from '../../src/services/casePresentation';
import { publicDataText } from '../../shared/publicDataText.js';

export function PlayerCaseClassification({ classification, text, loading, waiting, summaryError, onRetry }) {
  return <section className="case-section case-classification" aria-label="Informe de H.E.X.">
    <h3><span>H.E.X.</span> Informe de IA</h3>
    {loading && !text ? <Skeleton label="Cargando análisis HEX…" rows={2} /> : text ? <>
      <div className="case-classification__text">
        <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>{publicDataText(text)}</ReactMarkdown>
      </div>
      <p className="case-muted">{classification.reportCount} {classification.reportCount === 1 ? 'reporte analizado' : 'reportes analizados'} · {formatCaseDate(classification.updatedAt, true)}</p>
      {classification.intelStatus === 'partial' && <p className="case-muted">HEX utilizó información parcial del jugador; algunas fuentes no estuvieron disponibles.</p>}
      {classification.intelStatus === 'unavailable' && <p className="case-muted">Este análisis solo incluye los reportes; los datos externos del jugador no estuvieron disponibles.</p>}
    </> : null}
    {classification?.stale && text && <p className="case-muted" role="status">Resumen pendiente de actualizar.</p>}
    {classification?.error && <p className="rfm-submit-error" role="alert">{publicDataText(classification.error)}</p>}
    {summaryError && <ErrorAlert error={summaryError} onRetry={onRetry} retryLabel="Actualizar análisis" />}
    {!text && !loading && !summaryError && (classification?.pending || waiting) && <Skeleton label="Generando análisis HEX…" rows={2} />}
  </section>;
}

export function PlayerCommunityVerification({ votes, loading }) {
  return <section className="case-verification" aria-label="Verificación comunitaria">
    <h3>Verificación comunitaria</h3>
    {loading ? <Skeleton label="Cargando votos de los reportes…" /> : <>
      <dl className="case-votes">
        <div><dt>Votos a favor</dt><dd>{votes.percent === null ? '—' : `${votes.percent}%`}</dd></div>
        <div><dt>En contra</dt><dd>{votes.percent === null ? '—' : `${100 - votes.percent}%`}</dd></div>
        <div><dt>Votos emitidos</dt><dd>{votes.total}</dd></div>
      </dl>
    </>}
  </section>;
}
