// Question -> sanitized term extraction. THE LAW: a raw user question or a
// secret-like token NEVER becomes a tool arg; only short filtered entity/search
// terms do. URLs and emails are stripped before tokenizing; long tokens,
// hex-ish runs and '='-bearing tokens are treated as secret material.

import { CLASS_VOCAB, DOMAIN_WORDS, RACE_VOCAB, STOP_WORDS } from './vocabulary'
import type { ClassEntity, RaceEntity } from './vocabulary'

const URL_RE = /https?:\/\/\S+/gi
const EMAIL_RE = /\S+@\S+/g
// A slash token is a COMMAND only at a word boundary: ' /who' counts, the '/pve'
// in 'pvp/pve' does not (lookbehind refuses a leading alnum).
const TOKEN_RE = /(?<![a-z0-9])\/[a-z][a-z0-9-]*|[a-z0-9][a-z0-9'-]*[a-z0-9]|[a-z0-9]/g

/** Lowercase, URLs/emails removed, words and /slash-commands as tokens. */
export function tokenize(question: string): string[] {
  const stripped = question.toLowerCase().replace(URL_RE, ' ').replace(EMAIL_RE, ' ')
  return stripped.match(TOKEN_RE) ?? []
}

/** Collapse to alphanumerics so 'Shadow Knight', 'shadow-knight' and 'SHD' unify. */
export function entityKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Secret material: long runs, hex-ish ids, URLs, key=value shapes. */
export function isSecretLike(token: string): boolean {
  if (token.length > 20) return true
  if (token.includes('://') || token.includes('=')) return true
  return /^[0-9a-f]{12,}$/i.test(token)
}

export interface SanitizedTerms {
  terms: string[]
  query: string
}

const MAX_QUERY_TERMS = 12

/**
 * Filter tokens down to query material: drop glue, domain words, secret-like
 * tokens and duplicates; bound the result by maxLen (the upstream arg cap).
 */
export function sanitizeTerms(tokens: readonly string[], maxLen: number): SanitizedTerms {
  const terms: string[] = []
  let length = 0
  for (const token of tokens) {
    if (token.startsWith('/')) continue
    const key = entityKey(token)
    if (key.length === 0) continue
    if (STOP_WORDS.has(token) || STOP_WORDS.has(key)) continue
    if (DOMAIN_WORDS.has(token) || DOMAIN_WORDS.has(key)) continue
    if (isSecretLike(token)) continue
    if (terms.includes(token)) continue
    if (terms.length >= MAX_QUERY_TERMS) break
    if (length + token.length + 1 > maxLen) break
    terms.push(token)
    length += token.length + 1
  }
  return { terms, query: terms.join(' ') }
}

function buildClassIndex(): Map<string, ClassEntity> {
  const index = new Map<string, ClassEntity>()
  for (const entry of CLASS_VOCAB) {
    index.set(entityKey(entry.name), entry)
    index.set(entityKey(entry.abbrev), entry)
    index.set(entityKey(entry.id), entry)
  }
  return index
}

function buildRaceIndex(): Map<string, RaceEntity> {
  const index = new Map<string, RaceEntity>()
  for (const entry of RACE_VOCAB) index.set(entityKey(entry.name), entry)
  return index
}

const CLASS_INDEX = buildClassIndex()
const RACE_INDEX = buildRaceIndex()

function detectIn<T>(tokens: readonly string[], index: Map<string, T>): T[] {
  const found: T[] = []
  const seen = new Set<T>()
  const consider = (key: string): void => {
    const hit = index.get(key)
    if (hit && !seen.has(hit)) {
      seen.add(hit)
      found.push(hit)
    }
  }
  for (let i = 0; i < tokens.length; i += 1) {
    consider(entityKey(tokens[i]))
    if (i + 1 < tokens.length) consider(entityKey(`${tokens[i]}${tokens[i + 1]}`))
  }
  return found
}

/** Classes in question order (the first is the most salient one). */
export function detectClasses(tokens: readonly string[]): ClassEntity[] {
  return detectIn(tokens, CLASS_INDEX)
}

export function detectRaces(tokens: readonly string[]): RaceEntity[] {
  return detectIn(tokens, RACE_INDEX)
}