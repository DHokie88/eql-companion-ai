// Provenance constants for the upstream offline snapshot. Every value here was
// VERIFIED against the pinned commit through the GitHub API on 2026-12-17:
//   GET /repos/ArtSabintsev/everquest-legends-mcp/commits/3d62949...
//   -> "chore(release): 1.13.6", author date 2026-11-14T23:06:11Z
// A date here must be a verified snapshot fact or null - never a live clock.

export const UPSTREAM = {
  author: 'ArtSabintsev',
  repo: 'everquest-legends-mcp',
  version: '1.13.6',
  commit: '3d6294942c89a5ff80f5e5d7088086440a9d2374',
  /** ISO date of the pinned release commit (GitHub API, verified). */
  snapshotIsoDate: '2026-11-14T23:06:11Z',
  /** Repo root; verified reachable (HTTP 200) at verification time. */
  url: 'https://github.com/ArtSabintsev/everquest-legends-mcp',
} as const

export const ATTRIBUTION =
  'ArtSabintsev everquest-legends-mcp v1.13.6 ' +
  '(3d6294942c89a5ff80f5e5d7088086440a9d2374) - ' +
  'upstream offline snapshot, not live game data'

/** Hard ceiling on record text; upstream payloads can carry full spell lists. */
export const MAX_TEXT_CHARS = 4000

export const TRUNCATION_MARKER = ' ... [truncated]'

export function truncateText(text: string): string {
  if (text.length <= MAX_TEXT_CHARS) return text
  const keep = MAX_TEXT_CHARS - TRUNCATION_MARKER.length
  return `${text.slice(0, keep)}${TRUNCATION_MARKER}`
}