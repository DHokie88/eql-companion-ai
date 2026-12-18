/**
 * The Oracle model connection: where the active model lives and which name to call. Since the model
 * picker (phase 4, owner 2026-12-17) the LIST of saved models lives in oracle/models.ts - store
 * 'oracle-models', seeded once from the old single 'oracle-connection' store - while this module
 * stays the ONE import point the ask and chat handlers use. They ask for "the active connection"
 * and never learn a list exists; the picker and the Settings Assistant section reach models.ts
 * through ipc/oracleModels.ts instead.
 */
import type { OracleConnection } from '../../shared/oracle'
import { activeConnection } from './models'

/** The active model's connection: the stored choice while it still exists, else the first saved, never a guessed destination. */
export function connection(): OracleConnection | null {
  return activeConnection()
}
