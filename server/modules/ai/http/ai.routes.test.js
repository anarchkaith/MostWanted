import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { registerAiRoutes } from './ai.routes.js';

test('anonymous HEX requests work with network quotas and keep report identities private', async () => {
  const originalFetch = globalThis.fetch;
  const prompts = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'https://ai.test/generate');
    prompts.push(JSON.parse(options.body).prompt);
    return Response.json({ response: 'Respuesta de prueba' });
  };
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use((req, _res, next) => {
    if (req.headers['x-test-auth'] === 'valid') req.session = { authUser: { id: 'ai-test-user' } };
    next();
  });
  const next = (_req, _res, callback) => callback();
  registerAiRoutes(app, {
    aiConfig: { useLocalOllama: true, localEndpoint: 'https://ai.test/generate' },
    rateLimits: { ai: next, intent: next },
    requireNonEmptyBody: next,
    requireBodyObject: next,
    mapUpstreamError: () => ({ status: 500, payload: { error: 'test error' } }),
    getReportesForAi: async () => [{ id: 7, usuario: 'Player', motivo: 'Reporte', reporter: 'PRIVATE_IDENTITY' }],
  });
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body, headers = {}) => originalFetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.10', ...headers },
      body: JSON.stringify(body),
    });
    const chat = { messages: [{ role: 'user', content: 'Reportes de Player' }] };
    for (let i = 0; i < 10; i++) {
      const response = await post('/api/ia-chat', chat);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-ai-quota-remaining'), String(9 - i));
    }
    assert.equal((await post('/api/ia-chat', chat)).status, 429);
    assert.equal((await post('/api/ia-report-correlation', { usuario: 'Player' })).status, 429);
    assert.equal((await post('/api/ia-report-assist', { reason: 'Una descripción válida' })).status, 429);
    assert.equal(prompts.length, 10);
    assert.ok(prompts.every(prompt => !prompt.includes('PRIVATE_IDENTITY')));
    assert.equal((await post('/api/ia-chat', chat, { 'X-Test-Auth': 'valid' })).status, 200);
    assert.equal((await post('/api/ia-chat', chat, { 'X-Forwarded-For': '192.0.2.11' })).status, 200);

    for (let i = 0; i < 10; i++) {
      assert.equal((await post('/api/ia-intent', {})).status, 200);
    }
    assert.equal((await post('/api/ia-intent', {})).status, 429);
    assert.equal((await post('/api/ia-intent', {}, { 'X-Test-Auth': 'valid' })).status, 200);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise(resolve => server.close(resolve));
  }
});
