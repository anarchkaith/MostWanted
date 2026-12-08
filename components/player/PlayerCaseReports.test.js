import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { publicReport } from '../../server/modules/expedientes/services/caseReports.service.js';
import { mapWordpressReportToReporte } from '../../src/services/reportViewModel.js';

let server;
let PlayerCaseReports;
let PlayerDossierFile;

before(async () => {
  server = await createServer({
    server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] },
  });
  ({ default: PlayerCaseReports } = await server.ssrLoadModule('/components/player/PlayerCaseReports.jsx'));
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
  const html = renderToStaticMarkup(createElement(PlayerCaseReports, {
    reports: [report], payload: { nameOnlyReportIds: [7] },
    player: { nickname: 'Nombre actual' }, onOpenReport: () => {},
  }));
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
  const html = renderToStaticMarkup(createElement(PlayerCaseReports, {
    reports: [report], payload: {}, player: { nickname: 'Jugador' }, onOpenReport: () => {},
  }));
  assert.doesNotMatch(html, /case-report-card__banner|case-report-card__avatars|case-report-8-crews/);
  assert.match(html, /Ver detalles del reporte 8 de Jugador/);
});

test('player dossier shows current avatars but not historical report avatars', () => {
  const html = renderToStaticMarkup(createElement(PlayerDossierFile, {
    investigation: { nombre: 'Jugador', rid: '123', avatares: [{ index: 0, avatarUrl: 'https://images.test/current.png' }] },
    username: 'Jugador', rid: '123', names: [], crews: [], onOpenAvatar: () => {},
    historicalAvatars: [{ avatarUrl: 'https://images.test/historical.png' }],
  }));
  assert.match(html, /https:\/\/images\.test\/current\.png/);
  assert.doesNotMatch(html, /historical\.png|Avatares anteriores/);
});
