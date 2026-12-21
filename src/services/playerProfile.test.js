import assert from 'node:assert/strict';
import test from 'node:test';
import { enrichRecordedCrews, mergePlayerProfile } from './playerProfile.js';
import { completeReportPlayerDraft, reportPlayerDraft } from './reportPlayerDraft.js';
import { playerPath, readPlayerRoute } from './playerRoute.js';
import { isRockstarPlayerAvatar } from './playerAvatars.js';
import { buildCrewLink } from '../../shared/crewLink.js';

test('crew links preserve hyphens and normalize names, URLs and legacy hierarchy links', () => {
  const url = 'https://socialclub.rockstargames.com/crew/epi-gta5';
  for (const input of ['epi-gta5', url, `${url}/hierarchy`, `[EPI](${url})`]) {
    assert.equal(buildCrewLink(input).url, url);
  }
  assert.deepEqual(buildCrewLink({ name: 'EPI GTA5', url }), { name: 'EPI GTA5', url });
  assert.equal(buildCrewLink('Kaiths Rebels').url, 'https://socialclub.rockstargames.com/crew/kaiths_rebels');
  assert.equal(buildCrewLink(''), null);
  assert.equal(buildCrewLink(123), null);
});

test('crew history links use registered URLs ahead of generated name slugs', () => {
  const url = 'https://socialclub.rockstargames.com/crew/epi-gta5';
  const result = mergePlayerProfile({
    reportInsights: { crews: ['EPI GTA5'] },
    reports: [{ id: 1, crews: [{ name: 'EPI GTA5', url: `${url}/hierarchy` }] }],
    profile: { crews: ['EPI GTA5', 'another-crew'] },
  });
  assert.equal(result.crewHistory.length, 2);
  assert.equal(result.crewHistory.find(crew => crew.name === 'EPI GTA5').url, url);
  assert.equal(result.crewHistory.find(crew => crew.name === 'another-crew').url,
    'https://socialclub.rockstargames.com/crew/another-crew');
});

test('preserves verified Social Club crew details separately from name-only report history', () => {
  const result = mergePlayerProfile({
    socialClubCrew: { id: '68841088', name: 'Kaith Rebels', tag: 'HOPE', color: '#8470FF' },
    reports: [{ id: 7, crews: [{ name: 'Kaith Rebels' }, { name: 'Other Crew' }] }],
  });
  assert.equal(result.crewHistory.length, 3);
  assert.deepEqual(result.crewHistory[0].socialClub, { id: '68841088', tag: 'HOPE', color: '#8470FF', details: null });
  assert.equal(result.crewHistory[0].isActive, false);
  assert.equal(result.crewHistory[1].observations[0].reportId, 7);
  assert.equal(result.crewHistory[1].socialClub, undefined);
  assert.deepEqual(mergePlayerProfile({ socialClubCrew: { id: '../invalid', name: 'Crew' } }).crewHistory, []);
  assert.equal(mergePlayerProfile({ socialClubCrew: { id: '1', name: 'Crew', color: 'red' } }).crewHistory[0].socialClub.color, '');
  assert.equal(mergePlayerProfile({ socialClubCrew: { id: '1', name: 'Crew', color: '#1D4033FF' } }).crewHistory[0].socialClub.color, '#1D4033FF');
  const details = { crewMotto: 'Un lema', memberCount: 281 };
  assert.equal(mergePlayerProfile({ socialClubCrew: { id: '1', name: 'Crew', details } }).crewHistory[0].socialClub.details, details);
});

