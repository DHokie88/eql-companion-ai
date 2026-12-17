import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

/**
 * NO TWO SOURCE FILES MAY DIFFER ONLY BY CASE. The owner's Windows machine is a live build target
 * and NTFS is case-insensitive: on 2026-12-17 the thread tracker shipped as `ThreadTracker.tsx`
 * beside its math module `threadTracker.ts`, and there rollup resolved `./ThreadTracker` to the
 * MATH file (it probes .ts before .tsx, and NTFS matched case-insensitively), failing the Windows
 * build with "ThreadTracker is not exported" while the case-sensitive Linux build stayed green.
 * This scan is the permanent guard - the same shape as the copyNoEmDash AST rule: a repo law that
 * a test enforces instead of a comment begging.
 */
test('no two files under src/ differ only by case (Windows builds resolve them to one file)', () => {
  const byLower = new Map<string, string[]>()
  for (const file of walk('src')) {
    const key = file.toLowerCase()
    byLower.set(key, [...(byLower.get(key) ?? []), file])
  }
  const collisions = [...byLower.values()].filter(group => group.length > 1)
  assert.deepEqual(collisions, [], `case-colliding file pairs found: ${collisions.flat().join(', ')}`)
})
