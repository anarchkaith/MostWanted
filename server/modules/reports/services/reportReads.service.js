import { readWordpressReport, readWordpressPlayerInsights, postWordpressReportVote } from '../../../reports/wordpressClient.js';
import { hasWordpressReportsConfig } from '../../../reports/wordpressConfig.js';
import { publicReport } from '../../expedientes/services/caseReports.service.js';
import { SUMMARY_VERSION } from '../../expedientes/services/caseSummary.service.js';
import { buildScAvatarCandidates, fetchScCacheAliases, fetchScCacheRidByName } from '../../../reportes/store.js';
import { createSocialClubProxy } from './socialClubProxy.service.js';

const MAX_PLAYER_NAMES = 60;
const MAX_PLAYER_AVATARS = 8;
const SOCIAL_CLUB_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const defaultSocialClub = createSocialClubProxy();

function nameKey(value) {
  return String(value || '').trim().toLowerCase();
}

function mergeNameEntries(...lists) {
  const byName = new Map();
  for (const entry of lists.flat()) {
    const item = typeof entry === 'string' ? { name: entry, time: 0 } : entry;
    const name = String(item?.name || '').trim();
    if (!name) continue;
    const key = nameKey(name);
    const time = Number(item.time) || 0;
    const previous = byName.get(key);
    if (!previous || time > previous.time) byName.set(key, { name, time });
  }
  return [...byName.values()]
    .sort((a, b) => b.time - a.time || a.name.localeCompare(b.name))
    .slice(0, MAX_PLAYER_NAMES);
}

