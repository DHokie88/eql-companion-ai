/**
 * The model list's pure half (phase 4): form validation, id validation, active resolution, the
 * delete-and-repoint math, and the legacy seeding. The store, the migration and the probe are
 * main-side (electron-store) and covered by the e2e spec, the way every other store module is.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { listAfterDelete, oracleModelId, oracleModelInput, resolveActiveModel, seedModelsFromLegacy } from '../src/shared/oracleModels.ts'

const base = { label: 'Local qwen4', host: 'aw', address: '', model: 'qwen4' }

test('oracleModelInput accepts a complete form and trims the label', () => {
  assert.deepEqual(oracleModelInput({ ...base, label: '  Local qwen4  ' }), { label: 'Local qwen4', host: 'aw', address: '', model: 'qwen4' })
})
test('oracleModelInput keeps a well-formed id and rejects a malformed one', () => {
  assert.equal(oracleModelInput({ ...base, id: 'abc-123' }).id, 'abc-123')
  assert.throws(() => oracleModelInput({ ...base, id: 'bad id!' }), /Invalid model/)
})
test('oracleModelInput treats a null or empty id as "add"', () => {
  assert.equal(oracleModelInput({ ...base, id: null }).id, undefined)
  assert.equal(oracleModelInput({ ...base, id: '' }).id, undefined)
})
test('oracleModelInput requires a usable name', () => {
  assert.throws(() => oracleModelInput({ ...base, label: '   ' }), /Model name/)
  assert.throws(() => oracleModelInput({ ...base, label: 'x'.repeat(61) }), /Model name/)
  assert.throws(() => oracleModelInput({ ...base, label: 'bad\u0007name' }), /Model name/)
  assert.throws(() => oracleModelInput({ ...base, label: 42 }), /Give the model a name/)
})
test('oracleModelInput delegates host, address and model to the connection validator', () => {
  assert.throws(() => oracleModelInput({ ...base, host: 'not a host' }), /SSH host alias/)
  assert.throws(() => oracleModelInput({ ...base, model: '' }), /model name/i)
  assert.throws(() => oracleModelInput(null), /Enter a model/)
})
test('oracleModelId accepts only id-shaped strings', () => {
  assert.equal(oracleModelId('abc-123'), 'abc-123')
  assert.throws(() => oracleModelId('bad id!'), /Invalid model/)
  assert.throws(() => oracleModelId(''), /Invalid model/)
  assert.throws(() => oracleModelId(42), /Invalid model/)
})
test('resolveActiveModel prefers the stored choice and falls back to the first', () => {
  const models = [{ id: 'a', ...base }, { id: 'b', ...base }]
  assert.equal(resolveActiveModel(models, 'b')?.id, 'b')
  assert.equal(resolveActiveModel(models, 'gone')?.id, 'a')
  assert.equal(resolveActiveModel([], null), null)
})
test('listAfterDelete re-points active when the deleted model was active', () => {
  const models = [{ id: 'a', ...base }, { id: 'b', ...base }, { id: 'c', ...base }]
  assert.deepEqual(listAfterDelete(models, 'b', 'b'), { models: [models[0], models[2]], activeId: 'a' })
  assert.deepEqual(listAfterDelete(models, 'a', 'c'), { models: [models[0], models[1]], activeId: 'a' })
  assert.deepEqual(listAfterDelete([models[0]], 'a', 'a'), { models: [], activeId: null })
})
test('listAfterDelete on an unknown id leaves the list intact', () => {
  const models = [{ id: 'a', ...base }]
  assert.deepEqual(listAfterDelete(models, 'a', 'zzz'), { models, activeId: 'a' })
})
test('seedModelsFromLegacy carries the connection over as the first model', () => {
  assert.deepEqual(seedModelsFromLegacy({ host: 'aw', address: '10.0.0.9', model: 'qwen4' }, 'seed-1'), {
    models: [{ id: 'seed-1', label: 'qwen4', host: 'aw', address: '10.0.0.9', model: 'qwen4' }],
    activeId: 'seed-1'
  })
})
