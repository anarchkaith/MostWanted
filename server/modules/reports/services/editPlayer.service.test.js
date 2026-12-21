import assert from 'node:assert/strict';
import test from 'node:test';
import { editPlayer } from './editPlayer.service.js';
import { ACCOUNT_ADMIN_ID } from '../../../shared/auth/accountAdmin.js';

const config = { enabled: true, baseUrl: 'https://wordpress.test', apiSecret: 'test-secret', timeoutMs: 1000 };
const logger = { info() {}, error() {} };
const user = { id: ACCOUNT_ADMIN_ID };
const body = { identity: { rid: '262714892' }, changes: { manualName: 'depressedbanzai' } };

test('only the administrator can save a valid manual identity', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls++;
    const sent = JSON.parse(options.body);
    assert.deepEqual(sent.identity, { rid: '262714892', username: '' });
    assert.deepEqual(sent.changes, body.changes);
    return Response.json({ ok: true, found: true, player: { rid: '262714892', manualName: 'depressedbanzai' } });
  });
  assert.equal((await editPlayer({ config, user: null, body, logger })).status, 401);
  assert.equal((await editPlayer({ config, user: { id: '123' }, body, logger })).status, 403);
  for (const invalid of ['bad name', 'x'.repeat(33)]) {
    assert.equal((await editPlayer({ config, user, body: { ...body, changes: { manualName: invalid } }, logger })).status, 400);
  }
  assert.equal((await editPlayer({ config, user, body: { ...body, identity: { rid: '999999999999999999999' } }, logger })).status, 400);
  const result = await editPlayer({ config, user, body, logger });
  assert.equal(result.status, 200);
  assert.equal(result.payload.player.manualName, 'depressedbanzai');
  assert.equal(calls, 1);
});

test('identity conflicts are reported without a successful response', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: false, error: 'Nombre en conflicto' }, { status: 409 }));
  const result = await editPlayer({ config, user, body, logger });
  assert.equal(result.status, 409);
  assert.equal(result.payload.error, 'Nombre en conflicto');
});

test('a manual crew can be saved by RID, but invalid entries are rejected', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls++;
    assert.deepEqual(JSON.parse(options.body).changes, { manualCrew: 'humo patriotico23' });
    return Response.json({ ok: true, found: true, player: { rid: '262714892', manualCrew: 'humo patriotico23' } });
  });
  for (const manualCrew of ['<script>', 'https://example.com/crew', 'x'.repeat(101)]) {
    assert.equal((await editPlayer({ config, user, body: { ...body, changes: { manualCrew } }, logger })).status, 400);
  }
  const result = await editPlayer({ config, user, body: { ...body, changes: { manualCrew: 'humo patriotico23' } }, logger });
  assert.equal(result.status, 200);
  assert.equal(result.payload.player.manualCrew, 'humo patriotico23');
  assert.equal(calls, 1);
});

test('the administrator can save the corrected name and crew together for the same RID', async t => {
  const changes = { manualName: 'depressedbanzaii', manualCrew: 'humo patriotico23' };
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const sent = JSON.parse(options.body);
    assert.deepEqual(sent.identity, { rid: '262714892', username: 'Depressedbanzai' });
    assert.deepEqual(sent.changes, changes);
    return Response.json({ ok: true, found: true, player: { rid: '262714892', ...changes } });
  });
  const result = await editPlayer({
    config, user, logger, body: { identity: { rid: '262714892', username: 'Depressedbanzai' }, changes },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.payload.player, { rid: '262714892', ...changes });
});
