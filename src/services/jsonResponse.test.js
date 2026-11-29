import assert from 'node:assert/strict';
import test from 'node:test';
import { readApiResponse } from './jsonResponse.js';
import { publicDataText } from '../../shared/publicDataText.js';

test('JSON parsing rejects HTML, empty, scalar and array responses without exposing syntax errors', async () => {
  for (const raw of ['<!DOCTYPE html><h1>Missing</h1>', '', 'null', '[]', '"ok"']) {
    await assert.rejects(readApiResponse(new Response(raw), 'No se pudo consultar.'), error => {
      assert.match(error.message, /^No se pudo consultar/);
      assert.doesNotMatch(error.message, /Unexpected token/);
      return true;
    });
  }
});

test('HTTP and application errors preserve useful messages while valid objects pass through', async () => {
  await assert.rejects(readApiResponse(Response.json({ error: 'Sesión expirada' }, { status: 401 }), 'Fallback'), /Sesión expirada/);
  await assert.rejects(readApiResponse(Response.json({ ok: false, message: 'Motivo obligatorio' }), 'Fallback'), /Motivo obligatorio/);
  await assert.rejects(readApiResponse(Response.json({ error: { internal: 'Do not stringify' } }, { status: 500 }), 'Fallback'), /Fallback/);
  assert.deepEqual(await readApiResponse(Response.json({ ok: true, items: [] }), 'Fallback'), { ok: true, items: [] });
});

test('cancellation during response parsing remains cancellation', async () => {
  const error = new DOMException('Cancelled', 'AbortError');
  await assert.rejects(readApiResponse({ json: async () => { throw error; } }, 'Fallback'), cause => cause === error);
});

test('rate-limited reports keep the HTTP status and the server retry time', async () => {
  const response = Response.json({ error: 'Has enviado demasiados reportes.', retryAfterSeconds: 900 }, { status: 429 });
  await assert.rejects(readApiResponse(response, 'Fallback'), error => {
    assert.equal(error.status, 429);
    assert.equal(error.retryAfterSeconds, 900);
    return true;
  });
});

test('public errors hide provider attribution without losing the failure or retry metadata', async () => {
  const response = Response.json({ error: 'No se pudo consultar Social Club.', retryAfterSeconds: 30 }, { status: 502 });
  await assert.rejects(readApiResponse(response, 'Fallback'), error => {
    assert.equal(error.message, 'No se pudo consultar servicio de datos.');
    assert.equal(error.status, 502);
    assert.equal(error.retryAfterSeconds, 30);
    return true;
  });
  await assert.rejects(readApiResponse(new Response('<h1>Offline</h1>', { status: 502 }), 'No se pudo consultar WordPress.'), error => {
    assert.match(error.message, /No se pudo consultar servicio de datos.*JSON válido.*HTTP 502/);
    return true;
  });
});

test('generated text hides attribution but keeps external links and official support references', () => {
  const link = 'https://socialclub.rockstargames.com/members/Player/';
  const text = `Datos de Social Club / sc-cache. [Social Club](${link}). Rockstar Support.`;
  assert.equal(publicDataText(text), `Datos de servicio de datos / servicio de datos. [servicio de datos](${link}). Rockstar Support.`);
  assert.equal(publicDataText('Archivo WordPress; estado de BattlEye.'), 'Archivo servicio de datos; estado de servicio de datos.');
  assert.equal(publicDataText(null), null);
});

test('successful API content from users is not rewritten', async () => {
  const payload = { ok: true, reason: 'Adjunté mi denuncia a Rockstar y mi perfil de Social Club.' };
  assert.deepEqual(await readApiResponse(Response.json(payload), 'Fallback'), payload);
});
