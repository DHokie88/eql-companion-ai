/**
 * The durable half: one markdown file per note under the scoped notes directory, indexed in
 * workspace.sqlite. A file is claimed with the exclusive-create flag (never overwriting, even
 * under a race), and the index row only lands after the file exists — a failed index write
 * removes the file it just wrote, so disk and index never disagree. rebuild() re-derives the
 * whole index from disk: regular .md files only, symlinks and malformed files skipped.
 */
import { randomUUID } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WorkspaceDatabase } from './db'
import { decodeNote, encodeNote } from './markdown'
import { ensureDirectory, slugify } from './paths'
import { isWorkspaceRecord, type WorkspaceKind, type WorkspaceRecord } from './records'

interface DocumentRow {
  id: string; kind: string; title: string; text: string
  attribution: string; date: string | null; url: string | null; path: string
}
interface NoteFile { record: WorkspaceRecord; path: string }

function readNote(path: string): string {
  const before = lstatSync(path)
  if (!before.isFile() || before.nlink !== 1) return ''
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  try {
    const stat = fstatSync(fd)
    if (stat.ino !== before.ino || stat.dev !== before.dev || stat.nlink !== 1 || stat.size > 1_048_576) return ''
    return readFileSync(fd, 'utf8')
  } finally { closeSync(fd) }
}

export class NotesStore {
  constructor(private readonly db: WorkspaceDatabase, private readonly notesDir: string) {}

  save(title: string, text: string): WorkspaceRecord {
    const record: WorkspaceRecord = {
      kind: 'notes', title, text, attribution: 'user',
      date: new Date().toISOString(), url: null, id: randomUUID()
    }
    ensureDirectory(this.notesDir)
    const path = this.writeExclusive(record)
    try {
      this.db.transaction(() => { this.upsert(record, path) })
    } catch (error) {
      rmSync(path, { force: true })
      throw error
    }
    return record
  }

  records(): WorkspaceRecord[] {
    const rows = this.db.statement('SELECT id, kind, title, text, attribution, date, url FROM documents').all()
    const out: WorkspaceRecord[] = []
    for (const row of rows) {
      const record = recordFromRow(row as unknown as DocumentRow)
      if (record !== null) out.push(record)
    }
    return out
  }

  rebuild(): void {
    ensureDirectory(this.notesDir)
    const found = this.scan()
    this.db.transaction(() => {
      this.db.statement('DELETE FROM documents').run()
      for (const file of found) this.upsert(file.record, file.path)
    })
  }

  /** Regular .md files only: a directory entry or a symlink is never a note, whatever it points at. */
  private scan(): NoteFile[] {
    const found: NoteFile[] = []
    for (const entry of readdirSync(this.notesDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue
      const path = join(this.notesDir, entry.name)
      let markdown: string
      try {
        markdown = readNote(path)
      } catch {
        continue // An unreadable file is skipped, never fatal to the whole rebuild.
      }
      const record = decodeNote(markdown)
      if (record !== null) found.push({ record, path })
    }
    return found
  }

  private writeExclusive(record: WorkspaceRecord): string {
    const stem = slugify(record.title)
    for (let attempt = 0; attempt < 64; attempt++) {
      const name = attempt === 0 ? `${stem}.md` : `${stem}-${attempt + 1}.md`
      const candidate = join(this.notesDir, name)
      if (writeOnce(candidate, record)) return candidate
    }
    const fallback = join(this.notesDir, `${stem}-${randomUUID().slice(0, 8)}.md`)
    if (!writeOnce(fallback, record)) throw new Error('Could not claim a unique note file name')
    return fallback
  }

  private upsert(record: WorkspaceRecord, path: string): void {
    this.db.statement(`INSERT INTO documents (id, kind, title, text, attribution, date, url, path, created_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, title=excluded.title, text=excluded.text,
        attribution=excluded.attribution, date=excluded.date, url=excluded.url, path=excluded.path`)
      .run(record.id, record.kind, record.title, record.text, record.attribution, record.date, record.url, path, Date.now())
  }
}

function writeOnce(path: string, record: WorkspaceRecord): boolean {
  try {
    writeFileSync(path, encodeNote(record), { flag: 'wx' })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  }
}

function recordFromRow(row: DocumentRow): WorkspaceRecord | null {
  const candidate: WorkspaceRecord = {
    kind: row.kind as WorkspaceKind, title: row.title, text: row.text,
    attribution: row.attribution, date: row.date, url: row.url, id: row.id
  }
  return isWorkspaceRecord(candidate) ? candidate : null
}