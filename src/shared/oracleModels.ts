/**
 * The assistant's model list: the saved local models Ask EQ Oracle can answer through, which one is
 * active, and the channels + validators + pure list math for managing them (phase 4, owner
 * 2026-12-17 - "Global assistant connection should be simplified to a more model picker option").
 *
 * Pure types and functions ONLY: the store, the one-time migration from the old single-connection
 * store and the probe all live main-side (oracle/models.ts), so this file stays bundle-safe for the
 * renderer and unit-testable without electron (tests/oracleModels.test.mts).
 */
import { oracleConnection, type OracleConnection } from './oracle'

export const ORACLE_MODELS_IPC = {
  list: 'oracle:models:list',
  save: 'oracle:models:save',
  delete: 'oracle:models:delete',
  setActive: 'oracle:models:setActive',
  test: 'oracle:models:test'
} as const

/** One saved model: a display name, where it lives, and what to call. */
export interface OracleModelConfig extends OracleConnection {
  id: string
  /** Shows in the picker. 1-60 characters. */
  label: string
}
export interface OracleModelList {
  models: OracleModelConfig[]
  activeId: string | null
}
export interface OracleModelTestResult { available: boolean; message: string }
/** The Settings card's form: no id = add, an id = update that row. */
export interface OracleModelForm extends OracleConnection { id?: string; label: string }

// Never discard an unrecognized route field and then interpret what remains as SSH.
const modelFields = new Set(['id', 'label', 'host', 'address', 'model', 'loopbackPort'])

function checkModelFields(input: object): void {
  if (Object.keys(input).some(key => !modelFields.has(key))) throw new Error('Unsupported model connection.')
}

/** Saved routes must already be canonical. Only the edit form may have stale hidden SSH fields. */
export function oracleModelConnection(input: unknown): OracleConnection {
  const checked = oracleConnection(input)
  const raw = input as OracleConnection
  checkModelFields(raw)
  if (raw.host !== checked.host || raw.address !== checked.address) {
    throw new Error('Check the model connection in Preferences under Assistant models.')
  }
  return checked
}

/**
 * Personal-safe is an explicit on-device selection, not a blanket network permission: the
 * validator requires host 127.0.0.1, a loopback port and no address override. An SSH alias or
 * address pointing at loopback is still SSH. Check the exact snapshot before sending personal
 * evidence. A local proxy or evidence reader may still need its own access rules.
 */
export function isPersonalSafeModel(input: unknown): input is OracleConnection & { loopbackPort: number } {
  try {
    return oracleModelConnection(input).loopbackPort !== undefined
  } catch { return false }
}

/** A sane ceiling on the list; the picker is a short dropdown, not an inventory. */
export const MAX_ORACLE_MODELS = 12

function hasControlChar(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) { const c = text.charCodeAt(i); if (c < 0x20 || c === 0x7f) return true }
  return false
}

/**
 * The optional id of a submitted form: absent, null or empty means "add"; a present but malformed
 * id is an error. Split out of oracleModelInput to keep it well under the complexity ceiling.
 */
function optionalId(o: Record<string, unknown>): string | undefined {
  if (o.id === undefined || o.id === null || o.id === '') return undefined
  if (typeof o.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(o.id)) throw new Error('Invalid model')
  return o.id
}

/**
 * Validate one submitted model form. host/address/model reuse the connection validator (the same
 * rules the old single-connection form enforced, messages included); the label is the new piece.
 */
export function oracleModelInput(input: unknown): OracleModelForm {
  if (!input || typeof input !== 'object') throw new Error('Enter a model')
  const o = input as Record<string, unknown>
  checkModelFields(o)
  const conn = oracleConnection(o)
  const id = optionalId(o)
  if (typeof o.label !== 'string') throw new Error('Give the model a name')
  const label = o.label.trim()
  if (!label || label.length > 60 || hasControlChar(label)) throw new Error('Model name: 1 to 60 characters')
  return { ...(id === undefined ? {} : { id }), label, ...conn }
}

/** Validate a bare model id (the delete / setActive / test arguments). */
export function oracleModelId(input: unknown): string {
  if (typeof input !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(input)) throw new Error('Invalid model')
  return input
}

/** The active model: the stored choice while it still exists, else the first saved, else nothing. */
export function resolveActiveModel(models: OracleModelConfig[], activeId: string | null): OracleModelConfig | null {
  if (models.length === 0) return null
  return models.find(m => m.id === activeId) ?? models[0]
}

/**
 * The list after deleting one model. Deleting the active one re-points to the first survivor;
 * deleting the last model empties the list and clears activeId. An unknown id leaves the length
 * unchanged, which is how main tells "deleted" from "not there".
 */
export function listAfterDelete(models: OracleModelConfig[], activeId: string | null, id: string): OracleModelList {
  const next = models.filter(m => m.id !== id)
  if (next.length === 0) return { models: next, activeId: null }
  return { models: next, activeId: next.some(m => m.id === activeId) ? activeId : next[0].id }
}

/**
 * Seed the first model from the legacy single-connection store (a pre-picker install). The id is
 * passed in so this stays free of node imports; the label starts as the model name and the owner
 * can rename it in Settings.
 */
export function seedModelsFromLegacy(legacy: OracleConnection, id: string): OracleModelList {
  return { models: [{ id, label: legacy.model, ...legacy }], activeId: id }
}
