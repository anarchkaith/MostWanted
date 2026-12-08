import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCrewToList, fetchCrewSearch, findRecordedCrew, getCrewPrivacyLabel, parseCrewList, removeCrewFromList } from './crewSearch.js';

test('crew privacy label only uses the flags returned by the search', () => {
  assert.equal(getCrewPrivacyLabel({ isOpen: true }), 'Pública');
  assert.equal(getCrewPrivacyLabel({ isPrivate: true }), 'Privada');
  assert.equal(getCrewPrivacyLabel({}), '');
});

test('crew list helpers keep the comma-separated report format and ignore case-only duplicates', () => {
  assert.deepEqual(parseCrewList(' Rebels ,, Ghost '), ['Rebels', 'Ghost']);
  assert.equal(addCrewToList('Rebels', ' ghost '), 'Rebels, ghost');
  assert.equal(addCrewToList('Rebels, Ghost', 'REBELS'), 'Rebels, Ghost');
  assert.equal(addCrewToList('Rebels', '   '), 'Rebels');
  assert.equal(removeCrewFromList('Rebels, Ghost', 'rebels'), 'Ghost');
});

test('crew search calls the backend proxy with the query and rejects malformed payloads', async () => {
  const originalFetch = globalThis.fetch;
  let requested;
  try {
    globalThis.fetch = async url => {
      requested = url;
      return new Response(JSON.stringify({ ok: true, crews: [{ crewId: '1', crewName: 'Ghost' }], total: 1 }), { status: 200 });
    };
    const payload = await fetchCrewSearch({ query: 'Ghost' }, path => `https://api.test${path}`);
    assert.equal(new URL(requested).searchParams.get('q'), 'Ghost');
    assert.equal(payload.crews[0].crewName, 'Ghost');
    globalThis.fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    await assert.rejects(() => fetchCrewSearch({ query: 'Ghost' }, path => `https://api.test${path}`), /formato inválido/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('recorded legacy slugs resolve only an unambiguous exact crew link', async () => {
  const queries = [];
  const target = { name: 'bonde_do_ku_pretaooo', url: 'https://socialclub.rockstargames.com/crew/bonde_do_ku_pretaooo' };
  const match = { crewId: '78212733', crewName: 'Bonde do KU Pretaooo', crewTag: 'AIXD', crewColour: '#FA50A0', memberCount: 906 };
  const result = await findRecordedCrew({ crew: target }, async ({ query }) => {
    queries.push(query);
    return { crews: [match, { ...match, crewId: '2', crewName: 'Bonde do KU Pretaooo Extra' }] };
  });
  assert.deepEqual(queries, ['bonde do ku pretaooo']);
  assert.equal(result.id, '78212733');
  assert.equal(result.tag, 'AIXD');
  assert.equal(result.details.memberCount, 906);
  assert.equal(await findRecordedCrew({ crew: target }, async () => ({ crews: [match, { ...match, crewId: '2' }] })), null);
  assert.equal(await findRecordedCrew({ crew: target }, async () => ({ crews: [match, { ...match, crewId: 'invalid' }] })), null);
  assert.equal(await findRecordedCrew({ crew: target }, async () => ({ crews: Array(20).fill(match) })), null);
  assert.equal(await findRecordedCrew({ crew: target }, async () => ({ crews: [{ ...match, crewName: 'Other' }] })), null);
  await assert.rejects(findRecordedCrew({ crew: target }, async () => { throw new Error('offline'); }), /offline/);
});

test('recorded lookup searches the stored link slug when the recorded name differs', async () => {
  const queries = [];
  const result = await findRecordedCrew({
    crew: { name: 'Old name', url: 'https://socialclub.rockstargames.com/crew/new_name' },
  }, async ({ query }) => {
    queries.push(query);
    return { crews: [{ crewId: '12', crewName: 'New Name', crewTag: 'NEW' }] };
  });
  assert.deepEqual(queries, ['new name']);
  assert.equal(result.tag, 'NEW');
});

test('recorded crew lookup retries the original name if replacing underscores finds no exact match', async () => {
  const queries = [];
  const result = await findRecordedCrew({ crew: { name: 'Crew_Name', url: 'https://socialclub.rockstargames.com/crew/crew_name' } },
    async ({ query }) => {
      queries.push(query);
      return { crews: query === 'Crew_Name' ? [{ crewId: '10', crewName: 'Crew_Name', crewTag: 'TAG' }] : [] };
    });
  assert.deepEqual(queries, ['Crew Name', 'Crew_Name']);
  assert.equal(result.tag, 'TAG');
});
