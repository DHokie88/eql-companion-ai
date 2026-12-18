/**
 * Paths are derived, never supplied: the scope is a HASH of its string (so a traversal-shaped
 * scope is just another hash and no scope string ever reaches the filesystem), and a note's file
 * name is derived from its title through the slug — the only title fragment that touches disk.
 */
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

// Domain separation: an explicit scope string can never hash onto the installation-default bucket,
// because the default hashes a sentinel no `s:`-prefixed scope can produce.
const HASH_DOMAIN = 'eqo-oracle-workspace-v1|'

export function scopeDirectory(userData: string, scope?: string): string {
  const material = scope === undefined ? `${HASH_DOMAIN}installation` : `${HASH_DOMAIN}s:${scope}`
  const digest = createHash('sha256').update(material).digest('hex').slice(0, 32)
  return join(resolve(userData), 'oracle', 'scopes', digest)
}

/** Reject links before creation too: recursive mkdir must not write through a junction. */
export function guardScope(dir: string): void {
  for (const folder of [dirname(dirname(dir)), dirname(dir), dir, join(dir, 'notes')]) {
    const st = lstatSync(folder, { throwIfNoEntry: false })
    if (st && !st.isDirectory()) throw new Error('Unsafe Oracle storage directory.')
  }
  for (const db of ['workspace.sqlite', 'cache.sqlite']) {
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const st = lstatSync(join(dir, db + suffix), { throwIfNoEntry: false })
      if (st && (!st.isFile() || st.nlink !== 1)) throw new Error('Unsafe Oracle database.')
    }
  }
}

export function ensureDirectory(path: string): string {
  mkdirSync(path, { recursive: true })
  return path
}

/** Title -> safe filename stem. Slashes, dots, NULs and non-ASCII cannot survive this. */
export function slugify(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return slug === '' ? 'note' : slug
}