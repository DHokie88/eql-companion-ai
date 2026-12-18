// identity.ts — the verified active identity and the ONE ownership comparison (rework item 1).
//
// A dump is attributable to the current character only when its file name states BOTH the
// character name AND the server, and both equal the verified active identity. The app's
// active-character resolver (log/config resolveActiveCharacter) is the only identity source;
// it can answer with a not-a-name fallback ('Unknown'/'unknown') when an override points at a
// file that is not a character log — that is a statement of NOT knowing, and is refused here.
// Without a verified identity the lane returns NO character-specific results, so this module
// is the whole gate and is pure: no fs, no store, testable on its own.

import type { CharacterRef } from '../../../shared/types'
import type { ActiveIdentity } from './types'

/** The resolver's not-a-name fallback pair, from the EQ_LOG_PATH override arm. */
const FALLBACK_NAME = 'Unknown'
const FALLBACK_SERVER = 'unknown'

/** The verified identity, or null: empty halves and the fallback pair are not identities. */
export function verifiedIdentity(ref: CharacterRef | null): ActiveIdentity | null {
  if (ref === null) return null
  const name = ref.name.trim()
  const server = ref.server.trim()
  if (name === '' || server === '') return null
  if (name === FALLBACK_NAME && server === FALLBACK_SERVER) return null
  return { name, server }
}

/** The exact owner token a dump file name must carry: `<name>_<server>`, lowercased. */
export function ownerToken(identity: ActiveIdentity): string {
  return `${identity.name}_${identity.server}`.toLowerCase()
}

/**
 * Case-insensitive exact comparison — the ownership bar. The registry matches dump names
 * case-insensitively (Windows file names are), so this lane does too; a prefix or a fuzzy match
 * is never ownership.
 */
export function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * One file name owner's verdict against a verified identity: 'owned' when the owner token is
 * the exact `<name>_<server>`, 'legacy' when it states the name but no server (the serverless
 * form the registry keeps for discovery — unattributable here), 'foreign' otherwise.
 * Case-insensitive at every rung (Windows file names are), never a prefix.
 */
export type OwnerVerdict = 'owned' | 'legacy' | 'foreign'

export function ownerVerdict(owner: string, identity: ActiveIdentity): OwnerVerdict {
  const lower = owner.toLowerCase()
  if (lower === ownerToken(identity)) return 'owned'
  if (sameName(lower, identity.name)) return 'legacy'
  return 'foreign'
}