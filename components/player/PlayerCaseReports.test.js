import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { publicReport } from '../../server/modules/expedientes/services/caseReports.service.js';
import { mapWordpressReportToReporte } from '../../src/services/reportViewModel.js';

let server;
let PlayerDossierActions;
let ReportPreview;
let PlayerDossierFile;
let PlayerCaseClassification;
let PlayerBackgroundPanel;
let ReportDetailModal;

before(async () => {
  server = await createServer({
    server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] },
  });
  ({ ReportPreview } = await server.ssrLoadModule('/components/player/PlayerCaseReports.jsx'));
  ({ default: PlayerDossierActions } = await server.ssrLoadModule('/components/player/PlayerDossierActions.jsx'));
  ({ default: PlayerDossierFile } = await server.ssrLoadModule('/components/player/PlayerDossierFile.jsx'));
  ({ PlayerCaseClassification } = await server.ssrLoadModule('/components/player/PlayerCaseAssessment.jsx'));
  ({ default: PlayerBackgroundPanel } = await server.ssrLoadModule('/components/PlayerBackgroundPanel.jsx'));
  ({ default: ReportDetailModal } = await server.ssrLoadModule('/components/ReportDetailModal.jsx'));
});

after(async () => {
  await server?.close();
});

test('only an authorized administrator sees the player editor when the RID is known', () => {
  const props = { rid: '262714892', variant: 'dossier' };
  const admin = renderToStaticMarkup(createElement(PlayerBackgroundPanel, { ...props, canEditPlayers: true }));
  const visitor = renderToStaticMarkup(createElement(PlayerBackgroundPanel, { ...props, canEditPlayers: false }));
  assert.match(admin, /Editar jugador/);
  assert.doesNotMatch(visitor, /Editar jugador/);
});

test('report details explain editing access while session permissions are checked', () => {
  const previousWindow = globalThis.window;
  globalThis.window = { location: { origin: 'https://mostwanted.test' } };
  try {
    const props = { reporte: { id: 7, usuario: 'Player', votos: { up: 0, down: 0, comentarios: [] } }, onClose() {}, onLogin() {} };
    const visitor = renderToStaticMarkup(createElement(ReportDetailModal, props));
    const member = renderToStaticMarkup(createElement(ReportDetailModal, { ...props, currentUser: { id: '123' } }));
    assert.match(visitor, /Iniciar sesión para editar/);
    assert.match(member, /Comprobando permisos de edición/);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('report cards use the reported identity and crews without exposing the reason', () => {
  const report = mapWordpressReportToReporte(publicReport({
    id: 7, nickname: 'Nombre anterior', reason: 'Motivo reservado al detalle',
    avatar1: 'https://images.test/report-avatar.png',
    crews: [{ name: 'Crew anterior' }, { name: 'Otra crew' }],
    categories: ['MODDER'], createdAt: '2026-10-01', communityVerification: { up: 2, down: 1 },
  }));
  const html = renderToStaticMarkup(createElement(ReportPreview, { report, nameOnly: true, onOpenReport: () => {} }));
  assert.match(html, /Nombre anterior/);
  assert.doesNotMatch(html, /Nombre actual|Motivo reservado al detalle|MostWanted/);
  assert.match(html, /Crews registradas/);
  assert.match(html, /Crew anterior · Otra crew/);
  assert.match(html, /https:\/\/images\.test\/report-avatar\.png/);
  assert.match(html, /Asociación solo por nombre/);
  assert.match(html, /case-report-7-crews/);
  assert.doesNotMatch(html, /case-report-7-reason/);
});

test('report cards omit the crew banner and avatars when the report has none', () => {
  const report = mapWordpressReportToReporte(publicReport({ id: 8, nickname: 'Jugador', crews: [] }));
  const html = renderToStaticMarkup(createElement(ReportPreview, { report, onOpenReport: () => {} }));
  assert.doesNotMatch(html, /case-report-card__banner|case-report-card__avatars|case-report-8-crews/);
  assert.doesNotMatch(html, /Sin datos|Fecha desconocida|Infracciones reportadas|ARDIDO|case-report-8-facts/);
  assert.match(html, /Ver detalles del reporte 8 de Jugador/);
});

test('report cards retain known facts while omitting missing validation', () => {
  const report = mapWordpressReportToReporte(publicReport({
    id: 9, nickname: 'Jugador', createdAt: '2026-10-01', categories: ['MODDER'],
  }));
  const html = renderToStaticMarkup(createElement(ReportPreview, { report, onOpenReport: () => {} }));
  assert.match(html, /MODDER/);
  assert.match(html, /1\/10\/2026/);
  assert.doesNotMatch(html, /Sin datos|Pendiente/);
  assert.match(html, /case-report-9-facts/);
});

test('statistics and reports stay collapsed on initial player lookup', () => {
  const report = mapWordpressReportToReporte(publicReport({ id: 8, nickname: 'Jugador' }));
  const html = renderToStaticMarkup(createElement(PlayerDossierActions, {
    reports: [report], payload: {}, player: { nickname: 'Jugador' }, rid: '123', onOpenReport: () => {},
  }));
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-controls="linked-reports-content"/);
  assert.match(html, /aria-expanded="false" aria-controls="player-research-content"/);
  assert.match(html, /Estadísticas/);
  assert.doesNotMatch(html, /Carrera del jugador|Analizar incongruencias/);
  assert.doesNotMatch(html, /case-report-card__button/);
});

test('the saved H.E.X. report is readable above optional detail panels even while refreshing', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierFile, {
    investigation: { nombre: 'Player', rid: '123' }, names: [{ name: 'Alias' }], crews: [],
    classification: createElement(PlayerCaseClassification, {
      text: '**Resumen disponible**', classification: { reportCount: 1, updatedAt: '2026-10-01', stale: true }, waiting: true,
    }),
    actions: createElement(PlayerDossierActions, { rid: '123', reports: [{ id: 7 }] }),
  }));
  assert.match(html, /<strong>Resumen disponible<\/strong>/);
  assert.match(html, /Resumen pendiente de actualizar/);
  assert.ok(html.indexOf('Resumen disponible') < html.indexOf('Herramientas de investigación'));
  assert.doesNotMatch(html, /Generando análisis|case-report-card__button/);
});