test('enriches recorded crews without changing current status or report observations', () => {
  const profile = mergePlayerProfile({
    socialClubCrew: { id: '1', name: 'Active', tag: 'LIVE' },
    reports: [{ id: 26, crews: [{ name: 'bonde_do_ku_pretaooo' }] }],
  });
  const history = profile.crewHistory[1];
  const details = { memberCount: 906 };
  const enriched = enrichRecordedCrews(profile.crewHistory, {
    [history.url]: { id: '78212733', name: 'Bonde do KU Pretaooo', tag: 'AIXD', color: '#FA50A0', details },
    [profile.crewHistory[0].url]: { id: '9', name: 'Wrong', tag: 'BAD' },
  });
  assert.equal(enriched[0], profile.crewHistory[0]);
  assert.equal(enriched[1].name, 'Bonde do KU Pretaooo');
  assert.deepEqual(enriched[1].socialClub, { id: '78212733', tag: 'AIXD', color: '#FA50A0', details });
  assert.equal(enriched[1].isCurrent, undefined);
  assert.equal(enriched[1].observations[0].reportId, 26);
  assert.equal(history.name, 'bonde_do_ku_pretaooo');
});

const LEGACY_SC_AVATAR = 'https://prod.cloud.rockstargames.com/members/sc/6266/298932732/publish/gta5/mpchars/0.png';

test('uses a manual name only when no confirmed name is available', () => {
  const manual = mergePlayerProfile({ rid: '123', reportInsights: { manualName: 'Player' } });
  assert.equal(manual.name, 'Player');
  assert.equal(manual.nameHistory[0].time, 0);
  assert.equal(manual.nameHistory[0].source, 'Nombre ingresado manualmente');
  assert.equal(mergePlayerProfile({ reportInsights: { manualName: 'Player', currentName: 'Verified' } }).name, 'Verified');
});

test('recognizes legacy Rockstar portrait images without altering evidence or unrelated archived images', () => {
  assert.equal(isRockstarPlayerAvatar(LEGACY_SC_AVATAR), true);
  assert.equal(isRockstarPlayerAvatar(`${LEGACY_SC_AVATAR.replace('0.png', '1.png')}?v=2`), true);
  for (const url of ['', undefined, 'invalid', 'https://images.test/avatar.png',
    'https://prod.cloud.rockstargames.com.example.com/members/sc/6266/298932732/publish/gta5/mpchars/0.png',
    'https://prod.cloud.rockstargames.com/evidence.png']) {
    assert.equal(isRockstarPlayerAvatar(url), false);
  }
});

test('carries automatic avatar metadata without requiring report form input', () => {
  const avatars = [0, 1].map(index => ({ avatarUrl: `https://images.test/avatar-${index}.png` }));
  const draft = reportPlayerDraft({
    nickname: 'Player', rid: '298932732', investigationCompleted: true,
    investigation: { nombre: 'Player', avatares: avatars },
  });
  assert.equal(draft.avatar1, avatars[0].avatarUrl);
  assert.equal(draft.avatar2, avatars[1].avatarUrl);
  assert.equal(reportPlayerDraft({ nickname: 'Unknown' }).avatar1, '');
});

