/**
 * The assistant model list: every saved local model (name + where it lives + what to call), which
 * one is active, and the one-time migration from the old single 'oracle-connection' store. The
 * Oracle tab's picker chooses the active model; the Settings "Assistant" section manages the list;
 * everything else keeps asking connection.ts for "the active connection" and never learns this
 * exists. Stored outside the repo (electron-store, userData), the same pattern as the conversations.
 */
import { randomUUID } from 'node:crypto'
import Store from 'electron-store'
import { DEFAULT_ORACLE_CONNECTION, migrateOracleConnection, type OracleConnection } from '../../shared/oracle'
import {
  MAX_ORACLE_MODELS, listAfterDelete, oracleModelId, oracleModelInput, resolveActiveModel, seedModelsFromLegacy,
  type OracleModelConfig, type OracleModelList, type OracleModelTestResult
} from '../../shared/oracleModels'
import { requestLocalModel } from './provider'

// An explicit generic, not inference from `defaults`: an empty-array literal would otherwise infer
// `never[]` and the store would not be assignable to its own type.
interface ModelsShape { models: OracleModelConfig[]; activeId: string | null; seededFromLegacy: boolean }
let store: Store<ModelsShape> | undefined
let migrated = false
function modelsStore(): Store<ModelsShape> {
  return store ??= new Store<ModelsShape>({ name: 'oracle-models', defaults: { models: [], activeId: null, seededFromLegacy: false } })
}

/**
 * The pre-picker single connection, if this install has one. Unreadable legacy data is ignored
 * rather than blocking the list: the defaults (or a freshly added model) are the sane answer to an
 * old file that no longer parses. A stored former-default model name is upgraded on the way in.
 */
function legacyConnection(): OracleConnection | null {
  try {
    const legacy = new Store<{ connection?: unknown }>({ name: 'oracle-connection', defaults: {} })
    const raw = legacy.get('connection')
    return raw === undefined || raw === null ? null : migrateOracleConnection(raw)
  } catch { return null }
}

/**
 * The one-time legacy seeding, marked consumed IN THE STORE (critic, 2026-12-17): the flag is set
 * before the list is inspected, so deleting every model in Settings deletes them for good - a
 * restart must never re-seed the legacy connection over a deliberate delete-all. The per-process
 * flag only avoids re-reading the stores on every call; this one is the durable half.
 */
function ensureMigrated(): void {
  if (migrated) return
  migrated = true
  const s = modelsStore()
  if (s.get('seededFromLegacy')) return
  s.set('seededFromLegacy', true)
  if ((s.get('models') ?? []).length > 0) return
  const legacy = legacyConnection()
  if (!legacy) return
  const seeded = seedModelsFromLegacy(legacy, randomUUID())
  s.set('models', seeded.models)
  s.set('activeId', seeded.activeId)
}

function current(): OracleModelList {
  ensureMigrated()
  const s = modelsStore()
  return { models: s.get('models') ?? [], activeId: s.get('activeId') ?? null }
}

/** The active model as a plain connection - the ONE answer the ask and chat handlers consume. */
export function activeConnection(): OracleConnection {
  const { models, activeId } = current()
  const active = resolveActiveModel(models, activeId)
  return active ? { host: active.host, address: active.address, model: active.model } : DEFAULT_ORACLE_CONNECTION
}

export function listModels(): OracleModelList {
  return current()
}

/**
 * Add (no id) or update (id present) one model, and return the whole list so no card has to guess
 * its own next state. The first saved model becomes active when nothing valid is active yet.
 */
export function saveModel(input: unknown): OracleModelList {
  ensureMigrated()
  const form = oracleModelInput(input)
  const s = modelsStore()
  const models = [...(s.get('models') ?? [])]
  if (form.id) {
    const i = models.findIndex(m => m.id === form.id)
    if (i < 0) throw new Error('That model is no longer in your list.')
    models[i] = { ...models[i], label: form.label, host: form.host, address: form.address, model: form.model }
  } else {
    if (models.length >= MAX_ORACLE_MODELS) throw new Error(`You can save up to ${MAX_ORACLE_MODELS} models.`)
    models.push({ id: randomUUID(), label: form.label, host: form.host, address: form.address, model: form.model })
  }
  s.set('models', models)
  const activeId = s.get('activeId') ?? null
  if (!models.some(m => m.id === activeId)) s.set('activeId', models[0].id)
  return current()
}

/** Delete one model; deleting the active one re-points to the first survivor (shared list math). */
export function deleteModel(input: unknown): OracleModelList {
  ensureMigrated()
  const id = oracleModelId(input)
  const s = modelsStore()
  const before = s.get('models') ?? []
  const next = listAfterDelete(before, s.get('activeId') ?? null, id)
  if (next.models.length === before.length) throw new Error('That model is no longer in your list.')
  s.set('models', next.models)
  s.set('activeId', next.activeId)
  return current()
}

/** Point the picker at one saved model. */
export function setActiveModel(input: unknown): OracleModelList {
  ensureMigrated()
  const id = oracleModelId(input)
  const s = modelsStore()
  if (!(s.get('models') ?? []).some(m => m.id === id)) throw new Error('That model is no longer in your list.')
  s.set('activeId', id)
  return current()
}

/**
 * Probe one saved model the way the old Test connection did: ask the computer for its model list
 * and check this one is loaded. An unreachable computer is a result, not a thrown error - the
 * message says so, the way every test surface here has.
 */
export async function testModel(input: unknown): Promise<OracleModelTestResult> {
  ensureMigrated()
  const id = oracleModelId(input)
  const model = (modelsStore().get('models') ?? []).find(m => m.id === id)
  if (!model) throw new Error('That model is no longer in your list.')
  try {
    const response = await requestLocalModel({ host: model.host, address: model.address, model: model.model }, { probe: true }) as { data?: { id: string }[] }
    const available = response.data?.some(m => m.id === model.model) ?? false
    return { available, message: available ? `${model.model} is ready on ${model.host}.` : `The computer responded, but ${model.model} is not loaded.` }
  } catch (error) {
    return { available: false, message: error instanceof Error ? error.message : 'Could not reach the local model.' }
  }
}