function mergeAvatarUrls(...lists) {
  const urls = new Set();
  for (const item of lists.flat()) {
    const url = String(typeof item === 'string' ? item : item?.url || item?.avatarUrl || '').trim();
    if (/^https?:\/\//i.test(url)) urls.add(url);
  }
  return [...urls].slice(0, MAX_PLAYER_AVATARS);
}

function publishedSummary(player, rid) {
  const summary = player.aiSummary;
  if (!summary || summary.summaryVersion !== SUMMARY_VERSION || summary.stale !== false
    || !player.rid || (rid && String(player.rid) !== rid)
    || typeof summary.text !== 'string' || !summary.text.trim()
    || !Number.isSafeInteger(summary.reportCount) || summary.reportCount < 1
    || typeof summary.updatedAt !== 'string' || !Number.isFinite(Date.parse(summary.updatedAt))) return null;
  return { text: summary.text, updatedAt: summary.updatedAt, reportCount: summary.reportCount };
}

function publicPlayerInsights(player, rid) {
  if (!player) return null;
  const aiSummary = publishedSummary(player, rid);
  const select = (items, keys) => Array.isArray(items) ? items.map(item => {
    if (typeof item === 'string') return item;
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    return Object.fromEntries(keys.filter(key => ['string', 'number', 'boolean'].includes(typeof item[key])).map(key => [key, item[key]]));
  }).filter(Boolean) : [];
  return {
    username: typeof player.username === 'string' ? player.username : '',
    manualName: typeof player.manualName === 'string' ? player.manualName : '',
    manualCrew: typeof player.manualCrew === 'string' ? player.manualCrew : '',
    ...(aiSummary ? { aiSummary } : {}),
    rid: typeof player.rid === 'string' || typeof player.rid === 'number' ? String(player.rid) : '',
    ...(Number.isSafeInteger(player.reportCount) && player.reportCount >= 0 ? { reportCount: player.reportCount } : {}),
    activeCrew: typeof player.activeCrew === 'string' ? player.activeCrew : '',
    crews: select(player.crews, ['name', 'raw', 'url']),
    crewHistory: select(player.crewHistory, ['name', 'raw', 'url', 'lastSeen', 'time', 'isActive', 'id', 'tag']),
    manualAliases: select(player.manualAliases, ['name', 'alias', 'time']),
    names: select(player.names, ['name', 'time']),
    avatars: select(player.avatars, ['url', 'avatarUrl']),
    avatarHistory: select(player.avatarHistory, ['url', 'avatarUrl', 'lastSeen', 'time']),
    lastReportAt: typeof player.lastReportAt === 'string' ? player.lastReportAt : null,
  };
}

/**
 * Completa el perfil con nombres historicos y avatares a partir del RID (sc-cache y Rockstar).
 */
async function enrichPlayerWithRid(player, { rid = '', username = '', socialClub = defaultSocialClub } = {}) {
  let normalizedRid = String(rid || player?.rid || '').trim();
  let account = null;
  const cleanName = username.trim();
  if (!normalizedRid && cleanName) {
    normalizedRid = await fetchScCacheRidByName({ username: cleanName });
    if (!normalizedRid) normalizedRid = socialClub.cachedIdentity(cleanName)?.rid || '';
    if (!normalizedRid && SOCIAL_CLUB_NAME.test(cleanName)) {
      const result = await socialClub.searchPlayers({ name: cleanName });
      if (result.status !== 200) throw new Error('socialclub_player_lookup_unavailable');
      const matches = result.payload.accounts.filter(entry => nameKey(entry.name) === nameKey(cleanName));
      const ids = new Set(matches.map(entry => entry.rid));
      if (ids.size > 1) throw new Error('ambiguous_socialclub_player');
      account = matches[0] || null;
      normalizedRid = account?.rid || '';
    }
  }
  if (!/^\d+$/.test(normalizedRid)) return player;

  const [scCache, identityResult] = await Promise.all([
    fetchScCacheAliases({ rid: normalizedRid }),
    socialClub.getPlayerIdentity({ rid: normalizedRid }),
  ]);
  const resolvedName = identityResult.payload.identity?.name || account?.name || '';
  const names = mergeNameEntries(player?.names || [], scCache.names || [], account ? [account.name] : [], resolvedName ? [resolvedName] : []);
  const avatars = mergeAvatarUrls(player?.avatars || [], buildScAvatarCandidates(normalizedRid));
  if (!player && names.length === 0 && avatars.length === 0) return null;

  return {
    ...(player || {}),
    rid: normalizedRid,
    ...(resolvedName ? { currentName: resolvedName } : {}),
    ...(!resolvedName ? { identityStatus: identityResult.status === 200 ? 'not_found' : 'unavailable' } : {}),
    names,
    avatars,
  };
}

/**
 * Datos públicos de un jugador (nombres y avatares externos), sin reportes internos.
 */
export async function readPublicPlayerProfile({ username = '', rid = '', socialClub = defaultSocialClub } = {}) {
  const player = await enrichPlayerWithRid(null, { rid, username: username.trim(), socialClub });
  return { ok: true, player };
}

export async function accessReportData({ config, reportId, username = '', rid = '', vote, voterId, socialClub = defaultSocialClub, logger = console }) {
  if (!hasWordpressReportsConfig(config)) {
    return { status: 503, payload: { ok: false, error: 'La consulta requiere configurar la integracion con WordPress.' } };
  }
  const id = Number(reportId);
  if (reportId !== undefined && (!Number.isSafeInteger(id) || id <= 0)) {
    return { status: 400, payload: { ok: false, error: 'ID de reporte invalido.' } };
  }
  if (reportId === undefined && (typeof username !== 'string' || typeof rid !== 'string'
    || (!username.trim() && !rid) || username.length > 128 || (rid && !/^\d{1,30}$/.test(rid)))) {
    return { status: 400, payload: { ok: false, error: 'Indica un nombre o RID valido.' } };
  }
  if (vote && (!['up', 'down'].includes(vote.voteType) || typeof vote.reason !== 'string'
    || typeof vote.voterName !== 'string' || vote.reason.length > 10000 || vote.voterName.length > 128
    || !/^[a-f0-9]{64}$/.test(voterId || '')
    || (vote.voteType === 'down' && (vote.reason.trim().length < 8 || vote.voterName.trim().length < 2)))) {
    return { status: 400, payload: { ok: false, error: 'Voto o motivo invalido.' } };
  }
  try {
    const result = vote
      ? await postWordpressReportVote({ config, reportId: id, logger, vote: {
        voteType: vote.voteType, reason: vote.reason.trim(), voterName: vote.voterName.trim(),
        voterId,
      } })
      : reportId !== undefined
        ? await readWordpressReport({ config, reportId: id, logger })
        : await readWordpressPlayerInsights({ config, username: username.trim(), rid, logger });
    const data = result.payload;
    if (data?.ok !== true) throw new Error('invalid_wordpress_response');
    if (vote) {
      const verification = data.communityVerification;
      if (data.voteIdentityVersion !== 1 || !Number.isSafeInteger(verification?.up) || !Number.isSafeInteger(verification?.down)) throw new Error('invalid_vote_response');
      return { status: 200, payload: { ok: true, communityVerification: {
        up: verification.up, down: verification.down,
        confirmations: (verification.confirmations || []).map(entry => ({ reason: String(entry.reason || '') })),
      } } };
    }
    if (reportId !== undefined) {
      if (!data.report || Number(data.report.id) !== id) throw new Error('invalid_report_response');
      return { status: 200, payload: { ok: true, report: publicReport(data.report) } };
    }
    if (data.player !== null && (!data.player || typeof data.player !== 'object' || Array.isArray(data.player))) throw new Error('invalid_player_response');
    const player = await enrichPlayerWithRid(publicPlayerInsights(data.player, rid), { rid, username: username.trim(), socialClub });
    return { status: 200, payload: { ok: true, player } };
  } catch (error) {
    logger.error('[reports] No se pudo consultar o actualizar el reporte.', { status: error.status || 0, message: error.message });
    return { status: error.status === 409 ? 409 : error.status === 404 && error.code !== 'rest_no_route' ? 404 : 502,
      payload: { ok: false, error: error.status === 409 ? 'Los votos cambiaron al mismo tiempo. Intentá nuevamente.' : 'No se pudo consultar o actualizar el reporte. Comprueba la conexion y el plugin WordPress.' } };
  }
}
