import { useMemo, useState } from 'react';
import CyberButtonLabel from '../ui/CyberButtonLabel';
import CyberSelect from '../ui/CyberSelect';
import Skeleton from '../ui/Skeleton';
import SpecialTextContent from '../ui/SpecialTextContent';
import PlayerAvatarImage from '../PlayerAvatarImage';
import { VALIDATION_LABELS, CATEGORY_LABELS, filterCaseReports, reportCategories, formatCaseDate, severityClassName } from '../../src/services/casePresentation';
import { reportEvidence } from '../../src/services/reportEvidence';
import { isRockstarPlayerAvatar } from '../../src/services/playerAvatars';
import { buildCrewLink } from '../../shared/crewLink';

const EMPTY_FILTERS = { category: '', validation: '', from: '', to: '', query: '' };
const PAGE_SIZE = 10;

export function ReportPreview({ report, nameOnly, onOpenReport }) {
  const [failedAvatars, setFailedAvatars] = useState([]);
  const avatars = reportEvidence({ evidence: [...new Set([report.avatar1, report.avatar2].filter(Boolean))] })
    .filter(avatar => avatar.src && !failedAvatars.includes(avatar.src));
  const categories = reportCategories(report);
  const crews = (Array.isArray(report.crews) ? report.crews : []).map(buildCrewLink).filter(Boolean);
  const evidenceCount = reportEvidence(report).length;
  const date = formatCaseDate(report.fecha);
  const validation = VALIDATION_LABELS[report.validacion] || report.validacion;
  const prefix = `case-report-${report.id}`;
  const description = [crews.length && `${prefix}-crews`, categories.length && `${prefix}-categories`,
    (date !== 'Fecha desconocida' || validation || evidenceCount > 0) && `${prefix}-facts`,
    nameOnly && `${prefix}-association`, `${prefix}-votes`].filter(Boolean).join(' ');
  return <article className="case-report-card">
    <button type="button" className="case-report-card__button" onClick={() => onOpenReport(report)}
      aria-label={`Ver detalles del reporte ${report.id} de ${report.usuario}`} aria-describedby={description}>
      {crews.length > 0 && <span id={`${prefix}-crews`} className="case-report-card__banner">
        <span>{crews.length === 1 ? 'Crew registrada' : 'Crews registradas'}</span>
        <strong className="notranslate" translate="no">{crews.map(crew => crew.name).join(' · ')}</strong>
      </span>}
      <span className="case-report-card__identity">
        <span className="case-report-card__subject">
          <span className="case-report-card__number">Reporte #{report.id}</span>
          <strong className="case-report-card__name notranslate" translate="no">{report.usuario}</strong>
        </span>
        {avatars.length > 0 && <span className="case-report-card__avatars" aria-hidden="true">
          {avatars.map(avatar => <span className="case-report-card__avatar" key={avatar.src}>
            <PlayerAvatarImage src={avatar.src} alt="" loading="lazy" normalizeAlpha={isRockstarPlayerAvatar(avatar.src)}
              onError={() => setFailedAvatars(current => [...current, avatar.src])} />
          </span>)}
        </span>}
      </span>
      {categories.length > 0 && <span id={`${prefix}-categories`} className="case-report-card__categories">
        <span>Infracciones reportadas</span>
        <span className="case-tags">{categories.map(category => <span key={category} className={`case-badge ${severityClassName(category)}`}>
            {CATEGORY_LABELS[category] || String(category).toUpperCase()}
          </span>)}</span>
      </span>}
      {(date !== 'Fecha desconocida' || validation || evidenceCount > 0) && <span id={`${prefix}-facts`} className="case-report-card__facts">
        {date !== 'Fecha desconocida' && <span>{date}</span>}
        {validation && <span>{validation}</span>}
        {evidenceCount > 0 && <span>{evidenceCount} {evidenceCount === 1 ? 'evidencia' : 'evidencias'}</span>}
      </span>}
      {nameOnly && <span id={`${prefix}-association`} className="case-report-card__association">Asociación solo por nombre</span>}
      <span className="case-report-card__footer">
        <span id={`${prefix}-votes`}>{Number(report.votos?.up) || 0} a favor · {Number(report.votos?.down) || 0} en contra</span>
        <strong>Ver reporte <span aria-hidden="true">→</span></strong>
      </span>
    </button>
  </article>;
}

