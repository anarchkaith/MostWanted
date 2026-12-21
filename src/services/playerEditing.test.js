import assert from 'node:assert/strict';
import test from 'node:test';
import { playerInsightsChanges } from './playerEditing.js';

const original = { manualAliases: ['Alias'], activeCrew: '', manualName: '', manualCrew: '' };
const values = { aliases: ['Alias'], activeCrew: '', manualName: 'depressedbanzaii', manualCrew: 'humo patriotico23' };

test('saving a corrected identity does not overwrite unchanged aliases or crew status', () => {
  assert.deepEqual(playerInsightsChanges({ original, ...values }), {
    manualName: 'depressedbanzaii', manualCrew: 'humo patriotico23',
  });
  assert.deepEqual(playerInsightsChanges({ original, ...values, manualName: '', manualCrew: '' }), {});
});

test('explicit removals are sent only for known fields', () => {
  assert.deepEqual(playerInsightsChanges({
    original: { ...original, manualName: 'Old', manualCrew: 'Old crew' },
    ...values, aliases: [], manualName: '', manualCrew: '',
  }), { aliases: [], manualName: '', manualCrew: '' });
  assert.deepEqual(playerInsightsChanges({
    original: null, aliases: [], activeCrew: '', manualName: ' Player ', manualCrew: '',
  }), { manualName: 'Player' });
});

test('replacing or removing the manual crew does not change the historical crew', () => {
  for (const manualCrew of ['humo patriotico23', '']) {
    assert.deepEqual(playerInsightsChanges({
      original: { ...original, activeCrew: 'Historical Crew', manualCrew: 'Old Crew' },
      aliases: ['Alias'], activeCrew: 'Historical Crew', manualName: '', manualCrew,
    }), { manualCrew });
  }
});
