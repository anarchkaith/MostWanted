import { buildApiUrl } from './apiConfig.js';
import { readApiResponse } from './jsonResponse.js';
import { normalizeSearchText } from './playerSearch.js';
import { buildCrewLink } from '../../shared/crewLink.js';

export async function fetchCrewSearch({ query, signal }, buildUrl = buildApiUrl) {
  const params = new URLSearchParams({ q: query });
  const response = await fetch(buildUrl(`/reports/crews/search?${params}`), { signal, credentials: 'include' });
  const payload = await readApiResponse(response, 'No se pudo buscar crews.');
  if (payload.ok !== true || !Array.isArray(payload.crews)) {
    throw new Error('La búsqueda de crews devolvió un formato inválido.');
  }
  return payload;
}

export async function findRecordedCrew({ crew, signal }, search = fetchCrewSearch) {
  const link = buildCrewLink(crew);
  if (!link) return null;
  const name = String(crew.name || '').trim();
  const original = buildCrewLink(name)?.url === link.url ? name : link.url.split('/').pop();
  const spaced = original.replace(/_/g, ' ').trim();
  const queries = [...new Set([spaced, original].filter(Boolean))];
  for (const query of queries) {
    const { crews } = await search({ query, signal });
    const matches = crews.filter(candidate => buildCrewLink(candidate.crewName)?.url === link.url);
    if (matches.length && crews.length < 20 && matches.every(item => /^[1-9]\d*$/.test(String(item.crewId || '')))
      && new Set(matches.map(item => String(item.crewId))).size === 1) {
      const match = matches[0];
      return {
        id: String(match.crewId), name: match.crewName, tag: match.crewTag || '',
        color: match.crewColour || '', details: match,
      };
    }
    if (matches.length) return null;
  }
  return null;
}

export function parseCrewList(value) {
  return String(value || '').split(',').map(name => name.trim()).filter(Boolean);
}

export function addCrewToList(value, crewName) {
  const name = String(crewName || '').trim();
  const current = parseCrewList(value);
  if (!name || current.some(item => normalizeSearchText(item) === normalizeSearchText(name))) return current.join(', ');
  return [...current, name].join(', ');
}

export function removeCrewFromList(value, crewName) {
  const target = normalizeSearchText(crewName);
  return parseCrewList(value).filter(item => normalizeSearchText(item) !== target).join(', ');
}

export function getCrewPrivacyLabel(crew) {
  if (crew.isOpen) return 'Pública';
  if (crew.isPrivate) return 'Privada';
  return '';
}
