import { searchCrews } from './crewSearch.service.js';

const SOCIAL_CLUB_API_URL = 'https://app.socialclubplus.com/api';
const TIMEOUT_MS = 8000;
const PLAYERS_TTL_MS = 5 * 60 * 1000;
const CAREER_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const RID_PATTERN = /^\d{1,30}$/;
const AVATAR_HOSTS = new Set(['prod-avatars.akamaized.net', 'prod.cloud.rockstargames.com']);
const CAREER_PLATFORMS = new Set(['pc', 'pcalt', 'ps4', 'ps5', 'xboxone', 'xboxsx']);
const DEFAULT_CAREER_PLATFORM = 'pc';
const CAREER_SECTIONS = new Set(['overview', 'stats', 'weapons', 'vehicles', 'awards']);
const CAREER_LEVELS = new Set(['basic', 'bronze', 'silver', 'gold', 'platinum']);
const HTML_ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

const UNAVAILABLE = { status: 502, error: 'No se pudo consultar la información del jugador. Intentá de nuevo en unos minutos.' };

function safeAvatarUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && AVATAR_HOSTS.has(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

function toAccount(account) {
  const crew = account.crew && typeof account.crew === 'object' && account.crew.id
    ? { id: String(account.crew.id), name: String(account.crew.name ?? ''), tag: String(account.crew.tag ?? ''), color: String(account.crew.color ?? '') }
    : null;
  return { rid: String(account.rockstarId ?? ''), name: String(account.name ?? ''), avatarUrl: safeAvatarUrl(account.avatarUrl), crew };
}

function decodeEntities(value) {
  return String(value).replace(/&(?:amp|lt|gt|quot|#39);/g, entity => HTML_ENTITIES[entity]);
}

function toCareerRow(row) {
  const careerRow = {
    category: decodeEntities(row.category), key: String(row.key),
    label: decodeEntities(row.label), value: decodeEntities(row.value),
  };
  if (typeof row.level === 'string' && CAREER_LEVELS.has(row.level.toLowerCase())) {
    careerRow.level = row.level.toLowerCase();
  }
  return careerRow;
}

function toCareerCategory(category) {
  if (!category || typeof category.name !== 'string' || typeof category.label !== 'string') return null;
  return { name: decodeEntities(category.name), label: decodeEntities(category.label) };
}

function isCareerRow(row) {
  return row && typeof row === 'object' && ['category', 'key', 'label', 'value'].every(field => typeof row[field] === 'string');
}

/**
 * Proxy interno de Social Club: el navegador nunca llama a la API de terceros directamente.
 * Cachea respuestas exitosas en memoria por tiempo limitado.
 */
export function createSocialClubProxy({ fetchImpl = fetch, logger = console, now = () => Date.now() } = {}) {
  const cache = new Map();
  const pending = new Map();

  async function cached(key, ttlMs, load) {
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now()) return hit.payload;
    if (pending.has(key)) return pending.get(key);
    const request = (async () => {
      const payload = await load();
      cache.set(key, { payload, expiresAt: now() + ttlMs });
      if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
      return payload;
    })();
    pending.set(key, request);
    try {
      return await request;
    } finally {
      pending.delete(key);
    }
  }

  async function getJson(path, params) {
    const response = await fetchImpl(`${SOCIAL_CLUB_API_URL}/${path}?${new URLSearchParams(params)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`socialclub_http_${response.status}`);
    return response.json();
  }

  function fail(error, message) {
    logger.error(message, { message: error.message });
    return { status: UNAVAILABLE.status, payload: { ok: false, error: UNAVAILABLE.error } };
  }

  function cachedIdentity(name) {
    const timestamp = now();
    let match = null;
    for (const { payload, expiresAt } of cache.values()) {
      const identity = payload.identity;
      if (expiresAt <= timestamp || !identity || identity.name.toLowerCase() !== name.toLowerCase()) continue;
      if (match && match.rid !== identity.rid) return null;
      match = identity;
    }
    return match;
  }

  async function searchPlayers({ name, crewForRid = '' }) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!NAME_PATTERN.test(cleanName)) {
      return { status: 400, payload: { ok: false, error: 'Escribe un nickname válido (letras, números, _ o -).' } };
    }
    if (crewForRid && (typeof crewForRid !== 'string' || !RID_PATTERN.test(crewForRid))) {
      return { status: 400, payload: { ok: false, error: 'Indica un RID válido.' } };
    }
    try {
      const payload = await cached(`players:${cleanName.toLowerCase()}`, PLAYERS_TTL_MS, async () => {
        const body = await getJson('players', { name: cleanName });
        if (!body || !Array.isArray(body.accounts)) throw new Error('invalid_socialclub_players_response');
        const accounts = body.accounts.map(toAccount).filter(account => RID_PATTERN.test(account.rid));
        return { ok: true, accounts };
      });
      if (!crewForRid) return { status: 200, payload };
      const crew = payload.accounts.find(account => account.rid === crewForRid)?.crew;
      if (!crew || !RID_PATTERN.test(crew.id) || !crew.name.trim()) {
        return { status: 200, payload: { ...payload, crewDetails: { status: 'not_applicable' } } };
      }
      try {
        const detail = await cached(`crew:${crew.id}:${crew.name.toLowerCase()}`, PLAYERS_TTL_MS, async () => {
          const result = await searchCrews({ query: crew.name, fetchImpl, logger });
          if (result.status !== 200) throw new Error('crew_search_unavailable');
          const match = result.payload.crews.find(entry => entry.crewId === crew.id);
          if (!match) return { status: 'not_found' };
          const { crewMotto, memberCount, crewType, division, createdAt, isPrivate, isOpen } = match;
          return { status: 'ready', data: { crewMotto, memberCount, crewType, division, createdAt, isPrivate, isOpen } };
        });
        return { status: 200, payload: { ...payload, crewDetails: detail } };
      } catch (error) {
        logger.error('[reports] No se pudieron consultar los detalles de la crew.', { message: error.message });
        return { status: 200, payload: { ...payload, crewDetails: { status: 'unavailable' } } };
      }
    } catch (error) {
      return fail(error, '[reports] No se pudo buscar jugadores en Social Club.');
    }
  }

  async function loadCareer(rid, platform, section) {
    return cached(`career:${section}:${platform}:${rid}`, CAREER_TTL_MS, async () => {
      const body = await getJson('career', { platform, section, id: rid });
      if (!body || !Array.isArray(body.rows)) throw new Error('invalid_socialclub_career_response');
      const nickname = typeof body.player?.nickname === 'string' ? body.player.nickname : '';
      const sourceRid = body.player?.rockstarId;
      if (sourceRid != null && String(sourceRid) !== rid) throw new Error('socialclub_career_rid_mismatch');
      return {
        identity: (typeof sourceRid === 'string' || Number.isSafeInteger(sourceRid)) && NAME_PATTERN.test(nickname)
          ? { rid, name: nickname } : null,
        payload: {
          ok: true,
          hasCareer: body.hasCareer === true,
          nickname,
          categories: Array.isArray(body.categories)
            ? body.categories.map(toCareerCategory).filter(Boolean)
            : [],
          rows: body.rows.filter(isCareerRow).map(toCareerRow),
        },
      };
    });
  }

  async function getPlayerIdentity({ rid }) {
    if (typeof rid !== 'string' || !RID_PATTERN.test(rid)) {
      return { status: 400, payload: { ok: false, error: 'Indica un RID válido.' } };
    }
    try {
      const { identity } = await loadCareer(rid, DEFAULT_CAREER_PLATFORM, 'overview');
      return { status: 200, payload: { ok: true, identity } };
    } catch (error) {
      return fail(error, '[reports] No se pudo consultar la identidad por RID.');
    }
  }

  async function getCareer({ rid, platform = DEFAULT_CAREER_PLATFORM, section = 'overview' }) {
    const cleanRid = typeof rid === 'string' ? rid.trim() : '';
    if (!RID_PATTERN.test(cleanRid)) {
      return { status: 400, payload: { ok: false, error: 'Indica un RID válido.' } };
    }
    const cleanPlatform = typeof platform === 'string' ? platform.trim() : '';
    if (!CAREER_PLATFORMS.has(cleanPlatform)) {
      return { status: 400, payload: { ok: false, error: 'Plataforma no soportada.' } };
    }
    if (!CAREER_SECTIONS.has(section)) {
      return { status: 400, payload: { ok: false, error: 'Sección no soportada.' } };
    }
    try {
      const { payload } = await loadCareer(cleanRid, cleanPlatform, section);
      return { status: 200, payload };
    } catch (error) {
      return fail(error, '[reports] No se pudo consultar la carrera en Social Club.');
    }
  }

  return { searchPlayers, getCareer, getPlayerIdentity, cachedIdentity, platforms: [...CAREER_PLATFORMS] };
}