test('dossier actions omit unavailable reports and research', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierActions, {
    reports: [], payload: {}, player: { nickname: 'Jugador' }, rid: '', loading: false, onOpenReport: () => {},
    caseManagement: createElement('button', null, 'Registrar reporte'),
  }));
  assert.match(html, /Registrar reporte/);
  assert.doesNotMatch(html, /Reportes|Estadísticas|linked-reports-content|player-research-content/);
});

test('player dossier shows current avatars but not historical report avatars', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierFile, {
    investigation: { nombre: 'Jugador', rid: '123', avatares: [{ index: 0, avatarUrl: 'https://images.test/current.png' }] },
    username: 'Jugador', rid: '123', names: [], crews: [], onOpenAvatar: () => {},
    historicalAvatars: [{ avatarUrl: 'https://images.test/historical.png' }],
  }));
  assert.match(html, /https:\/\/images\.test\/current\.png/);
  assert.ok(html.indexOf('Avatares del jugador') < html.indexOf('dz-identity__player'));
  assert.equal((html.match(/class="pbp-current__avatar"/g) || []).length, 1);
  assert.doesNotMatch(html, /historical\.png|Avatares anteriores|Avatares actuales/);
});

test('dossier dates only the displayed name and omits unknown dates', () => {
  for (const time of [0, 1763238566]) {
    const html = renderToStaticMarkup(createElement(PlayerDossierFile, {
      investigation: { nombre: 'Player', rid: '123', profile: { nameHistory: [
        { name: 'Other', time: 1700000000 }, { name: 'player', time },
      ] } },
      names: [], crews: [],
    }));
    assert.equal(html.includes('Último registro del nombre:'), time > 0);
    if (time) assert.ok(html.includes(new Date(time * 1000).toLocaleDateString('es-ES')));
  }
});

