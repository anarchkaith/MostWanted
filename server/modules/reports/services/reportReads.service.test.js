import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { registerReportsRoutes } from '../http/reports.routes.js';
import { registerExpedientesRoutes } from '../../expedientes/http/expedientes.routes.js';
import { registerCasesRoutes } from '../../expedientes/http/cases.routes.js';
import { accessReportData, readPublicPlayerProfile } from './reportReads.service.js';
import { createSocialClubProxy } from './socialClubProxy.service.js';
import { SUMMARY_VERSION } from '../../expedientes/services/caseSummary.service.js';
import { createCaseReportsSource } from '../../expedientes/services/caseReports.service.js';

const config = { enabled: true, baseUrl: 'https://wordpress.test', apiSecret: 'test-secret', timeoutMs: 1000 };
const logger = { error() {}, info() {} };
const noCareer = {
  cachedIdentity: () => null,
  getPlayerIdentity: async () => ({ status: 200, payload: { identity: null } }),
};

test('private report surfaces and submission deny anonymous callers', async () => {
  const app = express();
  app.use(express.json());
  const deps = { wordpressReportsConfig: config, rateLimits: {
    general: (_req, _res, next) => next(), webhook: (_req, _res, next) => next(), vote: (_req, _res, next) => next(),
  }, maybeRequireSessionAuth: (_req, _res, next) => next(),
  requireNonEmptyBody: (_req, _res, next) => next(), requireBodyObject: (_req, _res, next) => next() };
  registerReportsRoutes(app, deps);
  registerCasesRoutes(app, deps);
  registerExpedientesRoutes(app, deps);
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const path of ['/api/reports/mine',
      '/api/reports/7/edit',
      '/api/players/investigate?username=Player',
      '/api/expedientes/search?q=Player', '/api/expedientes/exp-test']) {
      const response = await fetch(base + path, { headers: { Authorization: 'Bearer test-secret', 'X-User-Id': '123' } });
      assert.equal(response.status, 401, path);
      assert.equal(response.headers.get('cache-control'), 'private, no-store', path);
      assert.equal((await response.json()).code, 'auth_required', path);
    }
    const submission = await fetch(base + '/api/reports', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"report":{"nickname":"Player"}}',
    });
    assert.equal(submission.status, 401, 'Submission responses must not provide an anonymous route into player histories');
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('scoped backend requests use the existing WordPress secret and verified voter identity only', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://sc-cache.com/')) return Response.json([{ name: 'Old Name', time: 1700000000 }]);
    calls.push({ url: new URL(url), options });
    assert.equal(options.headers.Authorization, 'Bearer test-secret');
    if (String(url).includes('community-verification')) {
      assert.equal(JSON.parse(options.body).voterId, 'a'.repeat(64));
      return Response.json({ ok: true, voteIdentityVersion: 1, communityVerification: { up: 2, down: 0, votesByVoter: { SECRET: true }, confirmations: [{ reason: 'Reason', voterId: 'SECRET' }] } });
    }
    if (String(url).includes('player-insights')) return Response.json({ ok: true, player: {
      rid: '123', names: [], privateIdentity: 'SECRET', crewHistory: [{ name: 'Crew', author: 'SECRET' }],
    } });
    return Response.json({ ok: true, report: { id: 7, nickname: 'Player', rid: '123', reporter: { name: 'SECRET' } } });
  };
  try {
    const report = await accessReportData({ config, reportId: '7', logger });
    assert.equal(report.status, 200);
    assert.equal(report.payload.report.id, 7);
    assert.doesNotMatch(JSON.stringify(report), /SECRET|test-secret/);
    assert.equal(calls[0].url.pathname, '/wp-json/mostwanted/v1/reports/7');
    const insights = await accessReportData({ config, username: 'Player', rid: '123', logger, socialClub: noCareer });
    assert.equal(insights.status, 200);
    assert.equal(calls[1].url.searchParams.get('rid'), '123');
    assert.deepEqual(insights.payload.player.names, [{ name: 'Old Name', time: 1700000000 }]);
    assert.doesNotMatch(JSON.stringify(insights.payload), /SECRET/);
    assert.equal(insights.payload.player.avatars.length, 2);
    const vote = await accessReportData({ config, reportId: '7', voterId: 'a'.repeat(64),
      vote: { voteType: 'up', reason: '', voterName: 'Player', voterId: 'FORGED' }, logger });
    assert.equal(vote.status, 200);
    assert.doesNotMatch(JSON.stringify(vote), /SECRET|FORGED/);
    for (const input of [{ reportId: '../reports' }, { username: [] }, { username: '' },
      { reportId: 7, vote: { voteType: 'down', reason: 'short', voterName: 'x' } }]) {
      assert.equal((await accessReportData({ config, logger, ...input })).status, 400);
    }
    assert.equal(calls.length, 3, 'Invalid requests must not reach WordPress');
    globalThis.fetch = async () => Response.json({ code: 'rest_no_route' }, { status: 404 });
    assert.equal((await accessReportData({ config, reportId: 7, logger })).status, 502);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal((await accessReportData({ config, reportId: 7, logger })).status, 502);
  } finally { globalThis.fetch = originalFetch; }
});

