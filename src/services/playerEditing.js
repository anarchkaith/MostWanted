import { buildApiUrl } from './apiConfig.js';
import { readApiResponse } from './jsonResponse.js';

export function playerInsightsChanges({ original, aliases, activeCrew, manualName, manualCrew }) {
  const changes = {};
  if (Array.isArray(original?.manualAliases)) {
    if (JSON.stringify(aliases) !== JSON.stringify(original.manualAliases)) changes.aliases = aliases;
    if (activeCrew !== (original.activeCrew || '')) changes.activeCrew = activeCrew;
  }
  for (const [key, value] of Object.entries({ manualName: manualName.trim(), manualCrew: manualCrew.trim() })) {
    const previous = original?.[key];
    if (typeof previous === 'string' ? value !== previous : value !== '') changes[key] = value;
  }
  return changes;
}

export async function savePlayerInsightsEdit({ username = '', rid = '', changes }, { signal } = {}) {
  const response = await fetch(buildApiUrl('/reports/player-insights/edit'), {
    method: 'POST', credentials: 'include', cache: 'no-store', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: { username, rid }, changes }),
  });
  const data = await readApiResponse(response, 'No se pudo guardar la información del jugador.');
  if (data.ok !== true || !data.player) {
    throw new Error('El servidor no confirmó los cambios del jugador.');
  }
  return data.player;
}