export default function PlayerCaseReports({ reports, payload, player, caseId, loading, onOpenReport, open }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const filtered = useMemo(() => filterCaseReports(reports, filters), [reports, filters]);
  const categories = useMemo(() => [...new Set(reports.flatMap(reportCategories))], [reports]);
  const updateFilter = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setPage(1); };
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const shownReports = filtered.slice((visiblePage - 1) * PAGE_SIZE, visiblePage * PAGE_SIZE);
  if (!loading && !reports.length) return null;
  return <div id="linked-reports-content" className="case-reports-control" hidden={!open}>
    {open && <SpecialTextContent><section className="case-reports" aria-labelledby="linked-reports-title">
    <header className="case-reports__header"><h2 id="linked-reports-title">Reportes <span>({payload ? reports.length : '—'})</span></h2>{payload && filtered.length !== reports.length && <p className="case-report-count" role="status" aria-live="polite">{filtered.length} resultados</p>}</header>
    {loading && (player || caseId) && <Skeleton label="Cargando reportes del jugador…" rows={4} />}
    {payload?.nameOnlyReportIds?.length > 0 && <p className="case-association-note" role="status">{payload.nameOnlyReportIds.length} reporte(s) solo por nombre; identidad sin confirmar.</p>}
    {reports.length > 0 && <button type="button" className="case-filters-toggle cyber-button-small mw-cyber-button mw-cyber-button--secondary" aria-expanded={filtersOpen} aria-controls="case-filters" onClick={() => setFiltersOpen(open => !open)}><CyberButtonLabel>{filtersOpen ? 'Ocultar filtros' : activeFilters ? `Filtros (${activeFilters})` : 'Filtrar reportes'}</CyberButtonLabel></button>}
    {reports.length > 0 && <div id="case-filters" className={`case-filters${filtersOpen ? ' case-filters--open' : ''}`} role="group" aria-label="Filtrar reportes">
      <label htmlFor="filter-category">Infracción<CyberSelect id="filter-category" value={filters.category} onChange={value => updateFilter('category', value)} options={[{ value: '', label: 'Todas las infracciones' }, ...categories.map(category => ({ value: category, label: category }))]} /></label>
      <label htmlFor="filter-validation">Validación<CyberSelect id="filter-validation" value={filters.validation} onChange={value => updateFilter('validation', value)} options={[{ value: '', label: 'Todos los estados' }, ...Object.entries(VALIDATION_LABELS).map(([value, label]) => ({ value, label }))]} /></label>
      <label htmlFor="filter-from">Desde<div className="cyber-input-full mw-cyber-input"><input id="filter-from" type="date" value={filters.from} max={filters.to || undefined} onChange={event => updateFilter('from', event.target.value)} /></div></label>
      <label htmlFor="filter-to">Hasta<div className="cyber-input-full mw-cyber-input"><input id="filter-to" type="date" value={filters.to} min={filters.from || undefined} onChange={event => updateFilter('to', event.target.value)} /></div></label>
      <label className="case-filters__search">Buscar en reportes<div className="cyber-input-full mw-cyber-input"><input type="search" value={filters.query} onChange={event => updateFilter('query', event.target.value)} placeholder="Nombre, motivo o número" /></div></label>
      <button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}><CyberButtonLabel>Limpiar filtros</CyberButtonLabel></button>
    </div>}
    {!loading && reports.length > 0 && !filtered.length && <p className="desk-empty">No hay reportes que coincidan con estos filtros.</p>}
    {shownReports.length > 0 && <div className="case-report-grid" aria-label="Reportes del jugador">
      {shownReports.map(report => <ReportPreview key={report.id} report={report} onOpenReport={onOpenReport}
        nameOnly={payload?.nameOnlyReportIds?.some(id => String(id) === String(report.id))} />)}
    </div>}
    {filtered.length > PAGE_SIZE && <nav className="case-pagination" aria-label="Páginas de reportes"><button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}><CyberButtonLabel>Anterior</CyberButtonLabel></button><span>{visiblePage} / {Math.ceil(filtered.length / PAGE_SIZE)}</span><button type="button" className="cyber-button-small mw-cyber-button mw-cyber-button--secondary" disabled={visiblePage * PAGE_SIZE >= filtered.length} onClick={() => setPage(visiblePage + 1)}><CyberButtonLabel>Siguiente</CyberButtonLabel></button></nav>}
  </section></SpecialTextContent>}
  </div>;
}
