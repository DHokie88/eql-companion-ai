/** Privacy-safe specialist research adapters for EQ Oracle (task D).
 *
 * Contract (EQO, authoritative): researchEvidence(plan, net, signal). The plan is EQO's
 * ALREADY-SANITIZED public { query, entity? }; D builds no question allowlists and never
 * sees a raw question. The ONLY network surface is the injected `net`: D composes URLs
 * from the approved-source constants in sources.ts and nothing else, so no blocked domain
 * (Reddit, Ownedcore, Discord, EQ2) can ever be reached from this module.
 *
 * Evidence kinds: D emits 'client' (wiki knowledge, loot report shares), 'web' (approved
 * specialist pages), 'notes' (forum discussion) and 'history' (official patch/news).
 * 'character' is reserved for EQO's own character context and is never emitted here.
 *
 * Honesty: a record exists only when a source STATED something D extracted. No echoes of
 * the question, no invented fallbacks, no raw HTML, no citation numbers. IDs are stable
 * hashes of (kind, url, title); dates are ISO when a source stated one.
 *
 * This module is Electron-free by design so the node test suite can drive it; EQO's
 * integration seam owns wiring and failure logging.
 */

export type EvidenceKind = 'character' | 'client' | 'history' | 'web' | 'notes'

/** One plain evidence record. The shape is shared; nothing here imports another contract. */
export interface ResearchEvidence {
  kind: EvidenceKind
  title: string
  text: string
  attribution: string
  /** ISO date (yyyy-mm-dd) when the source stated one, else null. */
  date: string | null
  /** Absolute https URL of the page the text came from, else null. */
  url: string | null
  /** Stable id: research-<kind>-<hash of kind|url|title>. Unique per kind by construction. */
  id: string
}

/** EQO's sanitized public plan. `query` is the sanitized question; `entity` an optional named thing. */
export interface ResearchPlan {
  query: string
  entity?: string
}

/** The injected network boundary. EQO (H) owns transport, pacing, etiquette and the
 *  eqlmetadata POST; D only ever calls these two functions, never the platform client. */
export interface ResearchNet {
  get: (url: string, signal: AbortSignal) => Promise<{ url: string; text: string }>
  metadata?: (title: string, signal: AbortSignal) => Promise<string>
}

// ---- bounds: every record and every run is capped, and a run with nothing useful is cheap ----
export const MAX_EVIDENCE_RECORDS = 24
export const MAX_EVIDENCE_TEXT = 1200
export const MAX_NET_CALLS = 14
export const MAX_DROPS_LISTED = 10
export const MAX_SEARCH_HITS = 5
export const MAX_LISTED_ROWS = 8
export const MAX_TERM_LENGTH = 80
export const MAX_TERMS = 8