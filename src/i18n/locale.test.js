import assert from 'node:assert/strict';
import test from 'node:test';
import { messages } from './messages.js';
import { resolveLanguage, translate } from './locale.js';

test('prefers a saved language, then browser preferences, and defaults to English', () => {
  assert.equal(resolveLanguage('es', ['en-US']), 'es');
  assert.equal(resolveLanguage('invalid', ['fr-FR', 'es-AR']), 'es');
  assert.equal(resolveLanguage(null, ['EN-us']), 'en');
  assert.equal(resolveLanguage(null, ['fr']), 'en');
});

test('catalogs contain the same keys and interpolate without modifying user text', () => {
  assert.deepEqual(Object.keys(messages.en).sort(), Object.keys(messages.es).sort());
  for (const key of Object.keys(messages.es)) {
    const parameters = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    assert.deepEqual(parameters(messages.en[key]), parameters(messages.es[key]), key);
  }
  const name = '<Player & Co>';
  assert.equal(translate('en', 'search.otherNames', { names: name }), `Other names: ${name}`);
  assert.equal(translate('es', 'search.more', { shown: 3, total: 8 }), 'Mostrar más coincidencias (3 de 8)');
  assert.throws(() => translate('en', 'missing'), /Missing translation/);
  assert.throws(() => translate('en', 'search.more', { shown: 3 }), /Missing translation parameter/);
});
