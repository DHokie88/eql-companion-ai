/**
 * The Ask-data workspace: scoped, local, durable notes plus a disposable bounded cache.
 *
 * ONE root per (userData, scope): the scope is a SHA-256 of its string, so scopes cannot
 * cross-read and no scope text ever reaches the filesystem. Inside it, TWO separate stores:
 * `notes/*.md` + workspace.sqlite (DURABLE — rebuild() re-derives the index from the files) and
 * cache.sqlite (DISPOSABLE — deleting it costs freshness only). Databases open on demand and
 * migrate on first open; read paths never create anything. save() returns the record id, the one
 * join key between a saved note and the records search() reports.
 */
import { join } from 'node:path'
import { CacheStore } from './cache'
import { CACHE_SCHEMA, WORKSPACE_SCHEMA, WorkspaceDatabase } from './db'
import { NotesStore } from './notes'
import { ensureDirectory, guardScope, scopeDirectory } from './paths'
import { rankRecords } from './search'
import { WORKSPACE_KINDS, type WorkspaceKind, type WorkspaceRecord } from './records'

export { WORKSPACE_KINDS }
export type { WorkspaceKind, WorkspaceRecord }

const TITLE_MAX = 500
const TEXT_MAX = 2_000_000

export interface OracleWorkspace {
  initialize(): void
  /** Writes one durable markdown note (unique, never overwriting) and returns its record id. */
  save(title: string, text: string): Promise<string>
  /** Ranked plain records over notes AND cached rows. Full text; limit is internal. */
  search(question: string): Promise<WorkspaceRecord[]>
  /** Stores a refresh result. Empty rows never clobber; malformed rows are refused. */
  putCache(key: string, rows: WorkspaceRecord[]): Promise<void>
  getCache(key: string): Promise<WorkspaceRecord[]>
  /** Re-derives the note index from disk. Never touches the cache. */
  rebuild(): Promise<void>
  /** Closes both databases; the object reopens on demand (restart-safe). */
  close(): void
}

// The core is synchronous (node:sqlite); this bridges it to the promised API so a validation
// failure is a REJECTION, never a synchronous throw across an await boundary.

export function createWorkspace(userData: string, scope?: string): OracleWorkspace {
  const scopeDir = scopeDirectory(userData, scope)
  const notesDir = join(scopeDir, 'notes')
  const workspaceDb = new WorkspaceDatabase(join(scopeDir, 'workspace.sqlite'), WORKSPACE_SCHEMA)
  const cacheDb = new WorkspaceDatabase(join(scopeDir, 'cache.sqlite'), CACHE_SCHEMA)
  const notes = new NotesStore(workspaceDb, notesDir)
  const cache = new CacheStore(cacheDb)
  function later<T>(work: () => T): Promise<T> {
    return Promise.resolve().then(() => { guardScope(scopeDir); return work() })
  }
  return {
    initialize() {
      guardScope(scopeDir)
      ensureDirectory(notesDir)
      workspaceDb.open()
      cacheDb.open()
    },
    save(title, text) {
      return later(() => {
        assertSaveInput(title, text)
        return notes.save(title, text).id
      })
    },
    search(question) {
      return later(() => {
        const documents = workspaceDb.openIfExists() === undefined ? [] : notes.records()
        const cached = cacheDb.openIfExists() === undefined ? [] : cache.allRecords()
        return rankRecords([...documents, ...cached], question)
      })
    },
    putCache(key, rows) {
      return later(() => { cache.put(key, rows) })
    },
    getCache(key) {
      return later(() => cache.get(key))
    },
    rebuild() {
      return later(() => { notes.rebuild() })
    },
    close() {
      workspaceDb.close()
      cacheDb.close()
    }
  }
}

function assertSaveInput(title: string, text: string): void {
  if (typeof title !== 'string') throw new TypeError('Note title must be a string')
  if (typeof text !== 'string') throw new TypeError('Note text must be a string')
  if (title.length > TITLE_MAX) throw new RangeError('Note title is too long')
  if (text.length > TEXT_MAX) throw new RangeError('Note text is too long')
}