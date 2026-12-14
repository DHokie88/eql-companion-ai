import { test } from 'node:test'
import assert from 'node:assert/strict'
import { questPinsBackupIfNeeded } from '../src/shared/questPinsBackup'
import type { QuestPins } from '../src/shared/questPins'

test('reconciliation saves the old hand ticks only if any were lost, once per build', () => {
  const before: QuestPins = [{ page: 'A', pinnedAt: 1, ticks: [1, 2] }]
  const after: QuestPins = [{ page: 'A', pinnedAt: 1, ticks: [2] }]
  const saved = questPinsBackupIfNeeded(undefined, '0.34.0', before, after)
  assert.deepEqual(saved, { '0.34.0': before })
  assert.equal(questPinsBackupIfNeeded(saved, '0.34.0', after, []), saved)
  assert.equal(questPinsBackupIfNeeded(undefined, '0.34.0', before, before), undefined)
  assert.deepEqual(questPinsBackupIfNeeded(saved, '0.35.0', after, []), {
    '0.34.0': before, '0.35.0': after
  })
})
