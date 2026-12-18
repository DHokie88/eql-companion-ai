// sourceFs.ts — the REAL fs hooks for source listing. Isolated here so index.ts stays a
// wiring file and tests can inject their own SourceFs without importing this.

import { readdir, realpath } from 'node:fs/promises'
import type { DirEntry, SourceFs } from './sources'

export const realSourceFs: SourceFs = {
  async listDir(path: string): Promise<DirEntry[] | null> {
    try {
      const entries = await readdir(path, { withFileTypes: true })
      return entries.map((entry): DirEntry => ({
        name: entry.name,
        isFile: entry.isFile(),
        isSymlink: entry.isSymbolicLink(),
        isDirectory: entry.isDirectory()
      }))
    } catch {
      // An unreadable directory is "no sources", never a crash (the Settings pane reports
      // the filesystem error separately, through readLogsDir).
      return null
    }
  },
  async realpath(path: string): Promise<string> {
    return await realpath(path)
  }
}