test('public report reads and authenticated votes preserve browser identities without exposing them', async () => {
  const originalFetch = globalThis.fetch;
  const identities = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('community-verification')) {
      identities.push(JSON.parse(options.body).voterId);
      return Response.json({ ok: true, voteIdentityVersion: 1, communityVerification: { up: 1, down: 0 } });
    }
    return Response.json({ ok: true, report: { id: 7, nickname: 'Player', reporter: { name: 'PRIVATE' } } });
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (req.headers['x-test-auth'] === 'valid') req.session = { authUser: { id: '123' } };
    next();
  });
  const next = (_req, _res, callback) => callback();
  registerReportsRoutes(app, { wordpressReportsConfig: config, rateLimits: { general: next, webhook: next, vote: next }, requireNonEmptyBody: next });
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const report = await originalFetch(`${base}/api/reports/7`);
    assert.equal(report.status, 200);
    assert.doesNotMatch(JSON.stringify(await report.json()), /PRIVATE/);
    const vote = (cookie, authenticated = true) => originalFetch(`${base}/api/reports/7/community-verification`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Id': '123',
        ...(authenticated ? { 'X-Test-Auth': 'valid' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify({ voteType: 'up', voterId: 'FORGED' }),
    });
    const anonymous = await vote(null, false);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.headers.get('set-cookie'), null);
    assert.equal(identities.length, 0);
    const first = await vote();
    assert.equal(first.status, 200);
    const cookie = first.headers.get('set-cookie').split(';')[0];
    assert.match(first.headers.get('set-cookie'), /HttpOnly/i);
    assert.equal((await vote(cookie, false)).status, 401);
    assert.equal(identities.length, 1);
    await vote(cookie);
    await vote();
    await vote(cookie.replace(/.$/, 'x'));
    assert.equal(identities[0], identities[1]);
    assert.notEqual(identities[0], identities[2]);
    assert.notEqual(identities[0], identities[3]);
    assert.ok(identities.every(id => /^[a-f0-9]{64}$/.test(id)));
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise(resolve => server.close(resolve));
  }
});

test('username-only lookups resolve RID server-side and enrich a player with no WordPress reports', async () => {
  const originalFetch = globalThis.fetch;
  let socialCalls = 0;
  const socialClub = { ...noCareer, async searchPlayers() {
    socialCalls++;
    return { status: 502, payload: { ok: false } };
  } };
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.startsWith('https://sc-cache.com/n/')) return Response.json({ id: 171334841 });
    if (href.startsWith('https://sc-cache.com/r/')) return Response.json([
      { name: 'Magnate-_-420', time: 1778531574 }, { name: 'Rorrooh', time: 1722229603 },
    ]);
    if (href.includes('player-insights')) return Response.json({ ok: true, found: false, player: null });
    throw new Error(`Unexpected request: ${href}`);
  };
  try {
    const result = await accessReportData({ config, username: 'Magnate-_-420', socialClub, logger });
    assert.equal(result.status, 200);
    assert.equal(result.payload.player.rid, '171334841');
    assert.deepEqual(result.payload.player.names.map(entry => entry.name), ['Magnate-_-420', 'Rorrooh']);
    assert.ok(result.payload.player.avatars.length > 0);
    assert.equal(socialCalls, 0, 'A resolved identity must not start an unused Social Club request');
  } finally { globalThis.fetch = originalFetch; }
});

test('public lookup returns sc-cache names and avatars without WordPress reports', async () => {
  const originalFetch = globalThis.fetch;
  let socialCalls = 0;
  const socialClub = { ...noCareer, async searchPlayers() {
    socialCalls++;
    return { status: 502, payload: { ok: false } };
  } };
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.startsWith('https://sc-cache.com/n/')) return Response.json({ id: 78584080 });
    if (href.startsWith('https://sc-cache.com/r/')) return Response.json([{ name: 'BetterCallsSaul', time: 1761102672 }]);
    throw new Error(`Unexpected request: ${href}`);
  };
  try {
    const result = await readPublicPlayerProfile({ username: 'BetterCallsSaul', socialClub });
    assert.equal(result.player.rid, '78584080');
    assert.deepEqual(result.player.names, [{ name: 'BetterCallsSaul', time: 1761102672 }]);
    assert.equal(result.player.avatars.length, 2);
    assert.equal(result.player.reports, undefined);
    assert.equal(socialCalls, 0, 'Public identity reads must not depend on an unnecessary upstream search');
  } finally { globalThis.fetch = originalFetch; }
});

