/**
 * One lazily-opened SQLite file with an append-only migration chain (PRAGMA user_version, the
 * house pattern from spellLibrary). MIGRATIONS RUN WHEN THE FILE IS FIRST OPENED — on demand,
 * never at app start — and a file newer than this build is refused, never downgraded.
 */
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { ensureDirectory } from './paths'

interface Migration { version: number; apply: (db: DatabaseSync) => void }

export const WORKSPACE_SCHEMA: Migration[] = [{
  version: 1,
  apply: db => db.exec(`CREATE TABLE documents (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL,
    attribution TEXT NOT NULL, date TEXT, url TEXT, path TEXT NOT NULL, created_ms INTEGER NOT NULL
  )`)
}]

export const CACHE_SCHEMA: Migration[] = [{
  version: 1,
  apply: db => db.exec(`CREATE TABLE cache (
    key TEXT PRIMARY KEY, rows TEXT NOT NULL, bytes INTEGER NOT NULL, stored_ms INTEGER NOT NULL
  )`)
}]

export class WorkspaceDatabase {
  private db: DatabaseSync | undefined
  private statements = new Map<string, StatementSync>()
  constructor(private readonly path: string, private readonly schema: Migration[]) {}

  private get currentVersion(): number { return this.schema.at(-1)?.version ?? 0 }

  /** Opens (creating the file) and migrates. Every write path and rebuild goes through here. */
  open(): DatabaseSync {
    this.db ??= this.connect()
    return this.db
  }

  /** Read paths use this: a file that was never written is simply absent, never created. */
  openIfExists(): DatabaseSync | undefined {
    if (this.db === undefined && existsSync(this.path)) this.db = this.connect()
    return this.db
  }

  private connect(): DatabaseSync {
    ensureDirectory(dirname(this.path))
    const db = new DatabaseSync(this.path)
    try {
      db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
      this.migrate(db)
      return db
    } catch (err) { db.close(); throw err }
  }

  private migrate(db: DatabaseSync): void {
    const row = db.prepare('PRAGMA user_version').get() as unknown as { user_version?: number } | undefined
    const version = row?.user_version ?? 0
    if (version > this.currentVersion) throw new Error('Workspace database is newer than this build of Oracle')
    for (const step of this.schema) {
      if (step.version <= version) continue
      db.exec('BEGIN')
      try {
        step.apply(db)
        db.exec(`PRAGMA user_version=${step.version}`)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }

  statement(sql: string): StatementSync {
    let statement = this.statements.get(sql)
    if (statement === undefined) {
      statement = this.open().prepare(sql)
      this.statements.set(sql, statement)
    }
    return statement
  }

  transaction<T>(run: () => T): T {
    const db = this.open()
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = run()
      db.exec('COMMIT')
      return value
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }

  close(): void {
    this.statements.clear()
    this.db?.close()
    this.db = undefined
  }
}