import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readCase } from './cases.service.js';
import { readExpedientes, updateExpedientes } from './expedientesStore.service.js';
import { createCaseSummaryGenerator, publicClassification, refreshCaseSummary, summaryInput, SUMMARY_VERSION } from './caseSummary.service.js';
import { INTEL_POLICY_VERSION } from '../../intel/services/playerIntel.service.js';
import { publicReport } from './caseReports.service.js';
import { submitWordpressReport } from '../../reports/services/submitReport.service.js';

const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mostwanted-summary-'));
let reports = [{
  id: 1, nickname: 'Player', rid: '123', categories: ['MODDER'], reason: 'Denuncia no verificada',
  createdAt: '2026-10-01', reporter: { name: 'PRIVATE_REPORTER' },
  reportedby: 'PRIVATE_REPORTER', ip: 'PRIVATE_IP', notes: 'PRIVATE_NOTE',
}];
let calls = 0;
const generateCaseSummary = async ({ reports: input }) => {
  calls++;
  assert.equal(JSON.stringify(summaryInput(input)).includes('PRIVATE'), false);
  return `Resumen HEX de ${input.length} reportes; no implica culpabilidad.`;
};
const query = { rootDir, source: async () => reports, nickname: 'Player', rid: '123', generateCaseSummary, awaitSummary: true };
const logger = { error() {} };
const originalFetch = globalThis.fetch;
try {
  const [optionalFields] = summaryInput([{ id: 1, severity: null, validation: null }]);
  assert.equal(Object.hasOwn(optionalFields, 'severity'), false);
  assert.equal(Object.hasOwn(optionalFields, 'validation'), false);
  const [assignedFields] = summaryInput([{ id: 1, severity: 'alta', validation: 'rejected' }]);
  assert.equal(Object.hasOwn(assignedFields, 'severity'), false, 'Ignore severity even when it was explicitly stored');
  assert.equal(assignedFields.validation, 'rejected');

  const first = await readCase(query);
  const id = first.payload.case.id;
  assert.equal(calls, 1);
  assert.equal(first.payload.case.classification.stale, false);
  assert.equal(first.payload.case.classification.reportCount, 1);
  assert.equal(first.payload.case.classification.intelStatus, 'unavailable');
  assert.match(first.payload.case.classification.text, /Resumen HEX/);
  assert.equal(JSON.stringify(first).includes('PRIVATE'), false);
  assert.equal(readExpedientes(rootDir)[0].aiSummary.text, first.payload.case.classification.text);
  assert.equal(readExpedientes(rootDir)[0].aiSummary.intelStatus, 'unavailable');
  const oldSummary = readExpedientes(rootDir)[0];
  oldSummary.aiSummary = { ...oldSummary.aiSummary, policyVersion: INTEL_POLICY_VERSION, text: 'Datos de Social Club; historial de sc-cache.' };
  const oldClassification = publicClassification(oldSummary);
  assert.equal(oldClassification.text, 'Datos de servicio de datos; historial de servicio de datos.');
  assert.equal(oldSummary.aiSummary.text, 'Datos de Social Club; historial de sc-cache.', 'Presentation does not rewrite the persisted analysis');
  assert.equal(calls, 1, 'Removing attribution does not regenerate the analysis');
  const legacyPolicy = structuredClone(oldSummary);
  delete legacyPolicy.aiSummary.summaryVersion;
  assert.equal(publicClassification(legacyPolicy).text, null, 'Hide summaries generated before the report-relevance policy');
  assert.match(publicClassification(legacyPolicy).error, /criterios anteriores/);
  await readCase(query);
  assert.equal(calls, 1, 'reloads reuse the persisted summary');
  reports[0].communityVerification = { up: 12, down: 4 };
  await readCase(query);
  assert.equal(calls, 1, 'votes do not rerun AI');
  reports[0].severity = 'critical';
  reports[0].severidad = 'critica';
  await readCase(query);
  assert.equal(calls, 1, 'Retired severity never invalidates the current summary');
  reports.push({ ...reports[0], id: 2, reason: 'Una nueva denuncia' });
  const updated = await readCase(query);
  assert.equal(calls, 2);
  assert.equal(updated.payload.case.classification.reportCount, 2);
  reports.reverse();
  await readCase(query);
  assert.equal(calls, 2, 'source ordering does not invalidate the summary');
  reports[0].reason = 'Contenido corregido';
  await readCase(query);
  assert.equal(calls, 3, 'content corrections invalidate the summary');

  const stale = await readCase({ ...query, source: async () => { throw new Error('offline'); } });
  assert.equal(calls, 3, 'source outages reuse the summary, never regenerate');
  assert.equal(stale.payload.case.classification.text, readExpedientes(rootDir)[0].aiSummary.text);
  await readCase({ ...query, nickname: 'Empty', rid: '999', source: async () => [] });
  assert.equal(calls, 3, 'no reports means no AI invocation');

  reports.push({ ...reports[0], id: 3 });
  await readCase({ ...query, generateCaseSummary: undefined });
  const previousText = readExpedientes(rootDir)[0].aiSummary.text;
  let failures = 0;
  const fail = async () => { failures++; throw new Error('upstream failed'); };
  const failed = await refreshCaseSummary({ rootDir, id, generate: fail, logger });
  assert.equal(failed.aiSummary.text, previousText, 'failed refresh preserves the last good summary');
  assert.ok(failed.aiSummary.error);
  await refreshCaseSummary({ rootDir, id, generate: fail, logger });
  assert.equal(failures, 1, 'errors have a persisted retry cooldown');
  updateExpedientes(rootDir, (items) => { items[0].aiSummary.retryAfter = '2000-01-01'; });
  await refreshCaseSummary({ rootDir, id, generate: generateCaseSummary });
  assert.equal(calls, 4);

  reports.push({ ...reports[0], id: 4 });
  await readCase({ ...query, generateCaseSummary: undefined });
  let release;
  const pending = refreshCaseSummary({ rootDir, id, generate: async () => {
    calls++;
    await new Promise((resolve) => { release = resolve; });
    return 'Resumen concurrente';
  } });
  await refreshCaseSummary({ rootDir, id, generate: generateCaseSummary });
  assert.equal(calls, 5, 'concurrent requests share a persisted generation lease');
  const pendingRead = await readCase(query);
  assert.equal(pendingRead.payload.case.classification.pending, true);
  release();
  await pending;
  assert.equal(readExpedientes(rootDir)[0].aiSummary.text, 'Resumen concurrente');

  reports.push({ ...reports[0], id: 5 });
  await readCase({ ...query, generateCaseSummary: undefined });
  const superseded = refreshCaseSummary({ rootDir, id, generate: async () => {
    await new Promise((resolve) => { release = resolve; });
    return 'Obsolete summary';
  } });
  reports.push({ ...reports[0], id: 6 });
  await readCase({ ...query, generateCaseSummary: undefined });
  release();
  await superseded;
  assert.notEqual(readExpedientes(rootDir)[0].aiSummary.text, 'Obsolete summary');
  const recovered = await readCase(query);
  assert.equal(recovered.payload.case.classification.reportCount, 6);
  assert.equal(recovered.payload.case.classification.stale, false);
  updateExpedientes(rootDir, (items) => {
    items[0].aiSummary.fingerprint = 'expired';
    items[0].aiSummary.pendingUntil = '2000-01-01';
  });
  await readCase(query);
  assert.equal(calls, 7, 'expired generation leases recover after a process restart');
  const withoutReports = await readCase({ ...query, source: async () => [] });
  assert.equal(withoutReports.payload.case.classification, null, 'removed reports never leave a visible obsolete classification');
  assert.equal(calls, 7);
  const legacyReports = [publicReport(reports[0])];
  const legacyFingerprint = crypto.createHash('sha256').update(JSON.stringify(legacyReports.map(report => ({
    id: String(report.id), nickname: report.nickname, rid: report.rid, categories: report.categories,
    reason: report.reason || report.content, severity: report.severity, validation: report.validation,
    createdAt: report.createdAt, evidenceCount: report.evidence?.length || 0,
  })))).digest('hex');
  updateExpedientes(rootDir, (items) => {
    items[0].aiSummary.fingerprint = legacyFingerprint;
  });
  const migrated = await readCase({ ...query, source: async () => legacyReports });
  assert.equal(calls, 8, 'legacy summaries regenerate with the new prompt even without report edits');
  assert.equal(migrated.payload.case.classification.stale, false);
  await readCase({ ...query, source: async () => legacyReports });
  assert.equal(calls, 8, 'regenerated summaries remain cached');
  updateExpedientes(rootDir, items => { delete items[0].aiSummary.summaryVersion; });
  const refreshedPolicy = await readCase({ ...query, source: async () => legacyReports });
  assert.equal(calls, 9, 'An unversioned summary is regenerated even when its fingerprint matches');
  assert.equal(refreshedPolicy.payload.case.classification.stale, false);
  assert.deepEqual(publicReport(publicReport(reports[0])), publicReport(reports[0]), 'public serialization is idempotent');
  await assert.rejects(createCaseSummaryGenerator({ config: {} })({ reports }), /not_configured/);

  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(payload.stream, false);
    assert.equal(payload.prompt.includes('PRIVATE'), false);
    assert.ok(payload.prompt.includes('Denuncia no verificada'));
    assert.match(payload.prompt, /Markdown/);
    assert.match(payload.prompt, /ni reproduzcas nombres técnicos/);
    assert.match(payload.prompt, /solo si constan explícitamente/);
    const promptReports = JSON.parse(payload.prompt.split('\n').at(-1));
    assert.ok(promptReports.every(report => !Object.hasOwn(report, 'severity') && !Object.hasOwn(report, 'validation')));
    return new Response(JSON.stringify({ response: 'Resumen generado por el proveedor simulado.' }));
  };
  const generate = createCaseSummaryGenerator({ config: {
    useLocalOllama: true, localEndpoint: 'http://ai.test/generate', model: 'fixture',
  } });
  assert.equal(await generate({ reports }), 'Resumen generado por el proveedor simulado.');
  globalThis.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).prompt;
    assert.match(prompt, /solo se menciona si está directamente relacionada/i);
    assert.match(prompt, /no afirmes haber visto imágenes/i);
    assert.match(prompt, /no declares válido o falso un reporte sin pruebas suficientes/i);
    assert.match(prompt, /No agregues aclaraciones genéricas sobre la imposibilidad de confirmar o descartar la denuncia ni sobre no haber examinado la evidencia/i);
    assert.match(prompt, /sin afirmar su contenido/i);
    assert.doesNotMatch(prompt, /Dedica un párrafo a las señales estadísticas|120 a 240 palabras/);
    const inputs = prompt.split('INTELIGENCIA DEL JUGADOR (JSON):\n')[1];
    assert.deepEqual(JSON.parse(inputs), { señales: [] });
    assert.doesNotMatch(prompt, /636 horas|saldo secreto|nombre histórico/);
    return new Response(JSON.stringify({ response: 'Un reporte denuncia ataques repetidos y contiene una evidencia adjunta.' }));
  };
  await generate({ reports: [{ id: 7444, nickname: 'Player', categories: ['GRIFFER'],
    reason: 'Ataques repetidos en una sesión pública', evidence: ['imagen'] }],
  intel: { historialNombres: [{ nombre: 'nombre histórico' }], crew: { nombre: 'Crew' },
    carreras: [{ plataforma: 'PC', horasOnline: '636 horas', saldo: 'saldo secreto' }], señales: [], limitaciones: [] } });
  assert.equal(readExpedientes(rootDir)[0].aiSummary.summaryVersion, SUMMARY_VERSION);
  globalThis.fetch = async () => new Response(JSON.stringify({ response: ' ' }));
  await assert.rejects(generate({ reports }), /invalid_response/);

  let refreshed = 0;
  globalThis.fetch = async (_url, options) => {
    assert.equal(JSON.parse(options.body).reporter.name, 'PRIVATE_AUTHOR', 'submission preserves internal author');
    return new Response(JSON.stringify({ ok: true, reportId: 7, player: {nickname: 'Player', rid: '123'} }), { status: 201 });
  };
  const submission = {
    body: { report: {nickname: 'Player', rid: '123', reason: 'Motivo documentado', investigation_status: 'resolved'}, reporter: {name: 'PRIVATE_AUTHOR'}, evidence: [] },
    wordpressReportsConfig: { enabled: true, baseUrl: 'http://wp.test', apiSecret: 'test-secret', timeoutMs: 1000 },
    logger: { info() {}, warn() {}, error() {} },
    refreshPlayerCase: async (player) => { refreshed++; assert.deepEqual(player, {nickname: 'Player', rid: 123, reportId: 7}); },
  };
  const saved = await submitWordpressReport(submission);
  assert.equal(saved.status, 201);
  assert.equal(refreshed, 1, 'saving a new report triggers summary refresh');
  const savedWithWarning = await submitWordpressReport({ ...submission, refreshPlayerCase: async () => { throw new Error('AI offline'); } });
  assert.equal(savedWithWarning.status, 201, 'AI failure never pretends report persistence failed');
  assert.ok(savedWithWarning.payload.warning, 'successful report with AI failure surfaces an explicit warning');
  const invalid = await submitWordpressReport({ ...submission, body: {} });
  assert.equal(invalid.status, 400);
  assert.equal(refreshed, 1, 'invalid reports do not trigger AI');
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'WordPress offline' }), { status: 503 });
  const failedSubmission = await submitWordpressReport(submission);
  assert.equal(failedSubmission.status, 502);
  assert.equal(failedSubmission.payload.ok, false, 'a failed save must not update the player as though it succeeded');
  assert.equal(refreshed, 1);
} finally {
  globalThis.fetch = originalFetch;
  fs.rmSync(rootDir, { recursive: true, force: true });
}
console.log('OK persisted AI classification, invalidation, privacy, retry and concurrency checks');