test('player insights only include current public H.E.X. summaries for the same RID', async t => {
  const summary = { text: 'Resumen', updatedAt: '2026-10-01T00:00:00Z', reportCount: 2 };
  const player = { rid: '123', aiSummary: {
    ...summary, summaryVersion: SUMMARY_VERSION, stale: false, sourceRevision: 'internal',
  } };
  t.mock.method(globalThis, 'fetch', async url => String(url).includes('player-insights')
    ? Response.json({ ok: true, player }) : Response.json([]));
  const read = async rid => (await accessReportData({ config, rid, socialClub: noCareer, logger })).payload.player.aiSummary;
  assert.deepEqual(await read('123'), summary);
  assert.equal(await read('456'), undefined);
  player.aiSummary.stale = true;
  assert.equal(await read('123'), undefined);
  player.aiSummary.stale = false;
  player.aiSummary.summaryVersion--;
  assert.equal(await read('123'), undefined);
});

test('name and RID converge on the same profile including a verified rename and cached reverse lookup', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).endsWith('/n/OldName')) return Response.json({ id: 123 });
    if (String(url).includes('/r/')) return Response.json([{ name: 'OldName', time: 1234 }]);
    return new Response(null, { status: 404 });
  });
  let calls = 0;
  const socialClub = createSocialClubProxy({ logger, fetchImpl: async url => {
    calls++;
    assert.equal(new URL(url).searchParams.get('id'), '123');
    return Response.json({ player: { rockstarId: 123, nickname: 'NewName' }, rows: [] });
  } });
  const byName = await readPublicPlayerProfile({ username: 'OldName', socialClub });
  assert.equal(byName.player.currentName, 'NewName');
  assert.deepEqual(await readPublicPlayerProfile({ rid: '123', socialClub }), byName);
  assert.deepEqual(await readPublicPlayerProfile({ username: 'newname', socialClub }), byName);
  assert.equal(calls, 1);
});

test('RID lookups use verified career identity without inventing a name history date', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const socialClub = { async getPlayerIdentity({ rid }) {
    calls.push(rid);
    return { status: 200, payload: { ok: true, identity: { rid, name: 'Player' } } };
  } };
  globalThis.fetch = async url => {
    const href = String(url);
    if (href.startsWith('https://sc-cache.com/r/')) return new Response(null, { status: 404 });
    if (href.includes('player-insights')) return Response.json({ ok: true, player: {
      rid: '123', username: 'OldName', lastReportAt: '2026-01-01',
    } });
    throw new Error(`Unexpected request: ${href}`);
  };
  try {
    const direct = await readPublicPlayerProfile({ rid: '123', socialClub });
    const archived = await accessReportData({ config, rid: '123', socialClub, logger });
    for (const player of [direct.player, archived.payload.player]) {
      assert.equal(player.currentName, 'Player');
      assert.equal(player.rid, '123');
      assert.deepEqual(player.names, [{ name: 'Player', time: 0 }]);
      assert.equal(player.avatars.length, 2);
    }
    assert.equal(archived.payload.player.username, 'OldName');
    assert.equal(archived.payload.player.lastReportAt, '2026-01-01');
    assert.deepEqual(calls, ['123', '123']);
  } finally { globalThis.fetch = originalFetch; }
});

test('a persisted manual name resolves to the same RID when the external identity provider is unavailable', async t => {
  const saved = { rid: '262714892', username: '', manualName: 'depressedbanzai', manualCrew: 'humo patriotico23', names: [] };
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).startsWith('https://sc-cache.com/')) return new Response(null, { status: 404 });
    const query = new URL(url).searchParams;
    assert.ok(query.get('rid') === saved.rid || query.get('username') === saved.manualName);
    return Response.json({ ok: true, player: saved });
  });
  const socialClub = { ...noCareer, getPlayerIdentity: async () => ({ status: 502, payload: {} }) };
  const name = await accessReportData({ config, username: saved.manualName, socialClub, logger });
  const rid = await accessReportData({ config, rid: saved.rid, socialClub, logger });
  assert.equal(name.status, 200);
  assert.deepEqual(name.payload, rid.payload);
  assert.equal(name.payload.player.manualName, saved.manualName);
  assert.equal(name.payload.player.manualCrew, saved.manualCrew);
  assert.equal(name.payload.player.currentName, undefined);
  assert.equal(name.payload.player.identityStatus, 'unavailable');
});