test('combines current SC identity with archived and reported values without hiding sources', () => {
  const result = mergePlayerProfile({
    username: 'OldName', rid: '123',
    profile: { name: 'NewName', nameHistory: [{ name: 'OldName', time: 100 }], crews: [{ name: 'CurrentCrew' }], activeCrew: { name: 'ActiveCrew' } },
    reportInsights: {
      username: 'OldName', names: [{ name: 'OldName', time: 200 }],
      crews: ['OldCrew'], avatars: ['https://images.test/old.png'],
      avatarHistory: [{ url: 'https://images.test/older.png', lastSeen: 50 }],
    },
    reports: [{ id: 7, usuario: 'ReportedName', aliases: ['OtherName'], fecha: '2026-01-01', crews: [{ name: 'ReportedCrew' }], avatar1: 'https://images.test/old.png' }],
  });

  assert.equal(result.name, 'NewName');
  assert.deepEqual(new Set(result.aliases), new Set(['NewName', 'OldName', 'ReportedName', 'OtherName']));
  assert.equal(result.nameHistory.filter(entry => entry.name === 'OldName').length, 1);
  assert.equal(result.nameHistory.find(entry => entry.name === 'OldName').observations[0].time, 100);
  assert.deepEqual(new Set(result.crews), new Set(['CurrentCrew', 'ActiveCrew', 'OldCrew', 'ReportedCrew']));
  assert.equal(result.historicalAvatars.length, 2);
  assert.match(result.historicalAvatars[0].source, /Reporte #7/);
  assert.doesNotMatch(JSON.stringify(result), /WordPress/);
  assert.equal(new Date(result.historicalAvatars[0].time * 1000).getDate(), 1, 'date-only reports retain their local calendar day');
});

test('verified RID identity takes precedence over archived names without acquiring the report date', () => {
  const result = mergePlayerProfile({
    rid: '123',
    reportInsights: {
      username: 'OldName', currentName: 'Player', lastReportAt: '2026-01-01',
      names: [{ name: 'OldName', time: 100 }, { name: 'Player', time: 0 }],
    },
  });
  assert.equal(result.name, 'Player');
  assert.equal(result.nameHistory.find(entry => entry.name === 'Player').time, 0);
  assert.ok(result.nameHistory.find(entry => entry.name === 'OldName').time > 100);
});

test('completing player data refreshes automatic aliases, preserves report edits and ignores other identities', () => {
  const values = { nickname: 'Known', rid: '', aliases: 'ManualAlias', crews: '', avatar1: 'https://images.test/manual.png', reason: 'New evidence' };
  const player = {
    nickname: 'Known', investigationCompleted: true,
    investigation: { rid: '123', profile: { aliases: ['Archive'], crews: ['Crew'] }, avatares: [{ avatarUrl: 'https://images.test/current.png' }] },
  };
  const completed = completeReportPlayerDraft(values, player);
  assert.equal(completed.rid, '123');
  assert.equal(completed.investigation_status, 'resolved');
  assert.equal(completed.aliases, 'Archive');
  assert.equal(completed.avatar1, values.avatar1);
  assert.equal(completed.crews, 'Crew');
  assert.equal(completed.reason, values.reason);
  const renamed = { ...values, nickname: 'DifferentAccount' };
  assert.equal(completeReportPlayerDraft(renamed, player), renamed);
  assert.equal(completeReportPlayerDraft(renamed, { ...player, rid: '123' }).rid, '123');
  const otherRid = { ...values, rid: '456' };
  assert.equal(completeReportPlayerDraft(otherRid, { ...player, rid: '123' }), otherRid);
  const resolved = completeReportPlayerDraft(values, { ...player, investigation: { ...player.investigation, nombre: 'CurrentName' } });
  assert.equal(resolved.nickname, 'CurrentName');
  assert.equal(completeReportPlayerDraft(values, { nickname: 'Known', investigationCompleted: true }).aliases, '');
  assert.equal(completeReportPlayerDraft(values, { nickname: 'Known', investigationCompleted: true }).investigation_status, 'not_found');
});

test('unknown and archived-only profiles remain reportable without invented external data', () => {
  const unknown = mergePlayerProfile({ username: 'Unknown' });
  assert.equal(unknown.name, 'Unknown');
  assert.deepEqual(unknown.historicalAvatars, []);
  assert.deepEqual(unknown.crews, []);
  const archived = mergePlayerProfile({ reportInsights: { username: 'Archive', names: ['Alias'], crews: ['Crew'] } });
  assert.equal(archived.name, 'Archive');
  assert.equal(archived.crewHistory[0].source, '');
  assert.equal(archived.nameHistory[0].time, 0);
});

test('groups names and crews across report aggregates and preserves distinct report references only once', () => {
  const result = mergePlayerProfile({
    profile: { name: 'Current_Name', nameHistory: [{ name: 'Current_Name', time: 100 }], aliases: ['Current_Name'] },
    reportInsights: { username: 'Current_Name', names: [{ name: 'Current_Name', time: 100 }], crews: ['spacys'], crewHistory: [{ name: 'spacys', lastSeen: 100 }] },
    reports: [
      { id: 6789, nickname: 'Current_Name', aliases: ['current_name'], crews: ['spacys', { name: 'SPACYS' }], createdAt: '2026-10-19T11:13:46Z' },
      { id: 6790, nickname: 'current_name', crews: ['spacys'], createdAt: '2026-10-20T11:13:46Z' },
    ],
  });
  assert.equal(result.nameHistory.length, 1);
  assert.equal(result.crewHistory.length, 1);
  assert.deepEqual(result.crewHistory[0].observations.map(item => item.source), ['Reporte #6789', 'Reporte #6790']);
  assert.equal(result.nameHistory[0].observations.filter(item => item.reportId === 6789).length, 1);
  assert.ok(result.crewHistory[0].observations.every(item => item.time > 0));
  assert.doesNotMatch(JSON.stringify(result), /WordPress/);
});

test('avatar history excludes both current Rockstar slots and explicitly supplied current URLs', () => {
  const current = 'https://images.test/rid-0.png';
  const second = 'https://images.test/rid-1.png';
  const custom = 'https://images.test/current.png';
  const old = 'https://images.test/previous.png';
  const result = mergePlayerProfile({
    rid: '123', currentAvatars: [{ avatarUrl: custom }, { avatarUrl: current }, { avatarUrl: second }],
    reportInsights: { avatars: [current, second, custom, old], avatarHistory: [{ url: current }, { url: old, lastSeen: 100 }] },
    reports: [{ id: 1, avatar1: current, avatar2: old }, { id: 2, avatar1: second, avatar2: custom }],
  });
  assert.deepEqual(result.historicalAvatars.map(item => item.avatarUrl), [old]);
  assert.equal(result.historicalAvatars[0].source, 'Reporte #1');
});

test('player routes preserve exact names and support legacy case and user links', () => {
  for (const name of ['Sazxxin', 'Mixed_Name', 'case-player', 'Name With Space', 'Player#One']) {
    assert.equal(readPlayerRoute(playerPath(name)).player.nickname, name);
  }
  assert.equal(playerPath('Mixed_Name'), '/jugador/Mixed_Name');
  assert.equal(readPlayerRoute('/usuario/Mixed_Name').player.nickname, 'Mixed_Name');
  assert.deepEqual(readPlayerRoute(playerPath('298932732')).player, { nickname: '', rid: '298932732' });
  assert.deepEqual(readPlayerRoute(playerPath('Depressedbanzai (RID: 262714892)')).player,
    { nickname: 'Depressedbanzai', rid: '262714892' });
  assert.equal(readPlayerRoute(playerPath('Player (RID: invalid)')).player.nickname, 'Player (RID: invalid)');
  const id = 'case-328bbec5-9d20-4832-83b6-d0e0d05a9567';
  assert.equal(readPlayerRoute(`/jugador/${id}`).caseId, id);
  assert.equal(readPlayerRoute('/').player, null);
  assert.match(readPlayerRoute('/jugador/%E0').error, /inválido/);
});

test('draft carries resolved data and accepts new reports when no sources matched', () => {
  const draft = reportPlayerDraft({
    nickname: 'OldName', rid: '123', investigationCompleted: true,
    investigation: {
      nombre: 'NewName', rid: '123',
      profile: { aliases: ['OldName', 'NewName'], crews: ['Crew'] },
      avatares: [{ avatarUrl: 'https://images.test/current.png' }],
    },
  });
  assert.equal(draft.nickname, 'NewName');
  assert.equal(draft.rid, '123');
  assert.equal(draft.investigation_status, 'resolved');
  assert.equal(draft.aliases, 'OldName');
  assert.equal(draft.crews, 'Crew');
  assert.equal(draft.avatar1, 'https://images.test/current.png');
  const unknown = reportPlayerDraft({ nickname: 'Unknown', investigationCompleted: true });
  assert.equal(unknown.investigation_status, 'not_found');
  assert.equal(unknown.nickname, 'Unknown');
  assert.equal(unknown.rid, '');
  const offline = reportPlayerDraft({ nickname: 'Known', rid: '123', investigationCompleted: true });
  assert.equal(offline.rid, '123');
  assert.equal(offline.investigation_status, 'resolved');
  assert.equal(reportPlayerDraft({
    rid: '123', investigationCompleted: true, investigation: { nombre: 'RID 123', rid: '123' },
  }).nickname, '', 'RID placeholders must not be saved as reported nicknames');
});
