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

before(async () => {
  server = await createServer({
    server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] },
  });
  ({ ReportPreview } = await server.ssrLoadModule('/components/player/PlayerCaseReports.jsx'));
  ({ default: PlayerDossierActions } = await server.ssrLoadModule('/components/player/PlayerDossierActions.jsx'));
  ({ default: PlayerDossierFile } = await server.ssrLoadModule('/components/player/PlayerDossierFile.jsx'));
});

after(async () => {
  await server?.close();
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

test('reports start collapsed behind a discoverable control', () => {
  const report = mapWordpressReportToReporte(publicReport({ id: 8, nickname: 'Jugador' }));
  const html = renderToStaticMarkup(createElement(PlayerDossierActions, {
    reports: [report], payload: {}, player: { nickname: 'Jugador' }, rid: '123', onOpenReport: () => {},
  }));
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-controls="linked-reports-content"/);
  assert.match(html, /Ver reportes/);
  assert.match(html, /Investigar/);
  assert.ok(html.indexOf('Investigar') < html.indexOf('id="linked-reports-content"'));
  assert.doesNotMatch(html, /case-report-card__button/);
});

test('dossier actions omit unavailable reports and research', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierActions, {
    reports: [], payload: {}, player: { nickname: 'Jugador' }, rid: '', loading: false, onOpenReport: () => {},
    caseManagement: createElement('button', null, 'Registrar reporte'),
  }));
  assert.match(html, /Registrar reporte/);
  assert.doesNotMatch(html, /Ver reportes|Investigar|linked-reports-content|player-research-content/);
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
  assert.ok(html.indexOf('Ver reportes') < html.indexOf('Crews donde participó'));
  assert.ok(html.indexOf('Investigar') < html.indexOf('Crews donde participó'));
  assert.ok(html.indexOf('Crews donde participó') < html.indexOf('Crew registrada'));
  assert.match(html, /dz-subsection--recorded-crews/);
  assert.match(html, /Otra crew/);
  assert.doesNotMatch(html, /> Perfil del jugador</);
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