test('RID lookup keeps available data and exposes unavailable identity', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).startsWith('https://sc-cache.com/r/')) return Response.json([{ name: 'OldName', time: 123 }]);
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    for (const [result, status] of [
      [{ status: 502, payload: { ok: false } }, 'unavailable'],
      [{ status: 200, payload: { ok: true, identity: null } }, 'not_found'],
    ]) {
      const socialClub = { async getPlayerIdentity() { return result; } };
      const { player } = await readPublicPlayerProfile({ rid: '123', socialClub });
      assert.equal(player.currentName, undefined);
      assert.equal(player.identityStatus, status);
      assert.deepEqual(player.names, [{ name: 'OldName', time: 123 }]);
    }
  } finally { globalThis.fetch = originalFetch; }
});

test('username lookups fall back to an exact Social Club match when sc-cache has no RID', async () => {
  const originalFetch = globalThis.fetch;
  const socialClub = { ...noCareer, async searchPlayers() { return { status: 200, payload: { accounts: [
    { rid: '999', name: 'ElforajiidoOther' },
    { rid: '127326336', name: 'Elforajiido' },
  ] } }; } };
  globalThis.fetch = async url => {
    const href = String(url);
    if (href.startsWith('https://sc-cache.com/')) return new Response(null, { status: 404 });
    if (href.includes('player-insights')) return Response.json({ ok: true, player: null });
    throw new Error(`Unexpected request: ${href}`);
  };
  try {
    for (const result of [
      await readPublicPlayerProfile({ username: 'elforajiido', socialClub }),
      (await accessReportData({ config, username: 'elforajiido', socialClub, logger })).payload,
    ]) {
      assert.equal(result.player.rid, '127326336');
      assert.deepEqual(result.player.names, [{ name: 'Elforajiido', time: 0 }]);
      assert.equal(result.player.avatars.length, 2);
      assert.equal(result.player.reports, undefined);
    }
    const partialOnly = { ...noCareer, async searchPlayers() { return { status: 200, payload: { accounts: [
      { rid: '999', name: 'ElforajiidoOther' },
    ] } }; } };
    assert.equal((await readPublicPlayerProfile({ username: 'Elforajiido', socialClub: partialOnly })).player, null);
    const ambiguous = { ...noCareer, async searchPlayers() { return { status: 200, payload: { accounts: [
      { rid: '1', name: 'Elforajiido' }, { rid: '2', name: 'ELFORAJIIDO' },
    ] } }; } };
    await assert.rejects(readPublicPlayerProfile({ username: 'Elforajiido', socialClub: ambiguous }), /ambiguous_socialclub_player/);
    const unavailable = { ...noCareer, async searchPlayers() { return { status: 502, payload: { ok: false } }; } };
    await assert.rejects(readPublicPlayerProfile({ username: 'Elforajiido', socialClub: unavailable }), /socialclub_player_lookup_unavailable/);
    assert.equal((await accessReportData({ config, username: 'Elforajiido', socialClub: unavailable, logger })).status, 502);
  } finally { globalThis.fetch = originalFetch; }
});

test('public lookup route uses the shared Social Club proxy and reports upstream failures', async () => {
  const originalFetch = globalThis.fetch;
  const socialClub = { ...noCareer, async searchPlayers() { return { status: 200, payload: { accounts: [
    { rid: '127326336', name: 'Elforajiido' },
  ] } }; } };
  const app = express();
  const next = (_req, _res, callback) => callback();
  registerReportsRoutes(app, { socialClub, wordpressReportsConfig: config,
    rateLimits: { general: next, webhook: next, vote: next }, requireNonEmptyBody: next });
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  globalThis.fetch = async url => String(url).startsWith('https://sc-cache.com/')
    ? new Response(null, { status: 404 }) : originalFetch(url);
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/players/public-lookup?username=Elforajiido`;
    const response = await originalFetch(url);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).player.rid, '127326336');
    socialClub.searchPlayers = async () => ({ status: 502, payload: { ok: false } });
    const failed = await originalFetch(url);
    assert.equal(failed.status, 502);
    assert.equal((await failed.json()).ok, false);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise(resolve => server.close(resolve));
  }
});

test('case source refuses an unscoped archive read or missing existing secret', async () => {
  const source = createCaseReportsSource({ config, fetchImpl: () => assert.fail('Unexpected bulk request') });
  await assert.rejects(source({}), /player_identity_required/);
  await assert.rejects(createCaseReportsSource({ config: { ...config, apiSecret: '' } })({ rid: '123' }), /not_configured/);
});