test('dossier keeps current crew separate from recorded crews and actions near identity', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierFile, {
    investigation: { nombre: 'Jugador', rid: '123', avatares: [] },
    username: 'Jugador', rid: '123', names: [], onOpenAvatar: () => {},
    crews: [
      { name: 'Crew actual', url: 'https://socialclub.rockstargames.com/crew/actual', isCurrent: true, observations: [] },
      { name: 'Crew registrada', url: 'https://socialclub.rockstargames.com/crew/registrada', observations: [] },
      { name: 'Otra crew', url: 'https://socialclub.rockstargames.com/crew/otra', observations: [] },
    ],
    actions: createElement(PlayerDossierActions, {
      caseManagement: createElement('button', null, 'Registrar reporte'),
      reports: [{ id: 8, usuario: 'Jugador' }], payload: {}, player: { nickname: 'Jugador' }, rid: '123', onOpenReport: () => {},
    }),
  }));
  assert.ok(html.indexOf('Crew actual') < html.indexOf('Registrar reporte'));
  assert.match(html, /Historial de identidad/);
  assert.ok(html.indexOf('Crews donde participó') < html.indexOf('Estadísticas'));
  assert.ok(html.indexOf('Estadísticas') < html.indexOf('Registrar reporte'));
  assert.match(html, /<section class="dz-history" aria-labelledby="identity-history-title">/);
  assert.doesNotMatch(html, /<details class="dz-history"/);
  assert.ok(html.indexOf('Crews donde participó') < html.indexOf('Crew registrada'));
  assert.match(html, /dz-subsection--recorded-crews/);
  assert.match(html, /Otra crew/);
  assert.doesNotMatch(html, /> Perfil del jugador</);
});

test('only the current crew tag appears beside the player name', () => {
  const render = crews => renderToStaticMarkup(createElement(PlayerDossierFile, {
    investigation: { nombre: 'Jugador', rid: '123' }, names: [], crews,
  }));
  const historical = { name: 'Crew anterior', url: 'https://socialclub.rockstargames.com/crew/anterior', observations: [],
    socialClub: { id: '2', tag: 'OLD' } };
  const current = { name: 'Crew actual', url: 'https://socialclub.rockstargames.com/crew/actual', isCurrent: true, observations: [],
    socialClub: { id: '1', tag: 'LIVE', color: '#123456' } };
  const html = render([current, historical]);
  const nameSection = html.slice(html.indexOf('dz-identity__name'), html.indexOf('dz-identity__meta'));
  assert.match(nameSection, /Tag de la crew actual:/);
  assert.match(nameSection, /LIVE/);
  assert.doesNotMatch(nameSection, /OLD/);
  assert.equal((html.match(/>LIVE</g) || []).length, 1);
  assert.match(html, /OLD/);
  assert.doesNotMatch(render([historical]), /Tag de la crew actual:/);
  assert.doesNotMatch(render([{ ...current, socialClub: { id: '1', tag: '' } }]), /Tag de la crew actual:/);
});

test('crew facts retain accessible labels and values while using icons', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierFile, {
    investigation: { nombre: 'Jugador', rid: '123', avatares: [] },
    username: 'Jugador', rid: '123', names: [], onOpenAvatar: () => {},
    crews: [{
      name: 'Crew', url: 'https://socialclub.rockstargames.com/crew/crew', isCurrent: true, observations: [],
      socialClub: { id: '1', details: { memberCount: 0, division: '1-10', crewType: 'rebels', isPrivate: true, createdAt: '2020-01-02' } },
    }],
  }));
  for (const [label, value] of [['Integrantes', '0'], ['División', '1-10'], ['Tipo', 'Rebeldes'], ['Acceso', 'Privada'], ['Creada', '2 de enero de 2020']]) {
    assert.ok(html.includes(`title="${label}: ${value}"`));
    assert.ok(html.includes(`class="sr-only">${label}</span>`));
    assert.ok(html.includes(`<dd>${value}</dd>`));
  }
  assert.equal((html.match(/class="crew-fact-icon"/g) || []).length, 5);
  assert.doesNotMatch(html, /title="Acceso: Pública"/);
});
